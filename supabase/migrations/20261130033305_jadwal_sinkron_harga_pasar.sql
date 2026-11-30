-- Jadwal sinkronisasi harga pasar harian (07.15, 12.15, 17.15 WIB).
-- Rahasia jadwal disimpan di Vault dengan nama 'market_sync_cron_secret' dan dibuat
-- terpisah; nilainya tidak pernah ditulis di repo.

create or replace function public.cek_rahasia_sinkron_harga(p_rahasia text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(length(p_rahasia), 0) >= 32
     and exists (
       select 1 from vault.decrypted_secrets
       where name = 'market_sync_cron_secret' and decrypted_secret = p_rahasia
     );
$$;
revoke all on function public.cek_rahasia_sinkron_harga(text) from public, anon, authenticated;
grant execute on function public.cek_rahasia_sinkron_harga(text) to service_role;

create or replace function private.picu_sinkron_harga_pasar()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare v_rahasia text; v_id bigint;
begin
  select decrypted_secret into v_rahasia
  from vault.decrypted_secrets where name = 'market_sync_cron_secret';
  if v_rahasia is null then
    raise exception 'Rahasia jadwal harga pasar belum dibuat di Vault';
  end if;
  select net.http_post(
    url := 'https://qkhnkugtkhteyupjaopq.supabase.co/functions/v1/sync-market-prices',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_rahasia),
    body := '{"mode":"cron"}'::jsonb,
    timeout_milliseconds := 60000
  ) into v_id;
  return v_id;
end;
$$;
revoke all on function private.picu_sinkron_harga_pasar() from public, anon, authenticated;

select cron.schedule(
  'sinkron-harga-pasar',
  '15 0,5,10 * * *',
  'select private.picu_sinkron_harga_pasar()'
);
