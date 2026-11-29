-- Booking deadlines (29 Nov 2026, mock approved: https://claude.ai/artifact/FseMW2PVdPKcThJjm5yEe1).
-- "Ghibli tickets go on sale 10 Mar, 10:00 AM Tokyo": a moment before the trip, in its own time zone,
-- optionally tied to the card it is for. Done when ticked, or when that card is marked Booked.
create table if not exists public.trip_deadlines (
  id          uuid primary key default gen_random_uuid(),
  trip_id     uuid not null references public.trips(id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 200),
  due_at      timestamptz not null,
  time_zone   text,
  note        text,
  card_id     uuid references public.cards(id) on delete set null,
  done_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists trip_deadlines_trip_idx on public.trip_deadlines (trip_id, due_at);
alter table public.trip_deadlines enable row level security;
create policy "trip owner reads deadlines" on public.trip_deadlines for select
  using (exists (select 1 from public.trips t where t.id = trip_id and t.user_id = auth.uid()));
create policy "trip owner adds deadlines" on public.trip_deadlines for insert
  with check (exists (select 1 from public.trips t where t.id = trip_id and t.user_id = auth.uid()));
create policy "trip owner changes deadlines" on public.trip_deadlines for update
  using (exists (select 1 from public.trips t where t.id = trip_id and t.user_id = auth.uid()));
create policy "trip owner removes deadlines" on public.trip_deadlines for delete
  using (exists (select 1 from public.trips t where t.id = trip_id and t.user_id = auth.uid()));

-- "Put these in the calendar": one private calendar link per person, every trip's deadlines in it.
create table if not exists public.calendar_feeds (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  token       text not null unique,
  created_at  timestamptz not null default now()
);
alter table public.calendar_feeds enable row level security;
create policy "own calendar link" on public.calendar_feeds for select using (user_id = auth.uid());
create policy "make own calendar link" on public.calendar_feeds for insert with check (user_id = auth.uid());
