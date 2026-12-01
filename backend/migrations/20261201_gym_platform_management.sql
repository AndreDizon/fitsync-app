-- Run after 20261201_gym_owner_verification.sql and gym v14.
begin;
alter table public.gym_verification_audit add column if not exists details jsonb not null default '{}'::jsonb;

create or replace function public.gym_platform_management(action text, doc jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare
 actor uuid := auth.uid();
 gid uuid; target uuid; target_gym public.gym_groups;
 page_number integer; date_from date; date_to date; result jsonb; total bigint;
 reason text := btrim(coalesce(doc->>'reason',''));
begin
 if not public.gym_is_platform_admin(true) then raise exception 'Root administrator access required'; end if;
 if action in ('memberships','gyms') then
  page_number := greatest(0,least(100000,coalesce((doc->>'page')::integer,0)));
  date_from := nullif(doc->>'from','')::date; date_to := nullif(doc->>'to','')::date;
  if date_from > date_to then raise exception 'Choose a valid date range'; end if;
  if action='memberships' then
   select count(*) into total from public.gym_group_members m
   where (date_from is null or (m.joined_at at time zone 'UTC')::date>=date_from)
    and (date_to is null or (m.joined_at at time zone 'UTC')::date<=date_to);
   select coalesce(jsonb_agg(to_jsonb(rows)), '[]'::jsonb) into result from (
    select m.gym_id,m.user_id,g.name as gym_name,u.email,m.joined_at,
     case when g.owner_id=m.user_id then 'owner' else m.role end as role
    from public.gym_group_members m join public.gym_groups g on g.id=m.gym_id join auth.users u on u.id=m.user_id
    where (date_from is null or (m.joined_at at time zone 'UTC')::date>=date_from)
     and (date_to is null or (m.joined_at at time zone 'UTC')::date<=date_to)
    order by m.joined_at desc,m.gym_id,m.user_id limit 10 offset page_number*10
   ) rows;
   return jsonb_build_object('memberships',result,'total',total);
  end if;
  select count(*) into total from public.gym_groups g
  where (date_from is null or (g.created_at at time zone 'UTC')::date>=date_from)
   and (date_to is null or (g.created_at at time zone 'UTC')::date<=date_to);
  select coalesce(jsonb_agg(to_jsonb(rows)), '[]'::jsonb) into result from (
   select g.id,g.name,g.owner_id,u.email as owner_email,g.created_at,
    (select count(*) from public.gym_group_members m where m.gym_id=g.id) as member_count
   from public.gym_groups g join auth.users u on u.id=g.owner_id
   where (date_from is null or (g.created_at at time zone 'UTC')::date>=date_from)
    and (date_to is null or (g.created_at at time zone 'UTC')::date<=date_to)
   order by g.created_at desc,g.id limit 10 offset page_number*10
  ) rows;
  return jsonb_build_object('gyms',result,'total',total);
 end if;
 if action not in ('remove_membership','delete_gym') then raise exception 'Invalid management action'; end if;
 if length(reason)<3 or length(reason)>1000 then raise exception 'Provide a reason between 3 and 1000 characters'; end if;
 gid := (doc->>'gymId')::uuid;
 if action='remove_membership' then
  target := (doc->>'userId')::uuid;
  perform pg_advisory_xact_lock(hashtextextended(target::text,631));
 end if;
 select * into target_gym from public.gym_groups where id=gid for update;
 if target_gym.id is null then raise exception 'Gym no longer exists'; end if;
 if action='remove_membership' then
  if target=target_gym.owner_id then raise exception 'Transfer gym ownership before removing the owner, or delete the gym'; end if;
  delete from public.gym_group_members where gym_id=gid and user_id=target;
  if not found then raise exception 'Membership no longer exists'; end if;
 else
  if doc->>'confirmation' is distinct from target_gym.name then raise exception 'Enter the current gym name to confirm deletion'; end if;
  target := target_gym.owner_id;
  delete from public.gym_groups where id=gid;
 end if;
 insert into public.gym_verification_audit(actor_id,target_id,action,details)
 values(actor,target,action,jsonb_build_object('gymId',gid,'gymName',target_gym.name,'reason',reason));
 return jsonb_build_object('ok',true);
end $$;
revoke all on function public.gym_platform_management(text,jsonb) from public,anon,authenticated;
grant execute on function public.gym_platform_management(text,jsonb) to authenticated;
commit;
