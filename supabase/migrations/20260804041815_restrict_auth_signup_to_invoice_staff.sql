create or replace function private.enforce_invoice_staff_signup()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.email is null or not exists (
    select 1 from private.staff_emails s where s.email = lower(new.email)
  ) then
    raise exception 'Pendaftaran akun tidak diizinkan' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.enforce_invoice_staff_signup() from public, anon, authenticated;
drop trigger if exists enforce_invoice_staff_signup on auth.users;
create trigger enforce_invoice_staff_signup before insert on auth.users
for each row execute function private.enforce_invoice_staff_signup();
