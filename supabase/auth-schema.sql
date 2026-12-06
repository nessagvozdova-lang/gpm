create table public.gpm_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 120),
  role text not null default 'CUSTOMER' check (role in ('CUSTOMER','ADMIN')),
  created_at timestamptz not null default now()
);
alter table public.gpm_profiles enable row level security;
revoke all on public.gpm_profiles from anon, authenticated;
grant select, insert on public.gpm_profiles to authenticated;
grant update (display_name) on public.gpm_profiles to authenticated;
create policy "gpm_profiles_read_own" on public.gpm_profiles for select to authenticated using ((select auth.uid()) = user_id);
create policy "gpm_profiles_create_customer" on public.gpm_profiles for insert to authenticated with check ((select auth.uid()) = user_id and role = 'CUSTOMER');
create policy "gpm_profiles_update_own_name" on public.gpm_profiles for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
comment on table public.gpm_profiles is 'GPM identity profiles. Administrator roles are assigned only by a database owner; client users may update display_name only.';
