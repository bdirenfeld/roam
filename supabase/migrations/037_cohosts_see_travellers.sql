-- Co-hosts (Settings › Share › Can edit, 20 Dec 2026) reach Settings, so they need the trip's
-- travellers: everyone on the trip can see them, a co-host can change them. The owner's own
-- policies ("Users can … people for their trips") stay as they are.

create policy member_view_trip_people on public.people
  for select using (trip_id in (select public.my_member_trip_ids()));

create policy cohost_insert_trip_people on public.people
  for insert with check (trip_id in (
    select tm.trip_id from public.trip_members tm where tm.user_id = (select auth.uid()) and tm.role = 'cohost'));

create policy cohost_update_trip_people on public.people
  for update using (trip_id in (
    select tm.trip_id from public.trip_members tm where tm.user_id = (select auth.uid()) and tm.role = 'cohost'))
  with check (trip_id in (
    select tm.trip_id from public.trip_members tm where tm.user_id = (select auth.uid()) and tm.role = 'cohost'));

create policy cohost_delete_trip_people on public.people
  for delete using (trip_id in (
    select tm.trip_id from public.trip_members tm where tm.user_id = (select auth.uid()) and tm.role = 'cohost'));
