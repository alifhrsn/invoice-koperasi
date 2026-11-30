-- Invoice lama tanpa dapur tetap disimpan apa adanya. Penerbitan dan revisi isi
-- invoice berikutnya harus memilih satu dari tiga dapur yang dikelola.
create or replace function public.require_kitchen_on_issue()
returns trigger language plpgsql set search_path=''
as $$
begin
  if new.workflow_status = 'issued'
     and btrim(coalesce(new.pelanggan, '')) not in
       ('SPPG CITEUREUP', 'SPPG JATIWARNA', 'SPPG CIMANGGIS') then
    if tg_op = 'UPDATE' then
      if old.workflow_status = 'issued'
         and new.pelanggan is not distinct from old.pelanggan
         and new.no is not distinct from old.no
         and new.tanggal is not distinct from old.tanggal
         and new.total is not distinct from old.total
         and new.data->'items' is not distinct from old.data->'items' then
        return new;
      end if;
    end if;
    raise exception 'Pilih dapur Citeureup, Jatiwarna, atau Cimanggis sebelum menerbitkan invoice'
      using errcode='22023';
  end if;
  return new;
end; $$;

drop trigger if exists invoice_requires_kitchen on public.invoices;
create trigger invoice_requires_kitchen
before insert or update on public.invoices
for each row execute function public.require_kitchen_on_issue();
