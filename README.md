# invoice-koperasi

Sistem invoice Koperasi Mitra Sanur untuk dapur SPPG Citeureup, Jatiwarna, dan Cimanggis.

## Arsitektur

- **Frontend:** satu file statis `index.html` tanpa proses build. URL Supabase dan
  publishable key ada di konstanta `SB_URL_BAWAAN` dan `SB_KEY_BAWAAN`.
- **Hosting:** GitHub Pages dari branch `main` di
  <https://alifhrsn.github.io/invoice-koperasi/>. Setiap push ke `main` langsung
  tayang, jadi semua perubahan dikerjakan di branch terpisah lalu digabung lewat PR.
  Cloudflare belum dipakai sebagai host.
- **Backend:** Supabase project `qkhnkugtkhteyupjaopq` (ap-southeast-1).
  - Auth: akun staf dibuat admin; pendaftaran dibatasi allowlist `private.staff_emails`.
  - RPC: `simpan_draft`, `terbitkan_invoice`, `ubah_status_invoice`, `hapus_invoice`,
    `profil_invoice`, `cek_akses_invoice`, `daftar_staff_invoice`, `kelola_peran_staff`.
  - Edge Function `sync-market-prices` (`supabase/functions/sync-market-prices`):
    DIRGA Kabupaten Bogor untuk Pasar Citeureup I dan II, serta PIHPS Bank Indonesia
    untuk Kota Bekasi (acuan Jatiwarna) dan Kota Depok (acuan Cimanggis).
    Untuk Citeureup ada cadangan Kota Bogor (PIHPS BI) karena DIRGA tidak menjawab dari
    server Supabase di luar Indonesia sejak Oktober 2026; aplikasi mendahulukan DIRGA bila
    tersedia pada tanggal yang sama.
  - Sinkronisasi berjalan saat staf membuka menu harga dan terjadwal lewat pg_cron
    `sinkron-harga-pasar` pukul 07.15, 12.15, dan 17.15 WIB. Fungsi di-deploy dengan
    `verify_jwt = false` dan memeriksa sendiri: staf harus lolos `cek_akses_invoice`,
    jadwal harus membawa `x-cron-secret` yang cocok dengan Vault `market_sync_cron_secret`.

## Aturan yang wajib dijaga

1. Nomor invoice tidak berubah saat revisi (revisi memperbarui baris asal, ID dan nomor tetap).
2. Nomor invoice tidak boleh duplikat (unique index `invoices_no_unik`, counter per bulan
   di `nomor_counter`).
3. Dapur wajib dipilih saat penerbitan (trigger `invoice_requires_kitchen`). Dapur
   disimpan di kolom `pelanggan`.
4. Ada satu invoice terbit lama dengan dapur kosong. **Jangan diubah** sampai pemilik
   project memutuskan; trigger sengaja membiarkannya selama isinya tidak berubah.
5. Harga pasar menampilkan nama komoditas dari sumber dan tanggal kesegarannya.
6. Autocomplete barang membakukan ejaan secara konservatif: jangan menggabungkan produk,
   ukuran, kemasan, atau satuan yang berbeda.

## Migrasi database

- `supabase/migrations/` memakai nomor versi yang **sama persis** dengan tabel
  `supabase_migrations.schema_migrations` di produksi. Tiga migrasi awal (Agustus 2026)
  disalin dari catatan migrasi produksi.
- `supabase-security.sql` adalah skrip gabungan lama untuk referensi; sumber kebenaran
  schema tetap folder migrasi.
- **Project Supabase ini juga dipakai aplikasi absensi kantor** (tabel, fungsi, dan
  migrasi `absen_*`, Edge Function `absen-push` dan `provision-laznas-admin`, cron
  `absen-pengingat`). Semuanya tidak ada di repo ini. Karena itu:
  - Jangan menjalankan `supabase db push`, `db reset`, atau `migration repair` dari repo
    ini ke produksi.
  - Uji perubahan schema dulu di Supabase lokal atau branch Supabase, lalu terapkan
    migrasi baru satu per satu setelah disetujui pemilik project.
  - Jangan mengubah atau menghapus objek `absen_*`.

## Alur kerja perubahan

1. Buat branch dari `main`.
2. Ubah kode; pertahankan data dan fitur lama.
3. Tunjukkan ringkasan dan diff, lalu minta persetujuan sebelum merge ke `main`,
   deploy Edge Function, atau menerapkan migrasi ke produksi.
4. Jangan menyimpan kata sandi staf, service role key, atau token apa pun di repo.
