-- What happened after each message, and where new people come from (24 Dec 2026).
--
-- Only adds: two empty columns, one new table, one new function, and mark_open() also notes the time.
-- Server only (service role), like 041. The one exception is still mark_open(), which a signed-in
-- person calls to count their own visit and which can touch nobody else's row.

begin;
set local lock_timeout = '5s';

-- 1. Which wording a message used: A, B, or Brennan's own words.
alter table public.admin_messages add column if not exists wording text check (wording in ('A', 'B', 'Own'));

-- 2. The last time that day, so coming back the same afternoon counts. Still one row per person per day.
alter table public.app_opens add column if not exists last_at timestamptz;
create or replace function public.mark_open() returns void
language sql security definer set search_path = public as $$
  insert into app_opens (user_id, last_at) select auth.uid(), now() where auth.uid() is not null
  on conflict (user_id, day) do update set opens = app_opens.opens + 1, last_at = now()
$$;
revoke all on function public.mark_open() from public, anon;
grant execute on function public.mark_open() to authenticated;

-- 3. Where a new person came from. A short name ("instagram-dm", "invite", "nytimes.com"), never an address.
create table if not exists public.signup_sources (
  user_id uuid primary key references auth.users(id) on delete cascade,
  source text not null check (source ~ '^[a-z0-9][a-z0-9.-]{0,39}$'),
  created_at timestamptz not null default now()
);
alter table public.signup_sources enable row level security;
revoke all on public.signup_sources from anon, authenticated;

-- 4. For each message: when it reached them (an email when sent; the others when seen), and the first time after
-- that they opened Roam and did what it asked. Counting and the 14 days are in lib/admin/results.ts.
-- One value, not rows: the API stops at 1,000 rows.
create or replace function public.admin_tracking() returns jsonb
language sql stable security definer set search_path = public as $$
  with m as (
    select id, user_id, trip_id, step, wording, case when channel = 'email' then coalesce(sent_at, created_at) else read_at end as base,
      -- A note is read inside Roam a few seconds before that same visit is counted, so that visit is not coming back.
      case when channel = 'app' then interval '10 minutes' else interval '0' end as gap
    from admin_messages where status = 'sent'
  )
  select jsonb_build_object(
    'messages', coalesce((select jsonb_object_agg(m.id, jsonb_build_object(
      'wording', m.wording,
      'from', m.base,
      'back', (select min(coalesce(o.last_at, (o.day + time '17:00') at time zone 'utc')) from app_opens o
        where o.user_id = m.user_id and (o.last_at > m.base + m.gap or (o.last_at is null and o.day > (m.base at time zone 'utc')::date))),
      'did', case
        when m.step = 'Sign in' then (select u.created_at from users u where u.id = m.user_id and u.created_at > m.base)
        when m.step = 'Next trip' or (m.step = 'First trip' and m.trip_id is null) then (select min(t.created_at) from trips t
          where t.user_id = m.user_id and t.created_at > m.base and t.title is distinct from 'Sample trip — look around')
        -- The first card put on the trip (saved counts for First trip; Plan needs it on a day), by them. The
        -- activity log says who: not something a guest, or Brennan helping them, added.
        when m.step in ('Plan', 'First trip') then (select min(a.created_at) from trip_activity a
          where a.trip_id = m.trip_id and a.entity = 'card' and a.created_at > m.base and (a.actor_id is null or a.actor_id = m.user_id)
            and a.after ->> 'status' in ('in_itinerary', case when m.step = 'First trip' then 'interested' end)
            and a.before ->> 'status' is distinct from a.after ->> 'status')
      end)) from m), '{}'::jsonb),
    'sources', coalesce((select jsonb_object_agg(s.user_id, s.source) from signup_sources s), '{}'::jsonb)
  )
$$;
revoke all on function public.admin_tracking() from public, anon, authenticated;
grant execute on function public.admin_tracking() to service_role;

commit;
