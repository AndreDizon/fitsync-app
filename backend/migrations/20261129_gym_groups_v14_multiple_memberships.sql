-- Apply after v13. Membership, ownership and requests are independent per gym.
begin;
do $$begin
 if to_regprocedure('public.gym_group_action_v13(text,jsonb)') is null then
  raise exception 'Apply gym migrations through v13 before multiple memberships (v14)';
 end if;
end$$;
alter table public.gym_groups drop constraint if exists gym_groups_owner_id_key;
alter table public.gym_group_members drop constraint if exists gym_group_members_pkey;
alter table public.gym_group_members add primary key (gym_id,user_id);
alter table public.gym_join_requests drop constraint if exists gym_join_requests_pkey;
alter table public.gym_join_requests add primary key (gym_id,user_id);
create index if not exists gym_members_by_user on public.gym_group_members(user_id,gym_id);
create index if not exists gym_requests_by_user on public.gym_join_requests(user_id,gym_id);
create index if not exists gym_groups_by_owner on public.gym_groups(owner_id);

-- Transaction-local scope is set only by the authenticated entry point. Nested
-- legacy implementation functions retain that scope, including nested reads.
create or replace function public.gym_scope_id() returns uuid
language sql stable set search_path=pg_catalog,public as $$
 select nullif(current_setting('fitsync.gym_id',true),'')::uuid
$$;

-- Creating/joining a gym must return the newly joined gym, not a previous one.
create or replace function public.gym_scope_after_join() returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if new.user_id=auth.uid() then perform set_config('fitsync.gym_id',new.gym_id::text,true);end if;
 return new;
end$$;
drop trigger if exists gym_scope_after_join on public.gym_group_members;
create trigger gym_scope_after_join after insert on public.gym_group_members
 for each row execute function public.gym_scope_after_join();

-- Upgrade the installed implementation chain together. Only gym RPC bodies
-- are changed: account-deletion/reset triggers must still clean up ALL gyms.
-- Exact replacements make this repeatable and preserve prior deployed fixes.
do $migration$
declare fn record; definition text;
begin
 for fn in select p.oid from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname ~ '^gym_group_action(_v[0-9]+)?(_impl)?$'
  and p.proname<>'gym_group_action_v14'
 loop
  definition:=pg_get_functiondef(fn.oid);
  definition:=replace(definition,
   'if exists(select 1 from public.gym_group_members where user_id=uid) then raise exception ''Leave your current gym before creating another'';end if;', '');
  definition:=replace(definition,
   'if exists(select 1 from public.gym_join_requests where user_id=uid and gym_id<>g.id) then raise exception ''Cancel your pending request before requesting another gym'';end if;', '');
  definition:=replace(definition,'public.gym_group_members where user_id=uid',
   'public.gym_group_members where gym_id=public.gym_scope_id() and user_id=uid');
  definition:=replace(definition,'public.gym_group_members where user_id=auth.uid()',
   'public.gym_group_members where gym_id=public.gym_scope_id() and user_id=auth.uid()');
  definition:=replace(definition,'public.gym_group_members where user_id=target',
   'public.gym_group_members where gym_id=public.gym_scope_id() and user_id=target');
  definition:=replace(definition,'where user_id=target;',
   'where user_id=target and gym_id=public.gym_scope_id();');
  definition:=replace(definition,'where mm.user_id=uid for update of gg',
   'where mm.user_id=uid and gg.id=public.gym_scope_id() for update of gg');
  definition:=replace(definition,'where m.user_id=uid for update of gg',
   'where m.user_id=uid and gg.id=public.gym_scope_id() for update of gg');
  definition:=replace(definition,'public.gym_join_requests where user_id=uid',
   'public.gym_join_requests where gym_id=public.gym_scope_id() and user_id=uid');
  definition:=replace(definition,'where r.user_id=uid;',
   'where r.user_id=uid and r.gym_id=public.gym_scope_id();');
  definition:=replace(definition,'on conflict(user_id) do nothing',
   'on conflict(gym_id,user_id) do nothing');
  -- Prevent a second application of this migration from duplicating clauses.
  execute definition;
  execute format('revoke all on function %s from public,anon,authenticated',fn.oid::regprocedure);
 end loop;
end$migration$;

create or replace function public.gym_group_action_v14(action text,doc jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare uid uuid:=auth.uid();gid uuid;result jsonb;memberships jsonb;pending_requests jsonb;count_memberships integer;
begin
 if uid is null then raise exception 'Authentication required';end if;
 if doc is null or jsonb_typeof(doc)<>'object' then raise exception 'Invalid gym action';end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text,631));
 perform set_config('fitsync.gym_id','',true);
 gid:=nullif(doc->>'gymId','')::uuid;
 if action='join' and nullif(btrim(doc->>'code'),'') is not null then
  select id into gid from public.gym_groups where join_code=upper(btrim(doc->>'code'));
 end if;
 if action='create' then gid:=null;
 elsif action not in ('list','notifications','join') and not (action='mine' and coalesce((doc->>'directory')::boolean,false)) then
  if gid is null then
   select count(*) into count_memberships from public.gym_group_members where user_id=uid;
   if count_memberships>1 and action<>'mine' then raise exception 'Choose a gym before continuing';end if;
   select gym_id into gid from public.gym_group_members where user_id=uid order by joined_at,gym_id limit 1;
  end if;
  if gid is not null and action<>'cancel_request' and not exists(
   select 1 from public.gym_group_members where user_id=uid and gym_id=gid
  ) then raise exception 'You are not a member of this gym';end if;
 end if;
 perform set_config('fitsync.gym_id',coalesce(gid::text,''),true);
 if action='mine' and coalesce((doc->>'directory')::boolean,false) then
  result:=jsonb_build_object('gym',null,'members','[]'::jsonb);
 elsif action='post_announcement' then result:=public.gym_group_action_v13(action,doc);
 elsif action in ('rename_gym','save_gym_guidance','transfer_leave') then result:=public.gym_group_action_v11(action,doc);
 elsif action in ('mine','admin_data','create_session') then result:=public.gym_group_action_v12(action,doc);
 else result:=public.gym_group_action_v10(action,doc);
 end if;
 if action not in ('list','notifications','discussion','read_playlist','attendance','income','income_export','checkins','admin_data','admin_report','session_registrations') then
  select coalesce(jsonb_agg(jsonb_build_object('id',g.id,'name',g.name,'role',case when g.owner_id=uid then 'admin' else m.role end) order by lower(g.name),g.id),'[]') into memberships
   from public.gym_group_members m join public.gym_groups g on g.id=m.gym_id where m.user_id=uid;
  select coalesce(jsonb_agg(jsonb_build_object('gym_id',g.id,'name',g.name,'created_at',r.created_at) order by r.created_at),'[]') into pending_requests
   from public.gym_join_requests r join public.gym_groups g on g.id=r.gym_id where r.user_id=uid;
  result:=result||jsonb_build_object('memberships',memberships,'pendingRequests',pending_requests);
 end if;
 return result;
end$$;
revoke all on function public.gym_group_action_v14(text,jsonb) from public,anon;
grant execute on function public.gym_group_action_v14(text,jsonb) to authenticated;
revoke all on function public.gym_scope_after_join() from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
