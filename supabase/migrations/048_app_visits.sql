-- 048: visits (29 Dec 2026, Brennan's yes). One small row per visit to Roam: when it started, when the person
-- was last seen in it, and how many times each kind of screen was opened. The app nudges the open row about
-- once a minute; a gap of half an hour starts a new visit. No row per tap, no addresses, nothing typed.
-- Nobody reads this table but the service role (the admin). A person writes only their own visit, through
-- mark_visit(). Visits older than twelve months are dropped as new ones start.

begin;
set local lock_timeout = '5s';

create table if not exists public.app_visits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  started_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  screens jsonb not null default '{}'::jsonb
);
create index if not exists app_visits_user_idx on public.app_visits (user_id, last_at desc);
create index if not exists app_visits_started_idx on public.app_visits (started_at desc);
alter table public.app_visits enable row level security;
revoke all on public.app_visits from anon, authenticated;

create or replace function public.mark_visit(screen text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  s text := case when screen ~ '^[a-z_]{1,20}$' then screen end;
  open_id uuid;
begin
  if me is null then return; end if;
  select id into open_id from app_visits where user_id = me and last_at > now() - interval '30 minutes' order by last_at desc limit 1;
  if open_id is null then
    delete from app_visits where user_id = me and started_at < now() - interval '12 months';
    insert into app_visits (user_id, screens) values (me, case when s is null then '{}'::jsonb else jsonb_build_object(s, 1) end);
  else
    update app_visits set last_at = now(),
      screens = case when s is null then screens else jsonb_set(screens, array[s], to_jsonb(coalesce((screens->>s)::int, 0) + 1)) end
    where id = open_id;
  end if;
end $$;
revoke all on function public.mark_visit(text) from public, anon;
grant execute on function public.mark_visit(text) to authenticated;

commit;
