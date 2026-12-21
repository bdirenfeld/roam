import type { SupabaseClient } from "@supabase/supabase-js";
import type { Card, Day, Trip } from "@/types/database";
import { withAttachmentCount } from "@/lib/attachmentCount";
import type { TripRows } from "./tripCopy";

/** The database answers with at most this many rows; a trip that long keeps using the server. */
const MAX_ROWS = 1000;

/**
 * The whole trip in one go, each stop in the shape the day page sends it.
 * "gone" = the trip can no longer be read (deleted, or no longer shared).
 * null = no answer, or not all of it: change nothing.
 */
export async function loadTrip(supabase: SupabaseClient, tripId: string): Promise<TripRows | "gone" | null> {
  const [trip, days, cards] = await Promise.all([
    supabase.from("trips").select("*").eq("id", tripId).maybeSingle(),
    supabase.from("days").select("*").eq("trip_id", tripId).order("day_number"),
    supabase
      .from("cards")
      .select("*, place:places (id, title, type, sub_type, lat, lng, address, google_place_id, cover_image_url, rating, price_level, website, phone, hours, loved, loved_at, photo_count, photo_t0:photo_cache->t0, types:details->types), card_attachments ( id )")
      .eq("trip_id", tripId)
      .neq("status", "cut")
      .not("archived", "is", true)
      .order("position"),
  ]);
  if (trip.error || days.error || cards.error) return null;
  if (!trip.data) return "gone";
  const rows = cards.data ?? [];
  if (!days.data?.length || rows.length >= MAX_ROWS) return null;
  return { trip: trip.data as Trip, days: days.data as Day[], cards: rows.map(withAttachmentCount) as Card[] };
}
