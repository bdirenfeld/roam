-- People a journey is shared with see the whole journey, ideas included (20 Dec 2026).
-- Until now guests only saw scheduled cards (status in_itinerary), so the map's
-- Saved / Scheduled filter was hidden from them. Brennan: when I share a trip,
-- they need to see the planned and unplanned activities as well as the full filter.
-- Cut cards stay private to the owner, as on the owner's own map.

drop policy if exists guest_view_scheduled_cards on public.cards;
create policy guest_view_trip_cards on public.cards
  for select using (status <> 'cut' and trip_id in (select public.my_member_trip_ids()));

drop policy if exists guest_view_shared_places on public.places;
create policy guest_view_shared_places on public.places
  for select using (id in (
    select cards.place_id from public.cards
    where cards.place_id is not null
      and cards.status <> 'cut'
      and cards.trip_id in (select public.my_member_trip_ids())
  ));
