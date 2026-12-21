import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * "Has anyone changed this trip?" (20 Dec 2026, phone-first). A few kilobytes
 * asked for while a trip is on screen, so another person's change shows
 * without a refresh; the whole trip is only fetched when the answer differs.
 * Every change to a card raises its version, whoever makes it (migration 028).
 */
interface MarkCard { id: string; version?: number | null; place?: { title?: unknown; type?: unknown; sub_type?: unknown; loved?: unknown } | null }

export function markOf(rows: { trip: unknown; days: unknown[]; cards: MarkCard[] }): string {
  const cards = rows.cards
    .map((c) => [c.id, c.version ?? 0, c.place ? [c.place.title, c.place.type, c.place.sub_type, c.place.loved] : null])
    .sort((a, b) => (String(a[0]) < String(b[0]) ? -1 : 1));
  return JSON.stringify([rows.trip, rows.days, cards]);
}

/** The trip's mark on the server now. null: no answer, change nothing. */
export async function askMark(supabase: SupabaseClient, tripId: string): Promise<string | null> {
  const [trip, days, cards] = await Promise.all([
    supabase.from("trips").select("*").eq("id", tripId).maybeSingle(),
    supabase.from("days").select("*").eq("trip_id", tripId).order("day_number"),
    supabase.from("cards").select("id, version, place:places (title, type, sub_type, loved)").eq("trip_id", tripId).neq("status", "cut").not("archived", "is", true),
  ]);
  if (trip.error || days.error || cards.error) return null;
  return markOf({ trip: trip.data, days: days.data ?? [], cards: (cards.data ?? []) as unknown as MarkCard[] });
}
