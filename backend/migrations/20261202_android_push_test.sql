create table if not exists public.android_push_test_limits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  attempted_at timestamptz not null
);

alter table public.android_push_test_limits enable row level security;
revoke all on public.android_push_test_limits from public, anon, authenticated;

create or replace function public.reserve_android_push_test()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  requester uuid := auth.uid();
  attempted timestamptz := clock_timestamp();
begin
  if requester is null then
    return false;
  end if;

  insert into public.android_push_test_limits as limits (user_id, attempted_at)
  values (requester, attempted)
  on conflict (user_id) do update set attempted_at = excluded.attempted_at
    where limits.attempted_at <= excluded.attempted_at - interval '1 minute';
  return found;
end;
$$;

revoke all on function public.reserve_android_push_test() from public, anon, authenticated;
grant execute on function public.reserve_android_push_test() to authenticated;
