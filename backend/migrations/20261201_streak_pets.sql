begin;
-- Private, account-owned companions. Writes go through the locked RPC below.
create table if not exists public.streak_pet_lobbies (
 user_id uuid primary key references auth.users(id) on delete cascade,
 pets jsonb not null default '{}', active text check(active in ('fire','nature','water')),
 credited_through date, data_epoch bigint not null default 0,
 activity_initialized boolean not null default false
);
alter table public.streak_pet_lobbies add column if not exists activity_initialized boolean not null default false;
alter table public.streak_pet_lobbies enable row level security;
revoke all on public.streak_pet_lobbies from anon, authenticated;
grant select on public.streak_pet_lobbies to authenticated;
drop policy if exists pets_read on public.streak_pet_lobbies;
create policy pets_read on public.streak_pet_lobbies for select to authenticated using(auth.uid()=user_id);

create table if not exists public.streak_pet_credits (
 user_id uuid references auth.users(id) on delete cascade, event_key text, primary key(user_id,event_key)
);
alter table public.streak_pet_credits enable row level security;
revoke all on public.streak_pet_credits from public,anon,authenticated;

create or replace function public.streak_pet_action(action_name text default 'refresh', pet_id text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare owner_id uuid:=auth.uid(); lobby public.streak_pet_lobbies; zone text; today date;
 account_epoch bigint; gained integer; total_points integer; unlocked boolean;
begin
 if owner_id is null then raise exception 'Sign in to meet your pets'; end if;
 if action_name not in ('refresh','hatch','select') then raise exception 'Unknown pet action'; end if;
 if action_name<>'refresh' and (pet_id is null or pet_id not in ('fire','nature','water')) then raise exception 'Unknown pet'; end if;
 select coalesce(raw_user_meta_data->'fitsync_onboarding'->>'timeZone','Asia/Manila'),
 coalesce((raw_app_meta_data->>'fitsync_data_epoch')::bigint,0) into zone,account_epoch from auth.users where id=owner_id;
 begin today:=(now() at time zone zone)::date; exception when invalid_parameter_value then today:=(now() at time zone 'Asia/Manila')::date; end;
 insert into public.streak_pet_lobbies(user_id,data_epoch) values(owner_id,account_epoch) on conflict do nothing;
 select * into lobby from public.streak_pet_lobbies where user_id=owner_id for update;
 if lobby.data_epoch<>account_epoch then
  delete from public.streak_pet_credits where user_id=owner_id;
  lobby.pets:='{}'; lobby.active:=null; lobby.credited_through:=null; lobby.data_epoch:=account_epoch; lobby.activity_initialized:=false;
 end if;
 insert into public.progress_visits(user_id,date) values(owner_id,today) on conflict do nothing;
 -- Credit each saved visit day once, to the pet that was active. Rest days count.
 if lobby.active is not null then
  -- A ledger also catches offline visit days uploaded after a later day synced.
  with inserted as (insert into public.streak_pet_credits(user_id,event_key)
   select owner_id,'visit:'||date::text from public.progress_visits
   where user_id=owner_id and date<=(today) and date>=(select min((value->>'hatchedOn')::date) from jsonb_each(lobby.pets))
   on conflict do nothing returning 1)
  select count(*) into gained from inserted;
  total_points:=coalesce((lobby.pets->lobby.active->>'points')::integer,0)+gained*5;
  lobby.pets:=jsonb_set(lobby.pets,array[lobby.active,'points'],to_jsonb(total_points));
  lobby.pets:=jsonb_set(lobby.pets,array[lobby.active,'level'],to_jsonb(1+total_points/10));
 end if;
 if action_name='hatch' then
  if not lobby.activity_initialized then raise exception 'Refresh your pet lobby before hatching'; end if;
  if lobby.pets ? pet_id then raise exception 'This egg has already hatched'; end if;
  select coalesce(bool_and((value->>'level')::integer>=100),true) into unlocked from jsonb_each(lobby.pets);
  if not unlocked then raise exception 'Grow each hatched pet to level 100 before opening another egg'; end if;
  -- The first hatch earns today's visit; later eggs cannot earn it again.
  total_points:=case when lobby.pets='{}'::jsonb then 5 else 0 end;
  if lobby.pets='{}'::jsonb then insert into public.streak_pet_credits(user_id,event_key) values(owner_id,'visit:'||today::text) on conflict do nothing; end if;
  lobby.pets:=lobby.pets||jsonb_build_object(pet_id,jsonb_build_object('level',1,'points',total_points,'hatchedOn',today)); lobby.active:=pet_id;
 elsif action_name='select' then
  if not lobby.pets ? pet_id then raise exception 'Hatch this egg first'; end if;
  lobby.active:=pet_id;
 end if;
 -- Hatching starts at level 1; switching or reloading cannot earn another level today.
 lobby.credited_through:=greatest(coalesce(lobby.credited_through,today),today);
 update public.streak_pet_lobbies set pets=lobby.pets,active=lobby.active,credited_through=lobby.credited_through,data_epoch=lobby.data_epoch,activity_initialized=lobby.activity_initialized where user_id=owner_id;
 return jsonb_build_object('active',lobby.active,'pets',lobby.pets,'today',today,'creditedThrough',lobby.credited_through);
end $$;
revoke all on function public.streak_pet_action(text,text) from public,anon;
grant execute on function public.streak_pet_action(text,text) to authenticated;

-- Existing account-data reset deletes visit rows; erase companions in that transaction.
create or replace function public.reset_streak_pets_with_visits() returns trigger language plpgsql security definer set search_path='' as $$
begin delete from public.streak_pet_lobbies where user_id=old.user_id; delete from public.streak_pet_credits where user_id=old.user_id; return old; end $$;
revoke all on function public.reset_streak_pets_with_visits() from public,anon,authenticated;
drop trigger if exists reset_streak_pets_with_visits on public.progress_visits;
create trigger reset_streak_pets_with_visits after delete on public.progress_visits for each row execute function public.reset_streak_pets_with_visits();
-- Completion ledger uses only opaque event keys, never health record content.
create or replace function public.credit_streak_pet_activity(owner_id uuid, activity_keys text[])
returns void language plpgsql security definer set search_path='' as $$
declare lobby public.streak_pet_lobbies; gained integer; total_points integer;
begin
 select * into lobby from public.streak_pet_lobbies where user_id=owner_id for update;
 if not found then return; end if;
 update public.streak_pet_lobbies set activity_initialized=true where user_id=owner_id;
 with inserted as (insert into public.streak_pet_credits(user_id,event_key)
 select owner_id,k from unnest(activity_keys) k on conflict do nothing returning 1)
 select count(*) into gained from inserted;
 if lobby.active is null then return; end if;
 total_points:=coalesce((lobby.pets->lobby.active->>'points')::integer,0)+gained*2;
 lobby.pets:=jsonb_set(lobby.pets,array[lobby.active,'points'],to_jsonb(total_points));
 lobby.pets:=jsonb_set(lobby.pets,array[lobby.active,'level'],to_jsonb(1+total_points/10));
 update public.streak_pet_lobbies set pets=lobby.pets where user_id=owner_id;
end $$;
revoke all on function public.credit_streak_pet_activity(uuid,text[]) from public,anon,authenticated;
grant execute on function public.credit_streak_pet_activity(uuid,text[]) to service_role;
notify pgrst,'reload schema';
commit;
