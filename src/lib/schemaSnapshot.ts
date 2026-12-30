/**
 * The live database's public schema, table by table.
 *
 * Checked in so `schemaContract.test.ts` can verify every PostgREST `.select()`
 * in the app without a database connection or a secret — the checks workflow
 * has neither, deliberately.
 *
 * WHY THIS EXISTS: PostgREST does not fail loudly on a wrong column name. It
 * returns an error object with `data: null`, and a caller that reads `data`
 * without checking `error` renders an empty screen. That is how the guest
 * itinerary once asked `days` for `title` — a column it does not have — and
 * showed a journey with no days at all. Nothing crashed; the plan was just
 * gone.
 *
 * REFRESHING IT — do this whenever a migration adds, renames or drops a
 * column. Run against the live database and paste the result:
 *
 *   select json_object_agg(table_name, cols order by table_name)
 *   from (
 *     select table_name, json_agg(column_name order by ordinal_position) as cols
 *     from information_schema.columns
 *     where table_schema = 'public'
 *     group by table_name
 *   ) t;
 *
 * Captured 2026-09-07. A stale snapshot makes the test lie in both directions,
 * so refresh it in the same change as the migration, not afterwards.
 */
export const SCHEMA: Record<string, string[]> = {
  admin_costs: ["month", "what", "amount", "currency"],
  admin_messages: ["id", "user_id", "trip_id", "step", "channel", "subject", "body", "button", "link", "status", "created_at", "sent_at", "read_at", "wording", "mail_id", "mail_status"],
  admin_outreach: ["email", "name", "subject", "body", "wave", "status", "sent_at", "sent_by", "opted_out_at", "opted_out_why", "created_at"],
  admin_people: ["user_id", "flag", "blocked_at", "skipped_step", "skipped_at", "replies_done_at", "note", "updated_at", "no_email_at", "bounced_at", "ignored_at", "ignore_reason", "block_reason"],
  admin_settings: ["key", "value", "updated_at"],
  app_opens: ["user_id", "day", "opens", "last_at"],
  app_visits: ["id", "user_id", "started_at", "last_at", "screens"],
  signup_sources: ["user_id", "source", "created_at"],
  advisory_state: ["source", "country", "level", "regional", "raising", "link", "level_from", "level_on", "regional_from", "regional_on", "checked_at"],
  trip_alerts: ["id", "user_id", "trip_id", "kind", "key", "source", "country", "title", "before", "after", "starts_on", "ends_on", "link", "status", "created_at", "decided_at"],
  api_usage: ["user_id", "route", "day", "count"],
  been_places: ["id", "user_id", "name", "lat", "lng", "year", "source", "created_at", "place_id", "about"],
  card_attachments: ["id", "card_id", "trip_id", "file_name", "file_type", "file_url", "file_size", "parsed_data", "parse_status", "created_at", "file_path"],
  cards: ["id", "day_id", "trip_id", "start_time", "end_time", "position", "status", "source_url", "details", "ai_generated", "created_at", "confirmed", "place_id", "archived", "archived_at", "list_id", "version"],
  client_errors: ["id", "user_id", "at", "kind", "message", "path", "stack", "user_agent"],
  companion_messages: ["id", "trip_id", "role", "content", "created_at", "conversation_id", "user_id"],
  days: ["id", "trip_id", "date", "day_number", "day_name", "narrative_position", "theme", "created_at"],
  find_cache: ["key", "results", "created_at"],
  google_place_photos: ["google_place_id", "slots", "total", "lease_until", "updated_at"],
  mcp_clients: ["id", "name", "redirect_uris", "created_at"],
  trip_deadlines: ["id", "trip_id", "title", "due_at", "time_zone", "note", "card_id", "done_at", "created_at"],
  calendar_feeds: ["user_id", "token", "created_at"],
  purchases: ["session_id", "user_id", "plan", "amount", "currency", "created_at"],
  lookup_stats: ["day", "kind", "hits", "misses"],
  trip_activity: ["id", "trip_id", "entity", "entity_id", "action", "source", "actor_id", "client_id", "before", "after", "created_at"],
  mcp_codes: ["code_hash", "client_id", "user_id", "redirect_uri", "code_challenge", "expires_at", "created_at"],
  mcp_tokens: ["token_hash", "kind", "client_id", "user_id", "expires_at", "created_at"],
  documents: ["id", "trip_id", "user_id", "file_name", "file_type", "document_type", "parsed_data", "card_ids", "created_at"],
  help_messages: ["id", "user_id", "from_admin", "body", "picture_path", "context", "alerted", "read_at", "created_at", "trip_id"],
  ideas: ["id", "user_id", "url", "title", "note", "source", "status", "created_at", "tags", "wishlist_destination_id", "pins_added", "pinned_trip_id", "place"],
  people: ["id", "trip_id", "name", "birthdate", "notes", "position", "created_at", "updated_at"],
  places: ["id", "user_id", "google_place_id", "title", "type", "sub_type", "lat", "lng", "address", "cover_image_url", "phone", "website", "hours", "rating", "price_level", "details", "archived", "archived_at", "created_at", "updated_at", "loved", "loved_at", "photo_cache", "photo_count"],
  stay_briefs: ["trip_id", "user_id", "ran_at", "brief", "area_text", "split_text", "price_year"],
  stay_candidates: ["id", "trip_id", "user_id", "place_id", "letter", "name", "address", "lat", "lng", "site", "url", "total", "currency", "nightly_cad", "beds", "baths", "sleeps", "pool", "ac", "score", "score_scale", "reviews", "review_notes", "fit_text", "flags", "drive", "status", "reject_reason", "source", "created_at", "google_place_id", "photos", "feel", "base"],
  travel_windows: ["id", "user_id", "label", "start_date", "end_date", "created_at"],
  trip_budgets: ["trip_id", "user_id", "currency", "fx_to_cad", "assumptions", "created_at", "updated_at", "basis"],
  trip_entry: ["trip_id", "passports", "data", "changed", "checked_at", "updated_at", "hidden_headline"],
  trip_guides: ["id", "trip_id", "user_id", "title", "source", "source_name", "content", "created_at"],
  trip_invites: ["id", "trip_id", "email", "invited_by", "created_at", "accepted_at", "accepted_user_id"],
  trip_lists: ["id", "trip_id", "title", "position", "created_at"],
  trip_members: ["id", "trip_id", "user_id", "role", "created_at"],
  trips: ["id", "user_id", "title", "destination", "destination_lat", "destination_lng", "start_date", "end_date", "trip_purpose", "trip_type", "party_size", "party_ages", "accommodation_name", "accommodation_address", "status", "created_at", "archived", "archived_at", "cover_image_url", "share_token", "notes", "stay_nights", "cruise", "booking_checklist", "cities"],
  users: ["id", "name", "email", "home_airport", "home_country", "passport_country", "avatar_url", "created_at", "has_paid", "videos_seen", "home_address", "home_lat", "home_lng", "trip_credits", "pass_until", "home_city"],
  wishlist_destinations: ["id", "user_id", "name", "location", "lat", "lng", "drive_hours", "budget", "best_time", "why", "source", "created_at", "climate", "place_id", "about"],
};

/**
 * The storage buckets that actually exist, from storage.buckets on 2026-09-07.
 * A `storage` call names one of these rather than a table, so the contract test
 * accepts them — and rejects anything else, which is how a bucket that was
 * never created gets noticed.
 */
export const BUCKETS = new Set(["card-attachments", "help-pictures", "how-to-videos", "place-photos", "trip-covers"]);

/**
 * Everything that points at a `trips` row, and what the database does when
 * that row is deleted. Captured 2026-09-07 alongside SCHEMA; refresh it the
 * same way, with:
 *
 *   select tc.table_name, kcu.column_name, rc.delete_rule
 *   from information_schema.table_constraints tc
 *   join information_schema.key_column_usage kcu using (constraint_name)
 *   join information_schema.constraint_column_usage ccu using (constraint_name)
 *   join information_schema.referential_constraints rc using (constraint_name)
 *   where tc.constraint_type = 'FOREIGN KEY' and ccu.table_name = 'trips';
 *
 * A child with NO ACTION is not cleaned up by the database. Someone has to
 * delete it by hand first, or deleting a journey fails — or worse, half
 * succeeds. `deleteJourney.test.ts` is what keeps that honest.
 */
export const TRIP_CHILDREN: { table: string; column: string; onDelete: string }[] = [
  { table: "card_attachments", column: "trip_id", onDelete: "CASCADE" },
  { table: "cards", column: "trip_id", onDelete: "NO ACTION" },
  { table: "companion_messages", column: "trip_id", onDelete: "CASCADE" },
  { table: "days", column: "trip_id", onDelete: "NO ACTION" },
  { table: "documents", column: "trip_id", onDelete: "CASCADE" },
  { table: "ideas", column: "pinned_trip_id", onDelete: "SET NULL" },
  { table: "people", column: "trip_id", onDelete: "CASCADE" },
  { table: "stay_briefs", column: "trip_id", onDelete: "CASCADE" },
  { table: "stay_candidates", column: "trip_id", onDelete: "CASCADE" },
  { table: "trip_alerts", column: "trip_id", onDelete: "CASCADE" },
  { table: "trip_budgets", column: "trip_id", onDelete: "CASCADE" },
  { table: "trip_entry", column: "trip_id", onDelete: "CASCADE" },
  { table: "trip_guides", column: "trip_id", onDelete: "CASCADE" },
  { table: "trip_invites", column: "trip_id", onDelete: "CASCADE" },
  { table: "trip_lists", column: "trip_id", onDelete: "CASCADE" },
  { table: "trip_members", column: "trip_id", onDelete: "CASCADE" },
];
