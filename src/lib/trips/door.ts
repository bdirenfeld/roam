import type { SupabaseClient } from "@supabase/supabase-js";
import { resolveDefaultDay } from "@/lib/resolveDefaultDay";

/** Where a trip this person can't open sends them, and what tells Trips to say so. */
export const NOT_SHARED = "/trips?unshared=1";

const ROOT = /^\/trips\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/?$/i;
/** The trip in a trip's own address, /trips/<id>, and in nothing below it. */
export const tripAtRoot = (path: string): string | null => ROOT.exec(path)?.[1] ?? null;

/**
 * A trip's own address opens on a screen: the week on a computer, today's day (or the first) on a
 * phone. The middleware answers a browser with this before anything is drawn; a redirect from the page
 * itself comes after its loading screen has gone out, which React logs as error 419 (24 Dec 2026).
 * Null: the trip has no days, so the page says so.
 */
export async function tripDoor(db: SupabaseClient, tripId: string, phone: boolean): Promise<string | null> {
  const { data: trip, error } = await db.from("trips").select("id").eq("id", tripId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!trip) return NOT_SHARED;
  if (!phone) return `/trips/${tripId}/plan`;
  const { data: days } = await db.from("days").select("id, date").eq("trip_id", tripId).order("day_number", { ascending: true });
  const day = resolveDefaultDay(days ?? []);
  return day ? `/trips/${tripId}/days/${day.id}` : null;
}
