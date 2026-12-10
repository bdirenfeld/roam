-- The world map (9 Dec 2026): a wishlist entry links to its Google place, so its pin card
-- carries the photo, website, phone, rating and Google's description like a trip pin does.
alter table public.wishlist_destinations add column if not exists place_id uuid references public.places(id) on delete set null;
create index if not exists wishlist_destinations_place_id_idx on public.wishlist_destinations(place_id);
