import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  // x-cron-secret hanya dikirim pg_cron dari database, tidak dari browser.
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type MarketPrice = {
  price_date: string;
  dapur: string;
  region_name: string;
  region_level: "kabupaten" | "kota";
  source_name: string;
  source_url: string;
  market_name: string;
  commodity_key: string;
  commodity_name: string;
  unit: "kg" | "liter";
  price: number;
  fetched_at: string;
};

const BI_SOURCE = "PIHPS Bank Indonesia";
const BI_URL = "https://www.bi.go.id/hargapangan/TabelHarga/PasarTradisionalDaerah";
const BI_API = "https://www.bi.go.id/hargapangan/WebSite/TabelHarga/GetGridDataDaerah";
const BOGOR_SOURCE = "DIRGA Kabupaten Bogor";
const BOGOR_URL = "https://dirga.bogorkab.go.id/";
const BOGOR_API = "https://dirga.bogorkab.go.id/api/v1/price/comparison";
const CITEUREUP_MARKETS = [
  { id: 17, name: "Pasar Citeureup I" },
  { id: 18, name: "Pasar Citeureup II" },
] as const;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json; charset=utf-8" },
  });
}

function normalized(value: string) {
  return value.toLocaleLowerCase("id-ID")
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function commodityKey(name: string): string | null {
  const value = normalized(name).replace(/\bcabe\b/g, "cabai");
  if (/^beras kualitas bawah/.test(value)) return "beras_bawah";
  if (/^beras kualitas medium|^beras medium/.test(value)) return "beras_medium";
  if (/^beras kualitas super|^beras premium/.test(value)) return "beras_premium";
  if (/daging ayam ras|daging ayam broiler/.test(value)) return "daging_ayam";
  if (/^daging sapi beku/.test(value)) return "daging_sapi_beku";
  if (/^daging sapi.*has dalam/.test(value)) return "daging_sapi_has_dalam";
  if (/^daging sapi.*has luar/.test(value)) return "daging_sapi_has_luar";
  if (/^daging sapi.*paha belakang/.test(value)) return "daging_sapi_paha_belakang";
  if (/^daging sapi.*paha depan/.test(value)) return "daging_sapi_paha_depan";
  if (/^daging sapi.*tetelan/.test(value)) return "daging_sapi_tetelan";
  if (/telur ayam (ras segar|broiler)/.test(value)) return "telur_ayam";
  if (/^bawang merah/.test(value)) return "bawang_merah";
  if (/^bawang putih/.test(value) && !/cutting/.test(value)) return "bawang_putih";
  if (/cabai merah keriting/.test(value)) return "cabai_merah_keriting";
  if (/^cabai merah/.test(value)) return "cabai_merah";
  if (/cabai rawit hijau/.test(value)) return "cabai_rawit_hijau";
  if (/cabai rawit merah/.test(value)) return "cabai_rawit_merah";
  if (/minyak goreng.*curah/.test(value)) return "minyak_goreng_curah";
  if (/minyak goreng.*kemasan/.test(value)) return "minyak_goreng_kemasan";
  if (/gula pasir.*premium|gula pasir.*kemasan/.test(value)) return "gula_pasir_premium";
  if (/gula pasir.*lokal/.test(value)) return "gula_pasir_lokal";
  if (/^garam$/.test(value)) return "garam";
  if (/^ikan lele$/.test(value)) return "ikan_lele";
  if (/^ikan nila$/.test(value)) return "ikan_nila";
  if (/^ikan kembung$|ikan segar kembung/.test(value)) return "ikan_kembung";
  if (/^jagung manis$/.test(value)) return "jagung_manis";
  if (/^kacang hijau$/.test(value)) return "kacang_hijau";
  if (/^kacang tanah$/.test(value)) return "kacang_tanah";
  if (/^kacang panjang$/.test(value)) return "kacang_panjang";
  if (/^kangkung$/.test(value)) return "kangkung";
  if (/^kentang/.test(value)) return "kentang";
  if (/^ketimun/.test(value)) return "ketimun";
  if (/^kol|^kubis/.test(value)) return "kol";
  if (/^tahu/.test(value)) return "tahu";
  if (/^tempe/.test(value)) return "tempe";
  if (/tepung terigu/.test(value)) return "tepung_terigu";
  if (/^tomat merah$/.test(value)) return "tomat";
  return null;
}

function jakartaDate(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function addDays(iso: string, days: number) {
  const date = new Date(`${iso}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function parseBiDate(value: string) {
  const [day, month, year] = value.split("/");
  return `${year}-${month}-${day}`;
}

function parsePrice(value: unknown) {
  const number = Number(String(value ?? "").replace(/,/g, ""));
  return Number.isFinite(number) && number > 0 ? Math.round(number) : null;
}

async function fetchJson(url: string, timeoutMs = 15_000) {
  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      "User-Agent": "invoice-koperasi-market-price-sync/1.0",
    },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
  return await response.json();
}

async function fetchBiPrices(
  dapur: string,
  regionName: string,
  regencyId: number,
  today: string,
  fetchedAt: string,
) {
  const query = new URLSearchParams({
    price_type_id: "1",
    comcat_id: "",
    province_id: "12",
    regency_id: String(regencyId),
    market_id: "",
    tipe_laporan: "1",
    start_date: addDays(today, -8),
    end_date: today,
  });
  const payload = await fetchJson(`${BI_API}?${query}`);
  const result: MarketPrice[] = [];
  for (const row of payload?.data ?? []) {
    if (Number(row.level) !== 2) continue;
    const key = commodityKey(String(row.name ?? ""));
    if (!key) continue;
    const dateKeys = Object.keys(row)
      .filter((item) => /^\d{2}\/\d{2}\/\d{4}$/.test(item) && parsePrice(row[item]))
      .sort((a, b) => parseBiDate(b).localeCompare(parseBiDate(a)));
    if (!dateKeys.length) continue;
    const price = parsePrice(row[dateKeys[0]]);
    if (!price) continue;
    result.push({
      price_date: parseBiDate(dateKeys[0]),
      dapur,
      region_name: regionName,
      region_level: "kota",
      source_name: BI_SOURCE,
      source_url: BI_URL,
      market_name: "",
      commodity_key: key,
      commodity_name: String(row.name).trim(),
      unit: /minyak goreng/i.test(String(row.name)) ? "liter" : "kg",
      price,
      fetched_at: fetchedAt,
    });
  }
  return result;
}

async function fetchCiteureupMarket(market: typeof CITEUREUP_MARKETS[number], priceDate: string, fetchedAt: string) {
  const query = new URLSearchParams({
    market_id: String(market.id),
    start_date: priceDate,
    end_date: priceDate,
  });
  // DIRGA sejak Oktober 2026 tidak menjawab dari region Edge Supabase (di luar
  // Indonesia), padahal normal dari jaringan Indonesia. Batasi waktu tunggu agar
  // staf tidak menunggu lama; acuan cadangan Kota Bogor (PIHPS BI) tetap diambil.
  const payload = await fetchJson(`${BOGOR_API}?${query}`, 8_000);
  const result: MarketPrice[] = [];
  for (const item of payload?.data?.commodities ?? []) {
    const name = String(item.comodity_name ?? "").trim();
    const key = commodityKey(name);
    const price = parsePrice(item.end_price);
    if (!key || !price) continue;
    result.push({
      price_date: priceDate,
      dapur: "SPPG CITEUREUP",
      region_name: "Citeureup, Kabupaten Bogor",
      region_level: "kabupaten",
      source_name: BOGOR_SOURCE,
      source_url: BOGOR_URL,
      market_name: market.name,
      commodity_key: key,
      commodity_name: name,
      unit: /minyak goreng/i.test(name) ? "liter" : "kg",
      price,
      fetched_at: fetchedAt,
    });
  }
  return result;
}

async function fetchBogorPrices(today: string, fetchedAt: string) {
  for (let mundur = 0; mundur < 8; mundur++) {
    const priceDate = addDays(today, -mundur);
    const markets = await Promise.all(CITEUREUP_MARKETS.map((market) =>
      fetchCiteureupMarket(market, priceDate, fetchedAt)
    ));
    if (markets.every((rows) => rows.length > 0)) return markets.flat();
  }
  throw new Error("Harga Pasar Citeureup I dan II belum tersedia dalam 8 hari terakhir");
}

// Mode jadwal: pg_cron mengirim header x-cron-secret. Rahasia disimpan di Vault
// dan dicocokkan lewat RPC yang hanya bisa dipanggil service role.
async function cronSah(supabaseUrl: string, serviceRoleKey: string, rahasia: string) {
  if (rahasia.length < 32) return false;
  const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
  const { data, error } = await admin.rpc("cek_rahasia_sinkron_harga", { p_rahasia: rahasia });
  return !error && data === true;
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Metode tidak diizinkan" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const authorization = request.headers.get("Authorization") ?? "";
  const cronSecret = request.headers.get("x-cron-secret") ?? "";
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return json({ error: "Konfigurasi server tidak lengkap" }, 500);
  }

  if (cronSecret) {
    if (!(await cronSah(supabaseUrl, serviceRoleKey, cronSecret))) {
      return json({ error: "Jadwal tidak sah" }, 403);
    }
  } else {
    // Mode staf: wajib login sebagai staf invoice (dicek di database).
    if (!/^Bearer\s+\S+/i.test(authorization)) return json({ error: "Login diperlukan" }, 401);
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false },
    });
    const { data: allowed, error: accessError } = await userClient.rpc("cek_akses_invoice");
    if (accessError || allowed !== true) return json({ error: "Akses staf ditolak" }, 403);
  }

  const fetchedAt = new Date().toISOString();
  const today = jakartaDate();
  const jobs = await Promise.allSettled([
    fetchBogorPrices(today, fetchedAt),
    fetchBiPrices(
      "SPPG JATIWARNA",
      "Kota Bekasi (acuan Pondok Melati/Jatiwarna)",
      30,
      today,
      fetchedAt,
    ),
    fetchBiPrices(
      "SPPG CIMANGGIS",
      "Kota Depok (acuan Cimanggis)",
      32,
      today,
      fetchedAt,
    ),
    // Cadangan Citeureup: PIHPS tidak memuat Kabupaten Bogor, jadi dipakai Kota
    // Bogor sebagai wilayah terdekat. Bila DIRGA tersedia pada tanggal yang sama,
    // aplikasi mendahulukan harga per pasar dari DIRGA.
    fetchBiPrices(
      "SPPG CITEUREUP",
      "Kota Bogor (acuan terdekat Citeureup)",
      31,
      today,
      fetchedAt,
    ),
  ]);

  const rows = jobs.flatMap((job) => job.status === "fulfilled" ? job.value : []);
  const warnings = jobs.flatMap((job, index) => job.status === "rejected"
    ? [`${["DIRGA Pasar Citeureup", "Kota Bekasi", "Kota Depok", "Kota Bogor"][index]}: ${job.reason?.message ?? job.reason}`]
    : []);
  if (warnings.length) console.warn("Sinkronisasi harga parsial", warnings);
  if (!rows.length) return json({ error: "Semua sumber harga gagal diambil", warnings }, 502);

  const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
  const { error: upsertError } = await admin.from("market_prices").upsert(rows, {
    onConflict: "dapur,price_date,source_name,market_name,commodity_name",
  });
  if (upsertError) return json({ error: upsertError.message, warnings }, 500);

  return json({ ok: true, mode: cronSecret ? "cron" : "staf", date: today, saved: rows.length, warnings });
});
