-- Ready for 1,000 people (applied 23 Dec 2026). Who may see a row does not change; only how often it is asked.
--
-- 1. The admin view's check ran once for every row a query touched, whoever was asking. Opening
--    Journeys read all 254 days in the database and called it on most of them. Inside (select …)
--    Postgres works it out once per query. The same for auth.uid() in the older rules.
-- 2. Indexes for the links that had none, so deleting an account or a journey does not read whole tables.

begin;
set local lock_timeout = '5s';

alter policy "admin_view_trips" on public.trips using (id = (select public.admin_view_trip_id()));
alter policy "admin_edit_trips_upd" on public.trips using (id = (select public.admin_view_trip_id())) with check (id = (select public.admin_view_trip_id()));

alter policy "admin_view_days" on public.days using (trip_id = (select public.admin_view_trip_id()));
alter policy "admin_edit_days_ins" on public.days with check (trip_id = (select public.admin_view_trip_id()));
alter policy "admin_edit_days_upd" on public.days using (trip_id = (select public.admin_view_trip_id())) with check (trip_id = (select public.admin_view_trip_id()));
alter policy "admin_edit_days_del" on public.days using (trip_id = (select public.admin_view_trip_id()));

alter policy "admin_view_cards" on public.cards using (trip_id = (select public.admin_view_trip_id()));
alter policy "admin_edit_cards_ins" on public.cards with check (trip_id = (select public.admin_view_trip_id()));
alter policy "admin_edit_cards_upd" on public.cards using (trip_id = (select public.admin_view_trip_id())) with check (trip_id = (select public.admin_view_trip_id()));
alter policy "admin_edit_cards_del" on public.cards using (trip_id = (select public.admin_view_trip_id()));

alter policy "admin_view_trip_entry" on public.trip_entry using (trip_id = (select public.admin_view_trip_id()));
alter policy "admin_edit_trip_entry_upd" on public.trip_entry using (trip_id = (select public.admin_view_trip_id()));

alter policy "own calendar link" on public.calendar_feeds using (user_id = (select auth.uid()));
alter policy "make own calendar link" on public.calendar_feeds with check (user_id = (select auth.uid()));
alter policy "purchases own read" on public.purchases using (user_id = (select auth.uid()));
alter policy "trip_activity owner reads" on public.trip_activity
  using (exists (select 1 from public.trips t where t.id = trip_activity.trip_id and t.user_id = (select auth.uid())));
alter policy "trip owner reads deadlines" on public.trip_deadlines
  using (exists (select 1 from public.trips t where t.id = trip_deadlines.trip_id and t.user_id = (select auth.uid())));

create index if not exists client_errors_user_idx on public.client_errors (user_id);
create index if not exists help_messages_trip_idx on public.help_messages (trip_id);
create index if not exists mcp_codes_user_idx on public.mcp_codes (user_id);
create index if not exists mcp_codes_client_idx on public.mcp_codes (client_id);
create index if not exists mcp_tokens_client_idx on public.mcp_tokens (client_id);
create index if not exists purchases_user_idx on public.purchases (user_id);
create index if not exists stay_candidates_place_idx on public.stay_candidates (place_id);
create index if not exists trip_deadlines_card_idx on public.trip_deadlines (card_id);
create index if not exists trip_guides_user_idx on public.trip_guides (user_id);
create index if not exists trip_invites_accepted_user_idx on public.trip_invites (accepted_user_id);
create index if not exists trip_invites_invited_by_idx on public.trip_invites (invited_by);

commit;
