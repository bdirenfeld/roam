-- Home city (23 Dec 2026): picked from Google in Profile or in When to go, one value either way.
-- {name, region, country, lat, lng}. Gives the local long weekends and where flights start from.
-- Applied to the live database on 23 Dec 2026.
alter table public.users add column if not exists home_city jsonb;
