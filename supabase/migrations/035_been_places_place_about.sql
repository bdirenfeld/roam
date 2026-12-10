alter table public.been_places add column if not exists place_id uuid references public.places(id) on delete set null;
alter table public.been_places add column if not exists about text;
create index if not exists been_places_place_id_idx on public.been_places(place_id);
