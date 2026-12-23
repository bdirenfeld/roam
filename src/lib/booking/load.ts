/**
 * What the To book checklist reads, in one place (8 Dec 2026): the Bookings sheet (ToBookSection)
 * selects these columns in the browser, and the connector's get_booking_links reads the same ones
 * with the service role, so the two build their Kayak links from the same data.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { airportsKey } from "./airports";
import { needsAirports, type CheckCard, type CheckInput } from "./checklist";

export const TRIP_COLUMNS = "id, user_id, destination, start_date, end_date, party_size, party_ages, booking_checklist, cruise";
export const DAY_COLUMNS = "id, date";
export const CARD_COLUMNS = "id, day_id, place_id, status, confirmed, start_time, end_time, details, place:places(sub_type, title, address)";
export const PEOPLE_COLUMNS = "birthdate";
export const HOME_COLUMNS = "home_airport, home_country, passport_country";

export type LoadedTrip = CheckInput["trip"] & { id: string; user_id: string };

/**
 * The checklist's input for a trip, or null when it is not the user's own (the sheet shows only to
 * its owner; the connector refuses anyone else's). Arrival airports come from the cache the Bookings
 * sheet fills (find_cache "airports|<destination>"), never a new Claude call: a link costs nothing.
 */
export async function loadCheckInput(db: SupabaseClient, tripId: string, userId: string): Promise<{ input: CheckInput; trip: LoadedTrip } | null> {
  const [trip, days, cards, people, me] = await Promise.all([
    db.from("trips").select(TRIP_COLUMNS).eq("id", tripId).maybeSingle(),
    db.from("days").select(DAY_COLUMNS).eq("trip_id", tripId),
    db.from("cards").select(CARD_COLUMNS).eq("trip_id", tripId).not("day_id", "is", null).not("archived", "is", true),
    db.from("people").select(PEOPLE_COLUMNS).eq("trip_id", tripId),
    db.from("users").select(HOME_COLUMNS).eq("id", userId).maybeSingle(),
  ]);
  const t = trip.data as LoadedTrip | null;
  if (!t || t.user_id !== userId) return null;
  const input: CheckInput = {
    trip: t,
    home: { airport: (me.data?.home_airport as string | null) ?? null, country: (me.data?.home_country as string | null) ?? null, passport: (me.data?.passport_country as string | null) ?? null },
    days: (days.data ?? []) as { id: string; date: string }[],
    cards: (cards.data ?? []) as unknown as CheckCard[],
    birthdates: ((people.data ?? []) as { birthdate: string | null }[]).map((p) => p.birthdate),
    airports: null,
  };
  if (needsAirports(input) && t.destination?.trim()) {
    const { data: hit } = await db.from("find_cache").select("results").eq("key", airportsKey(t.destination)).maybeSingle();
    const cached = (hit?.results as { airports?: unknown } | null)?.airports;
    input.airports = Array.isArray(cached) ? cached.filter((c): c is string => typeof c === "string") : [];
  }
  return { input, trip: t };
}
