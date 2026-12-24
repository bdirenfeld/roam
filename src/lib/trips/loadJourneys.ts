import type { SupabaseClient } from "@supabase/supabase-js";
import type { Trip } from "@/types/database";
import type { Journeys } from "@/lib/offline/journeys";
import { tripMarks, type BookingMark } from "@/lib/booking/marks";
import type { CheckCard } from "@/lib/booking/checklist";
import { belongsInPastJourneys } from "@/lib/tripRecency";
import { SAMPLE_TITLE } from "@/lib/sampleTrip/itinerary";

// Booking marks are worked out for the nearest few upcoming journeys only: each
// costs two small queries, and nobody is booking flights for an eighth trip out.
const MARKS_MAX_TRIPS = 6;

/**
 * Everything the Journeys page shows. The server asks this for the first visit
 * and the phone asks it afterwards (lib/offline/journeys), so both draw the same.
 * null: no answer.
 */
export async function loadJourneys(db: SupabaseClient, userId: string, covers?: (trips: Trip[]) => Promise<Trip[]>): Promise<Omit<Journeys, "familyDates"> | null> {
  // The days ride on their trips: asked for alone, the database read every day anyone had to find these (23 Dec 2026).
  const [{ data: profile }, trips] = await Promise.all([
    db.from("users").select("avatar_url, has_paid, trip_credits, pass_until, home_lat, home_lng").eq("id", userId).maybeSingle(),
    db.from("trips").select("*, days(id, trip_id, date)").order("start_date", { ascending: true }).order("day_number", { referencedTable: "days", ascending: true }),
  ]);
  if (trips.error) return null;
  const dayRows: Journeys["days"] = [];
  let all = ((trips.data ?? []) as (Trip & { days?: Journeys["days"] })[]).map(({ days, ...t }) => { dayRows.push(...(days ?? [])); return t as Trip; });
  if (covers) all = await covers(all);
  // The booking marks on each upcoming photo: the owner's own journeys.
  const marked = all
    .filter((t) => !belongsInPastJourneys(t) && t.user_id === userId && t.title !== SAMPLE_TITLE && t.start_date && t.end_date)
    .slice(0, MARKS_MAX_TRIPS);
  return { userId, profile: profile as Journeys["profile"], trips: all, days: dayRows, marks: await loadBookingMarks(db, userId, marked, dayRows) };
}

/**
 * The booking marks for the owner's upcoming journeys (25 Nov 2026): the same
 * reading as the Bookings sheet (lib/booking/marks → checklistRows), from the
 * cards on each journey's days. Any failure means no marks; Journeys never
 * waits on, or breaks over, an icon.
 */
async function loadBookingMarks(db: SupabaseClient, userId: string, trips: Trip[], days: Journeys["days"]): Promise<Record<string, BookingMark[]>> {
  const out: Record<string, BookingMark[]> = {};
  if (trips.length === 0) return out;
  try {
    const [{ data: me }, perTrip] = await Promise.all([
      db.from("users").select("home_airport, home_country, passport_country").eq("id", userId).maybeSingle(),
      Promise.all(trips.map((t) => Promise.all([
        db.from("cards").select("id, day_id, place_id, status, confirmed, start_time, end_time, details, place:places(sub_type, title, address)").eq("trip_id", t.id).not("day_id", "is", null).not("archived", "is", true),
        db.from("people").select("birthdate").eq("trip_id", t.id),
      ]))),
    ]);
    const home = {
      airport: (me?.home_airport as string | null) ?? null,
      country: (me?.home_country as string | null) ?? null,
      passport: (me?.passport_country as string | null) ?? null,
    };
    trips.forEach((t, i) => {
      const [cards, people] = perTrip[i];
      if (cards.error) return;
      out[t.id] = tripMarks({
        trip: { destination: t.destination ?? "", start_date: t.start_date, end_date: t.end_date, party_size: t.party_size, party_ages: t.party_ages, booking_checklist: t.booking_checklist ?? null },
        home,
        days: days.filter((d) => d.trip_id === t.id).map(({ id, date }) => ({ id, date })),
        cards: (cards.data ?? []) as unknown as CheckCard[],
        birthdates: ((people.data ?? []) as { birthdate: string | null }[]).map((p) => p.birthdate),
      });
    });
  } catch (e) {
    console.error("[journeys] booking marks", e);
  }
  return out;
}
