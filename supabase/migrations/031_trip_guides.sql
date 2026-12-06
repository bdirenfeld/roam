-- Guides (6 Dec 2026): what a cruise line or a host hands you that is not a
-- booking — a 68-page shore-excursion booklet, a villa's house guide, a host's
-- WhatsApp. Read once by Claude (lib/guides/read) into `content`:
--   { good: [{t, s}], places: [{ name, date, hours, near, groups: [{ label, kind, items: [{ name, sub, detail, card_id? }] }] }] }
-- kind = place (goes on the map) | tour (goes on its port's day) | service (asks which day).
-- The file itself is not kept; source_name says what it was.
-- Owner writes; anyone the trip is shared with reads (like Journey notes).
create table if not exists public.trip_guides (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  source text not null default 'file',
  source_name text,
  content jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists trip_guides_trip on public.trip_guides (trip_id, created_at);
alter table public.trip_guides enable row level security;

create policy "trip_guides owner all" on public.trip_guides
  for all using (trip_id in (select t.id from public.trips t where t.user_id = (select auth.uid())))
  with check (trip_id in (select t.id from public.trips t where t.user_id = (select auth.uid())));
create policy "trip_guides member read" on public.trip_guides
  for select using (trip_id in (select public.my_member_trip_ids()));
