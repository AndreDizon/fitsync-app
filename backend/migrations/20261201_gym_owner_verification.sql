-- Apply after gym v14. Existing gyms are retained; only new creation is gated.
begin;
create table if not exists public.gym_platform_admins (
 user_id uuid primary key references auth.users(id) on delete cascade,
 is_root boolean not null default false,
 created_at timestamptz not null default now()
);
create unique index if not exists gym_one_root_admin on public.gym_platform_admins(is_root) where is_root;
-- Bind the root to a verified Auth UUID once, never to editable profile metadata.
do $$declare root_id uuid;begin
 if not exists(select 1 from public.gym_platform_admins where is_root) then
  select id into root_id from auth.users where lower(email)='cardizon.student@ua.edu.ph' and email_confirmed_at is not null;
  if root_id is null then raise exception 'Create and verify cardizon.student@ua.edu.ph before applying owner verification';end if;
  insert into public.gym_platform_admins(user_id,is_root) values(root_id,true);
 end if;
end$$;
create table if not exists public.gym_owner_requests (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null unique references auth.users(id) on delete cascade,
 business_name text not null check(length(btrim(business_name)) between 3 and 100),
 address text not null check(length(btrim(address)) between 5 and 300),
 registration_url text not null default '' check(length(registration_url)<=1000),
 evidence jsonb not null default '[]' check(jsonb_typeof(evidence)='array' and jsonb_array_length(evidence)<=3),
 notes text not null default '' check(length(notes)<=1000),
 status text not null default 'pending' check(status in ('pending','approved','rejected','revoked')),
 submitted_at timestamptz not null default now(),
 reviewed_at timestamptz,
 reviewed_by uuid references auth.users(id) on delete set null,
 review_note text not null default '' check(length(review_note)<=1000),
 check(registration_url<>'' or jsonb_array_length(evidence)>0)
);
create table if not exists public.gym_verification_audit (
 id uuid primary key default gen_random_uuid(),
 actor_id uuid references auth.users(id) on delete set null,
 target_id uuid references auth.users(id) on delete cascade,
 action text not null,
 created_at timestamptz not null default now()
);
create or replace function public.gym_is_platform_admin(root_only boolean default false) returns boolean
language sql stable security definer set search_path=pg_catalog,public as $$
 select exists(select 1 from public.gym_platform_admins a join auth.users u on u.id=a.user_id
 where a.user_id=auth.uid() and u.email_confirmed_at is not null and (not root_only or a.is_root))
$$;
create or replace function public.gym_verified_account() returns boolean
language sql stable security definer set search_path=pg_catalog,public as $$
 select exists(select 1 from auth.users where id=auth.uid() and email_confirmed_at is not null)
$$;
alter table public.gym_platform_admins enable row level security;
alter table public.gym_owner_requests enable row level security;
alter table public.gym_verification_audit enable row level security;
revoke all on public.gym_platform_admins,public.gym_owner_requests,public.gym_verification_audit from anon,authenticated;
grant select on public.gym_owner_requests to authenticated;
grant all on public.gym_platform_admins,public.gym_owner_requests,public.gym_verification_audit to service_role;
drop policy if exists gym_owner_private_read on public.gym_owner_requests;
create policy gym_owner_private_read on public.gym_owner_requests for select to authenticated
 using(user_id=auth.uid() or public.gym_is_platform_admin());

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('gym-owner-evidence','gym-owner-evidence',false,3145728,array['application/pdf','image/jpeg','image/png','image/webp'])
 on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists gym_evidence_upload on storage.objects;
create policy gym_evidence_upload on storage.objects for insert to authenticated with check(
 bucket_id='gym-owner-evidence' and (storage.foldername(name))[1]=auth.uid()::text
 and public.gym_verified_account()
);
drop policy if exists gym_evidence_read on storage.objects;
create policy gym_evidence_read on storage.objects for select to authenticated using(
 bucket_id='gym-owner-evidence' and ((storage.foldername(name))[1]=auth.uid()::text or
 (public.gym_is_platform_admin() and exists(select 1 from public.gym_owner_requests r
 where exists(select 1 from jsonb_array_elements(r.evidence) e where e->>'path'=name))))
);
-- Failed submissions may clean up unattached uploads; submitted evidence is immutable.
drop policy if exists gym_evidence_cleanup on storage.objects;
create policy gym_evidence_cleanup on storage.objects for delete to authenticated using(
 bucket_id='gym-owner-evidence' and (storage.foldername(name))[1]=auth.uid()::text and not exists(
 select 1 from public.gym_owner_requests r where exists(select 1 from jsonb_array_elements(r.evidence) e where e->>'path'=name))
);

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
 elsif action='grant_admin' or action='remove_admin' then
  if not root_admin then raise exception 'Root administrator access required';end if;
  select id into target from auth.users where lower(email)=lower(btrim(doc->>'email')) and email_confirmed_at is not null;
  if target is null then raise exception 'A verified FitSync account with that email is required';end if;
  if exists(select 1 from public.gym_platform_admins where user_id=target and is_root) then raise exception 'The root administrator cannot be changed here';end if;
  if action='grant_admin' then insert into public.gym_platform_admins(user_id) values(target) on conflict do nothing;
  else delete from public.gym_platform_admins where user_id=target;end if;
  insert into public.gym_verification_audit(actor_id,target_id,action) values(uid,target,action);
  return jsonb_build_object('ok',true);
 end if;
 raise exception 'Unknown verification action';
end$$;
-- A trigger protects every gym creation path, including direct calls to older RPCs.
create or replace function public.gym_require_verified_owner() returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if auth.uid() is null or auth.uid()<>new.owner_id or not exists(select 1 from auth.users where id=auth.uid() and email_confirmed_at is not null) then raise exception 'Verified owner sign-in required';end if;
 if not public.gym_is_platform_admin() and not exists(select 1 from public.gym_owner_requests where user_id=new.owner_id and status='approved') then
  raise exception 'Owner verification must be approved before creating a gym';
 end if;
 return new;
end$$;
drop trigger if exists gym_require_verified_owner on public.gym_groups;
create trigger gym_require_verified_owner before insert on public.gym_groups for each row execute function public.gym_require_verified_owner();
revoke all on function public.gym_owner_verification(text,jsonb),public.gym_is_platform_admin(boolean),public.gym_verified_account(),public.gym_require_verified_owner() from public,anon;
revoke all on function public.gym_require_verified_owner() from authenticated;
grant execute on function public.gym_owner_verification(text,jsonb),public.gym_is_platform_admin(boolean),public.gym_verified_account() to authenticated;
notify pgrst,'reload schema';
commit;
