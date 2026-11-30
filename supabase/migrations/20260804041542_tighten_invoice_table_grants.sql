revoke all on public.invoices, public.pengaturan, public.nomor_counter from authenticated;
grant select, insert, update, delete on public.invoices to authenticated;
grant select, insert, update on public.pengaturan to authenticated;
