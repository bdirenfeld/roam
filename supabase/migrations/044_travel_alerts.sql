-- Travel warnings (24 Dec 2026): what each government says about each country, and what Brennan could tell a traveller.
--
-- Only adds. No existing table, row or rule changes.
-- Server only (service role), like 041: nobody signed in can read or write either table.
-- Nothing here sends anything. A row in trip_alerts waits in /admin until Brennan approves or drops it.

begin;
set local lock_timeout = '5s';

-- 1. The last advisory read for each country, and the last time it went up.
create table if not exists public.advisory_state (
  source text not null check (source in ('ca', 'us')),
  country text not null check (char_length(country) between 2 and 8),
  level smallint not null check (level between 1 and 4),
  -- 0 = no part of the country is singled out. Canada says only yes (1); the US gives the level (3 or 4).
  regional smallint not null default 0 check (regional between 0 and 4),
  raising boolean not null default false,
  link text not null check (char_length(link) <= 500),
  level_from smallint check (level_from between 1 and 4),
  level_on date,
  regional_from smallint check (regional_from between 0 and 4),
  regional_on date,
  checked_at timestamptz not null default now(),
  primary key (source, country)
);
alter table public.advisory_state enable row level security;
revoke all on public.advisory_state from anon, authenticated;

-- 2. Something worth telling one traveller about one trip. "event" is for festivals, later.
create table if not exists public.trip_alerts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  trip_id uuid not null references public.trips(id) on delete cascade,
  kind text not null check (kind in ('advisory', 'regional', 'event')),
  -- The same news about the same trip is one row, whatever was decided about it.
  key text not null check (char_length(key) between 1 and 200),
  source text not null check (char_length(source) between 1 and 60),
  country text check (char_length(country) <= 8),
  title text check (char_length(title) <= 200),
  before text check (char_length(before) <= 200),
  after text check (char_length(after) <= 200),
  starts_on date,
  ends_on date,
  link text not null check (char_length(link) <= 500),
  status text not null default 'open' check (status in ('open', 'sent', 'skipped', 'over')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  unique (trip_id, key)
);
create index if not exists trip_alerts_open_idx on public.trip_alerts (id) where status = 'open';
create index if not exists trip_alerts_user_idx on public.trip_alerts (user_id);
create index if not exists trip_alerts_trip_idx on public.trip_alerts (trip_id);
alter table public.trip_alerts enable row level security;
revoke all on public.trip_alerts from anon, authenticated;

commit;
