begin;

create table if not exists public.ttj_v3_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  profile jsonb not null check (jsonb_typeof(profile) = 'object'),
  updated_at timestamptz not null default now()
);

create table if not exists public.ttj_v3_candidatures (
  user_id uuid not null references auth.users(id) on delete cascade,
  offer_id text not null,
  company text not null,
  title text not null,
  status text not null,
  follow_up_status text not null,
  applied_at timestamptz not null default now(),
  channel text not null,
  notes text not null default '',
  updated_at timestamptz not null default now(),
  primary key (user_id, offer_id)
);

alter table public.ttj_v3_profiles enable row level security;
alter table public.ttj_v3_candidatures enable row level security;

revoke all on public.ttj_v3_profiles, public.ttj_v3_candidatures from anon, authenticated;
grant select, insert, update on public.ttj_v3_profiles, public.ttj_v3_candidatures to authenticated;

drop policy if exists ttj_v3_profile_owner on public.ttj_v3_profiles;
create policy ttj_v3_profile_owner on public.ttj_v3_profiles to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

drop policy if exists ttj_v3_candidature_owner on public.ttj_v3_candidatures;
create policy ttj_v3_candidature_owner on public.ttj_v3_candidatures to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create or replace function public.ttj_v3_delete_account(expected_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  account_id uuid := auth.uid();
begin
  if account_id is null or account_id is distinct from expected_user_id then
    raise exception 'V3 account does not match the current session' using errcode = '42501';
  end if;

  delete from auth.users as account
  where account.id = account_id
    and exists (select 1 from public.ttj_v3_profiles where id = account_id);

  if not found and exists (select 1 from auth.users where id = account_id) then
    raise exception 'No V3 profile belongs to this account' using errcode = '42501';
  end if;
end $$;

revoke all on function public.ttj_v3_delete_account(uuid) from public, anon, authenticated;
grant execute on function public.ttj_v3_delete_account(uuid) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime' and not puballtables)
    and not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'ttj_v3_candidatures'
    ) then
    alter publication supabase_realtime add table public.ttj_v3_candidatures;
  end if;
end $$;

commit;
