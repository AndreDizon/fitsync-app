-- Apply after 20261201_gym_platform_management_scope.sql.
begin;

create or replace function public.gym_appoint_platform_admin(doc jsonb)
returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare
 account_email text;
 target uuid;
begin
 if not public.gym_is_platform_admin(true) then
  raise exception 'Root administrator access required';
 end if;
 account_email:=lower(btrim(coalesce(doc->>'email','')));
 if length(account_email) not between 3 and 254 or account_email !~ '^[^@[:space:]]+@[^@[:space:]]+$' then
  raise exception 'Enter the email of a verified FitSync account';
 end if;
 begin
  select id into strict target from auth.users
   where lower(email)=account_email and email_confirmed_at is not null;
 exception
  when no_data_found then raise exception 'A verified FitSync account with that email is required';
  when too_many_rows then raise exception 'More than one verified account matches that email';
 end;

 if exists(select 1 from public.gym_platform_admins where user_id=target and is_root) then
  raise exception 'This account is already the protected root administrator';
 end if;
 insert into public.gym_platform_admins(user_id,is_root)
  values(target,false) on conflict(user_id) do nothing;
 if found then
  insert into public.gym_verification_audit(actor_id,target_id,action)
   values(auth.uid(),target,'add_admin');
 end if;
 return jsonb_build_object('ok',true);
end$$;

revoke all on function public.gym_appoint_platform_admin(jsonb) from public,anon,authenticated;
grant execute on function public.gym_appoint_platform_admin(jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
