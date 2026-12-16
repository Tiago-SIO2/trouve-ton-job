begin;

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

notify pgrst, 'reload schema';

commit;
