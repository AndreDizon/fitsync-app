-- FitSync Android closed-app pilot for December 4, 2026, Philippine time.
-- Run in the Supabase SQL Editor after the daily plan, social, and gym migrations.
-- Enable Supabase Cron and pg_net before running this script.
-- Vault must contain fitsync_android_pilot_dispatch_url and
-- fitsync_android_pilot_cron_secret. See NOTIFICATIONS_SETUP.md for their values.

begin;

create table if not exists public.android_push_pilot_devices (
  user_id uuid primary key references auth.users(id) on delete cascade,
  endpoint_hash text not null unique,
  subscription jsonb not null,
  features text[] not null
);

create table if not exists public.android_push_pilot_queue (
  user_id uuid not null references public.android_push_pilot_devices(user_id) on delete cascade,
  event_key text not null,
  feature text not null,
  due_at timestamptz not null,
  target jsonb not null,
  plan_week date,
  plan_revision integer,
  claimed boolean not null default false,
  primary key (user_id, event_key)
);

create index if not exists android_push_pilot_due
  on public.android_push_pilot_queue(due_at) where not claimed;

alter table public.android_push_pilot_devices enable row level security;
alter table public.android_push_pilot_queue enable row level security;
revoke all on public.android_push_pilot_devices, public.android_push_pilot_queue from public, anon, authenticated;
grant select, insert, update, delete on public.android_push_pilot_devices, public.android_push_pilot_queue to service_role;

create or replace function public.android_push_pilot_event()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  target jsonb;
begin
  if now() < timestamptz '2026-12-04 00:00:00+08'
     or now() >= timestamptz '2026-12-05 00:00:00+08' then return new; end if;
  if tg_table_name = 'gym_notifications' then
    if new.feature <> 'gym' then return new; end if;
    target := jsonb_build_object('page','social','gymId',new.gym_id,'gymTab',new.gym_tab);
  else
    target := jsonb_build_object('page','social','postId',new.post_id,'kind',new.kind);
  end if;
  insert into public.android_push_pilot_queue(user_id,event_key,feature,due_at,target)
  select new.user_id, (case when tg_table_name = 'gym_notifications' then 'gym:' else 'social:' end) || new.id,
         new.feature, clock_timestamp(), target
  from (
    select device.user_id
    from public.android_push_pilot_devices device
    where device.user_id = new.user_id and new.feature = any(device.features)
    for key share
  ) d
  on conflict do nothing;
  return new;
end;
$$;
revoke all on function public.android_push_pilot_event() from public, anon, authenticated;

drop trigger if exists android_push_pilot_social on public.user_notifications;
create trigger android_push_pilot_social after insert on public.user_notifications
for each row execute function public.android_push_pilot_event();

drop trigger if exists android_push_pilot_gym on public.gym_notifications;
create trigger android_push_pilot_gym after insert on public.gym_notifications
for each row execute function public.android_push_pilot_event();

create or replace function public.sync_android_push_pilot_plan(
  p_user uuid, p_week date, p_revision integer, p_zone text, p_jobs jsonb
) returns void language plpgsql set search_path = '' as $$
begin
  if now() < timestamptz '2026-12-04 00:00:00+08'
     or now() >= timestamptz '2026-12-05 00:00:00+08' then return; end if;
  perform 1 from public.daily_plan_weeks
    where user_id = p_user and week_start = p_week and revision = p_revision for share;
  if not found then return; end if;
  perform 1 from public.android_push_pilot_devices where user_id = p_user for update;
  if not found then return; end if;

  delete from public.android_push_pilot_queue
    where user_id = p_user and plan_week = p_week and not claimed;
  insert into public.android_push_pilot_queue(user_id,event_key,feature,due_at,target,plan_week,plan_revision)
  select p_user, x.key, x.feature, t.due, x.target, p_week, p_revision
  from jsonb_to_recordset(p_jobs) as x(key text, feature text, minute integer, target jsonb)
  cross join lateral (
    select ((x.target->>'date')::date + make_interval(mins => x.minute)) at time zone p_zone as due
  ) t
  where t.due >= greatest(clock_timestamp() - interval '1 minute', timestamptz '2026-12-04 00:00:00+08')
    and t.due < timestamptz '2026-12-05 00:00:00+08'
    and exists (select 1 from public.android_push_pilot_devices d where d.user_id = p_user and x.feature = any(d.features))
  on conflict do nothing;
end;
$$;

create or replace function public.claim_android_push_pilot()
returns table(user_id uuid, endpoint_hash text, event_key text, feature text, target jsonb, subscription jsonb)
language sql set search_path = '' as $$
  with due as (
    select q.user_id,q.event_key
    from public.android_push_pilot_queue q
    join public.android_push_pilot_devices d on d.user_id=q.user_id
    where now() >= timestamptz '2026-12-04 00:00:00+08'
      and now() < timestamptz '2026-12-05 00:00:00+08'
      and not q.claimed and q.due_at between now()-interval '5 minutes' and now()
      and q.feature=any(d.features)
      and (q.plan_week is null or exists (
        select 1 from public.daily_plan_weeks w
        where w.user_id=q.user_id and w.week_start=q.plan_week and w.revision=q.plan_revision
      ))
    order by q.due_at
    limit 25 for update of q skip locked
  ), claimed as (
    update public.android_push_pilot_queue q set claimed=true from due
    where q.user_id=due.user_id and q.event_key=due.event_key
    returning q.user_id,q.event_key,q.feature,q.target
  )
  select c.user_id,d.endpoint_hash,c.event_key,c.feature,c.target,d.subscription
  from claimed c join public.android_push_pilot_devices d on d.user_id=c.user_id
  where c.feature=any(d.features);
$$;

revoke all on function public.sync_android_push_pilot_plan(uuid,date,integer,text,jsonb), public.claim_android_push_pilot() from public, anon, authenticated;
grant execute on function public.sync_android_push_pilot_plan(uuid,date,integer,text,jsonb), public.claim_android_push_pilot() to service_role;

select cron.schedule('fitsync-android-push-pilot', '* * * * *', $cron$
do $task$
begin
  if now() >= timestamptz '2026-12-05 00:00:00+08' then
    delete from public.android_push_pilot_devices;
    perform cron.unschedule('fitsync-android-push-pilot');
  elsif now() >= timestamptz '2026-12-04 00:00:00+08' and exists (
    select 1 from public.android_push_pilot_queue
    where not claimed and due_at between now() - interval '5 minutes' and now()
  ) then
    perform net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'fitsync_android_pilot_dispatch_url'),
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'fitsync_android_pilot_cron_secret')
      ),
      timeout_milliseconds := 30000
    );
  end if;
end
$task$;
$cron$)
where now() < timestamptz '2026-12-05 00:00:00+08';

commit;
