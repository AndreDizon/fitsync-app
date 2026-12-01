-- Apply after both owner-verification and platform-management migrations.
-- Removes platform membership listing/removal and admin appointment; no records are deleted during setup.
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
 if action='gyms' then
  page_number := greatest(0,least(100000,coalesce((doc->>'page')::integer,0)));
  date_from := nullif(doc->>'from','')::date; date_to := nullif(doc->>'to','')::date;
  if date_from > date_to then raise exception 'Choose a valid date range'; end if;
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
 if action<>'delete_gym' then raise exception 'Invalid management action'; end if;
 if length(reason)<3 or length(reason)>1000 then raise exception 'Provide a reason between 3 and 1000 characters'; end if;
 gid := (doc->>'gymId')::uuid;
 select * into target_gym from public.gym_groups where id=gid for update;
 if target_gym.id is null then raise exception 'Gym no longer exists'; end if;
 if doc->>'confirmation' is distinct from target_gym.name then raise exception 'Enter the current gym name to confirm deletion'; end if;
 target := target_gym.owner_id;
 delete from public.gym_groups where id=gid;
 insert into public.gym_verification_audit(actor_id,target_id,action,details)
 values(actor,target,action,jsonb_build_object('gymId',gid,'gymName',target_gym.name,'reason',reason));
 return jsonb_build_object('ok',true);
end $$;
revoke all on function public.gym_platform_management(text,jsonb) from public,anon,authenticated;
grant execute on function public.gym_platform_management(text,jsonb) to authenticated;

create or replace function public.gym_owner_verification(action text,doc jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare uid uuid:=auth.uid();target uuid;rec public.gym_owner_requests;admin boolean;root_admin boolean;
 items jsonb;total integer;page_no integer;decision text;entry jsonb;url text;from_day date;to_day date;
begin
 if uid is null or not exists(select 1 from auth.users where id=uid and email_confirmed_at is not null) then raise exception 'Verified sign-in required';end if;
 if doc is null or jsonb_typeof(doc)<>'object' then raise exception 'Invalid request';end if;
 admin:=public.gym_is_platform_admin();root_admin:=public.gym_is_platform_admin(true);
 if action='status' then
  select * into rec from public.gym_owner_requests where user_id=uid;
  return jsonb_build_object('isAdmin',admin,'isRoot',root_admin,'canCreate',admin or coalesce(rec.status='approved',false),'request',case when rec.id is null then null else to_jsonb(rec)-'evidence'-'reviewed_by' end);
 elsif action='submit' then
  perform pg_advisory_xact_lock(hashtextextended(uid::text,9231));
  select * into rec from public.gym_owner_requests where user_id=uid for update;
  if rec.status in ('pending','approved','revoked') then raise exception 'Your request is already pending, approved or revoked. Contact an administrator.';end if;
  if length(btrim(coalesce(doc->>'businessName',''))) not between 3 and 100 or length(btrim(coalesce(doc->>'address',''))) not between 5 and 300 then raise exception 'Enter the registered business name and address';end if;
  url:=btrim(coalesce(doc->>'registrationUrl',''));
  if length(url)>1000 or (url<>'' and url !~ '^https://[^[:space:]]+$') then raise exception 'Enter a public HTTPS business registration link';end if;
  items:=coalesce(doc->'evidence','[]');
  if jsonb_typeof(items)<>'array' or jsonb_array_length(items)>3 then raise exception 'Attach up to three documents';end if;
  if url='' and jsonb_array_length(items)=0 then raise exception 'Attach a document or public registration record';end if;
  for entry in select value from jsonb_array_elements(items) loop
   if jsonb_typeof(entry)<>'object' or length(coalesce(entry->>'name','')) not between 1 and 160 or
    not exists(select 1 from storage.objects where bucket_id='gym-owner-evidence' and name=entry->>'path' and (storage.foldername(name))[1]=uid::text)
   then raise exception 'A submitted document is invalid or does not belong to you';end if;
  end loop;
  if length(coalesce(doc->>'notes',''))>1000 then raise exception 'Keep notes within 1000 characters';end if;
  insert into public.gym_owner_requests(user_id,business_name,address,registration_url,evidence,notes)
   values(uid,btrim(doc->>'businessName'),btrim(doc->>'address'),url,items,coalesce(doc->>'notes',''))
   on conflict(user_id) do update set business_name=excluded.business_name,address=excluded.address,registration_url=excluded.registration_url,
    evidence=excluded.evidence,notes=excluded.notes,status='pending',submitted_at=now(),reviewed_at=null,reviewed_by=null,review_note='';
  insert into public.gym_verification_audit(actor_id,target_id,action) values(uid,uid,'submitted');
  return public.gym_owner_verification('status');
 elsif action='list' then
  if not admin then raise exception 'Platform administrator access required';end if;
  decision:=coalesce(doc->>'status','pending');
  if decision not in ('all','pending','approved','rejected','revoked') then raise exception 'Invalid status';end if;
  page_no:=greatest(0,least(100000,coalesce(nullif(doc->>'page',''),'0')::integer));
  from_day:=nullif(doc->>'from','')::date;to_day:=nullif(doc->>'to','')::date;
  if from_day>to_day then raise exception 'Check the date range';end if;
  select count(*) into total from public.gym_owner_requests r where (decision='all' or r.status=decision)
   and (from_day is null or r.submitted_at>=from_day::timestamp at time zone 'UTC') and (to_day is null or r.submitted_at<(to_day+1)::timestamp at time zone 'UTC');
  select coalesce(jsonb_agg(row_to_json(t)),'[]') into items from (
   select r.*,u.email from public.gym_owner_requests r join auth.users u on u.id=r.user_id
   where (decision='all' or r.status=decision) and (from_day is null or r.submitted_at>=from_day::timestamp at time zone 'UTC')
   and (to_day is null or r.submitted_at<(to_day+1)::timestamp at time zone 'UTC') order by r.submitted_at desc,r.id limit 10 offset page_no*10
  )t;
  return jsonb_build_object('requests',items,'total',total);
 elsif action='review' then
  if not admin then raise exception 'Platform administrator access required';end if;
  select * into rec from public.gym_owner_requests where id=(doc->>'id')::uuid for update;
  if rec.id is null then raise exception 'Request not found';end if;
  if nullif(doc->>'submittedAt','')::timestamptz is distinct from rec.submitted_at then raise exception 'This request changed. Reopen it before reviewing.';end if;
  if rec.user_id=uid then raise exception 'Another administrator must review your request';end if;
  decision:=doc->>'decision';
  if decision not in ('approved','rejected','revoked') or decision is null then raise exception 'Choose approve, reject or revoke';end if;
  if (decision in ('approved','rejected') and rec.status<>'pending') or (decision='revoked' and rec.status<>'approved') then raise exception 'This request changed. Refresh before reviewing.';end if;
  if length(btrim(coalesce(doc->>'note',''))) not between 3 and 1000 then raise exception 'Add a review note (3-1000 characters)';end if;
  update public.gym_owner_requests set status=decision,review_note=btrim(doc->>'note'),reviewed_by=uid,reviewed_at=now() where id=rec.id;
  insert into public.gym_verification_audit(actor_id,target_id,action) values(uid,rec.user_id,decision);
  return jsonb_build_object('ok',true);
 elsif action='admins' then
  if not root_admin then raise exception 'Root administrator access required';end if;
  select coalesce(jsonb_agg(jsonb_build_object('user_id',a.user_id,'email',u.email,'is_root',a.is_root,'created_at',a.created_at) order by a.is_root desc,a.created_at),'[]') into items
  from public.gym_platform_admins a join auth.users u on u.id=a.user_id;
  return jsonb_build_object('admins',items);
 elsif action='remove_admin' then
  if not root_admin then raise exception 'Root administrator access required';end if;
  select id into target from auth.users where lower(email)=lower(btrim(doc->>'email')) and email_confirmed_at is not null;
  if target is null then raise exception 'A verified FitSync account with that email is required';end if;
  if exists(select 1 from public.gym_platform_admins where user_id=target and is_root) then raise exception 'The root administrator cannot be changed here';end if;
  delete from public.gym_platform_admins where user_id=target;
  insert into public.gym_verification_audit(actor_id,target_id,action) values(uid,target,action);
  return jsonb_build_object('ok',true);
 end if;
 raise exception 'Unknown verification action';
end$$;

commit;
