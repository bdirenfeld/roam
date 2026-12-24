-- The admin (24 Dec 2026): Dashboard, People, Trips and Money on /admin.
--
-- Only adds. No existing table, row or rule changes.
-- Everything here is server only (service role), after the page or route has checked isAdmin.
-- The one exception is mark_open(), which a signed-in person calls to count their own visit.

begin;
set local lock_timeout = '5s';

-- 1. When people open Roam. One row per person per day.
create table if not exists public.app_opens (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null default ((now() at time zone 'utc')::date),
  opens integer not null default 1,
  primary key (user_id, day)
);
alter table public.app_opens enable row level security;
revoke all on public.app_opens from anon, authenticated;

create or replace function public.mark_open() returns void
language sql security definer set search_path = public as $$
  insert into app_opens (user_id) select auth.uid() where auth.uid() is not null
  on conflict (user_id, day) do update set opens = app_opens.opens + 1
$$;
revoke all on function public.mark_open() from public, anon;
grant execute on function public.mark_open() to authenticated;

-- 2. What was sent to whom, how, and why.
create table if not exists public.admin_messages (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  trip_id uuid references public.trips(id) on delete set null,
  step text not null check (char_length(step) between 1 and 40),
  channel text not null check (channel in ('email', 'app', 'ai')),
  subject text check (char_length(subject) <= 200),
  body text not null check (char_length(body) between 1 and 2000),
  button text check (char_length(button) <= 40),
  link text check (char_length(link) <= 500),
  status text not null default 'sending' check (status in ('sending', 'sent', 'failed')),
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  read_at timestamptz
);
create index if not exists admin_messages_user_idx on public.admin_messages (user_id, created_at desc);
create index if not exists admin_messages_trip_idx on public.admin_messages (trip_id);
create index if not exists admin_messages_recent_idx on public.admin_messages (created_at desc);
alter table public.admin_messages enable row level security;
revoke all on public.admin_messages from anon, authenticated;

-- 3. What Brennan decided about a person: flagged, cleared, blocked, skipped, and a note.
create table if not exists public.admin_people (
  user_id uuid primary key references auth.users(id) on delete cascade,
  flag text check (flag in ('flagged', 'cleared')),
  blocked_at timestamptz,
  skipped_step text,
  skipped_at timestamptz,
  replies_done_at timestamptz,
  note text check (char_length(note) <= 2000),
  updated_at timestamptz not null default now()
);
alter table public.admin_people enable row level security;
revoke all on public.admin_people from anon, authenticated;

-- 4. What Roam costs, one row per bill per month.
create table if not exists public.admin_costs (
  month date not null check (extract(day from month) = 1),
  what text not null check (char_length(what) between 1 and 60),
  amount integer not null check (amount >= 0),
  currency text not null default 'cad',
  primary key (month, what)
);
alter table public.admin_costs enable row level security;
revoke all on public.admin_costs from anon, authenticated;

-- 5. Everything the admin's four screens count from, in one read.
-- One value, not rows: the API stops at 1,000 rows and the admin must not.
create or replace function public.admin_snapshot() returns jsonb
language sql stable security definer set search_path = public as $$
  with card as (
    select c.trip_id,
           count(*) filter (where c.archived is not true and c.status = 'in_itinerary') as planned,
           count(*) filter (where c.archived is not true and c.status = 'interested') as saved,
           count(distinct c.day_id) filter (where c.archived is not true and c.status = 'in_itinerary') as days_filled,
           array_agg(distinct (c.created_at at time zone 'America/Toronto')::date) as worked,
           bool_or(c.archived is not true and p.sub_type in ('flight_arrival', 'flight_departure')) as flight,
           bool_or(c.archived is not true and p.sub_type in ('hotel', 'accommodation')) as stay
    from cards c left join places p on p.id = c.place_id
    group by c.trip_id
  ), dayn as (
    select trip_id, count(*) as n from days group by trip_id
  ), seen as (
    select user_id, day from app_opens
    union select user_id, day from api_usage
    union select actor_id, (created_at at time zone 'utc')::date from trip_activity where actor_id is not null
    union select t.user_id, d from card join trips t on t.id = card.trip_id, unnest(card.worked) d
    union select id, (last_sign_in_at at time zone 'utc')::date from auth.users where last_sign_in_at is not null
  ), active as (
    select user_id, jsonb_agg(day order by day) as days from seen group by user_id
  )
  select jsonb_build_object(
    'people', coalesce((select jsonb_agg(jsonb_build_object(
        'id', u.id,
        'name', coalesce(nullif(pr.name, ''), nullif(u.raw_user_meta_data ->> 'full_name', ''), split_part(u.email, '@', 1)),
        'email', u.email,
        'joined', (u.created_at at time zone 'America/Toronto')::date,
        'in', u.last_sign_in_at is not null,
        'active', coalesce(a.days, '[]'::jsonb),
        'home', pr.home_airport,
        'ai', exists (select 1 from mcp_tokens m where m.user_id = u.id),
        'errors', (select count(*) from client_errors e where e.user_id = u.id and e.at > now() - interval '30 days'),
        'flag', ap.flag, 'blocked', ap.blocked_at, 'skipped', ap.skipped_step, 'skippedAt', ap.skipped_at,
        'repliesDone', ap.replies_done_at, 'note', ap.note))
      from auth.users u
      left join users pr on pr.id = u.id
      left join active a on a.user_id = u.id
      left join admin_people ap on ap.user_id = u.id), '[]'::jsonb),
    'trips', coalesce((select jsonb_agg(jsonb_build_object(
        'id', t.id, 'owner', t.user_id, 'title', t.title, 'place', t.destination,
        'start', t.start_date, 'end', t.end_date, 'made', (t.created_at at time zone 'America/Toronto')::date,
        'cover', t.cover_image_url, 'party', t.party_size, 'archived', coalesce(t.archived, false),
        'days', coalesce(dayn.n, 0), 'filled', coalesce(card.days_filled, 0),
        'planned', coalesce(card.planned, 0), 'saved', coalesce(card.saved, 0),
        'worked', coalesce(to_jsonb(card.worked), '[]'::jsonb),
        'flight', coalesce(card.flight, false), 'stay', coalesce(card.stay, false)))
      from trips t left join card on card.trip_id = t.id left join dayn on dayn.trip_id = t.id), '[]'::jsonb),
    'guests', coalesce((select jsonb_agg(jsonb_build_object('user', m.user_id, 'trip', m.trip_id)) from trip_members m), '[]'::jsonb),
    'sales', coalesce((select jsonb_agg(jsonb_build_object('user', s.user_id, 'plan', s.plan, 'amount', s.amount, 'currency', s.currency,
        'on', (s.created_at at time zone 'America/Toronto')::date)) from purchases s), '[]'::jsonb),
    'costs', coalesce((select jsonb_agg(jsonb_build_object('month', k.month, 'what', k.what, 'amount', k.amount, 'currency', k.currency)) from admin_costs k), '[]'::jsonb),
    'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'user', m.user_id, 'trip', m.trip_id, 'step', m.step, 'channel', m.channel,
        'subject', m.subject, 'body', m.body, 'status', m.status, 'on', (m.created_at at time zone 'America/Toronto')::date, 'read', m.read_at is not null))
      from admin_messages m), '[]'::jsonb),
    'replies', coalesce((select jsonb_agg(jsonb_build_object('user', h.user_id, 'trip', h.trip_id, 'body', h.body, 'at', h.created_at))
      from help_messages h where not h.from_admin and h.created_at > now() - interval '90 days'), '[]'::jsonb)
  )
$$;
revoke all on function public.admin_snapshot() from public, anon, authenticated;
grant execute on function public.admin_snapshot() to service_role;

commit;
