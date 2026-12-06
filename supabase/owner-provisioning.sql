create schema if not exists gpm_private;
revoke all on schema gpm_private from public, anon, authenticated;
create table gpm_private.admin_emails (email text primary key check (email = lower(email)));
alter table gpm_private.admin_emails enable row level security;
revoke all on gpm_private.admin_emails from public, anon, authenticated;
create function gpm_private.provision_verified_admin()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- Auth itself updates verification timestamps. Application roles cannot write auth.users.
  if new.email_confirmed_at is null then return new; end if;
  if auth.uid() is not null and auth.uid() <> new.id then return new; end if;
  if exists (select 1 from gpm_private.admin_emails where email = lower(new.email)) then
    insert into public.gpm_profiles (user_id, display_name, role)
    values (new.id, left(coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)),120), 'ADMIN')
    on conflict (user_id) do update set role = 'ADMIN';
  end if;
  return new;
end;
$$;
revoke all on function gpm_private.provision_verified_admin() from public, anon, authenticated;
create trigger gpm_provision_verified_admin
after insert or update of email_confirmed_at, email on auth.users
for each row execute function gpm_private.provision_verified_admin();
create policy "gpm_owner_list_no_client_access" on gpm_private.admin_emails for all to anon, authenticated using (false) with check (false);
