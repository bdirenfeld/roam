-- A place's photos, fetched from Google once and kept (1 Dec 2026).
-- Keyed by Google place id so every trip, search and the front page share one
-- copy. slots: one entry per photo index tried ({url, thumb} or null = none,
-- never asked again). total: how many photos Google has (capped at 3), once
-- known. lease_until: one request fetches a place at a time.
-- Service role only: RLS on, no policies.
create table if not exists public.google_place_photos (
  google_place_id text primary key,
  slots jsonb not null default '[]'::jsonb,
  total int,
  lease_until timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.google_place_photos enable row level security;

-- Seed from the copies already in the place-photos bucket (photo_cache "0".."2",
-- whatever their old 30-day date said), so those places are never bought again.
insert into public.google_place_photos (google_place_id, slots)
select distinct on (p.google_place_id) p.google_place_id,
  (select coalesce(jsonb_agg(jsonb_build_object(
            'url', p.photo_cache->(i::text)->>'url',
            'thumb', coalesce(p.photo_cache->('t' || i)->>'url', p.photo_cache->(i::text)->>'url')) order by i), '[]'::jsonb)
     from generate_series(0, 2) i
    where i < coalesce((select min(j) from generate_series(0, 2) j where not (p.photo_cache ? j::text)), 3))
from public.places p
where p.google_place_id is not null and p.photo_cache ? '0'
order by p.google_place_id, (p.photo_cache ? '2') desc, (p.photo_cache ? '1') desc
on conflict (google_place_id) do nothing;
