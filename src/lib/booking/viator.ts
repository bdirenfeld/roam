/**
 * The Tours row under Flights, Stays and Car in Bookings (2 Dec 2026, Brennan: "a row in there where
 * it's like Tours and if you click on that, it takes you to Viator… if they buy anything, we get a
 * credit"). It opens Viator's tours for the trip's destination with Roam's partner tag, and Viator pays
 * 8% of whatever is booked from that visit (account P00335507).
 *
 * Tours are optional, so this row is NOT one of the checklist's rows (RowKey): it has no Booked / Not
 * needed menu, it isn't in "Book on Kayak", the trip list's booking marks or the night-before
 * reminder. It shows ✓ when a tour on the days is marked Booked, and always links to Viator.
 */
import type { CheckCard, CheckInput } from "./checklist";

/** Viator's affiliate tag, as its link tool adds it (partners.viator.com → Tools → Links, 2 Dec 2026). */
export const VIATOR_TAG = { pid: "P00335507", mcid: "42383", medium: "link" } as const;

/** Viator's search for a place, tagged so the booking is credited to Roam. */
export function viatorLink(place: string): string {
  const u = new URL("https://www.viator.com/searchResults/all");
  u.searchParams.set("text", place);
  for (const [k, v] of Object.entries(VIATOR_TAG)) u.searchParams.set(k, v);
  return u.toString();
}

const TOUR_TYPES = new Set(["tour", "guided", "hosted"]);
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
/** A guided tour or hosted activity, or anything added from a Viator search (its notes say "Viator 12345P1"). */
export function isTour(c: CheckCard): boolean {
  return TOUR_TYPES.has(c.place?.sub_type ?? "") || /\bViator\b/.test(str(c.details?.notes) ?? "");
}

export interface ToursRow { title: "Tours"; line: string; state: "booked" | "open"; url: string; dayId: string | null }

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const short = (iso: string) => { const d = new Date(iso + "T12:00:00Z"); return `${d.getUTCDate()} ${MON[d.getUTCMonth()]}`; };

export function toursRow(input: Pick<CheckInput, "trip" | "days" | "cards">): ToursRow {
  const place = input.trip.destination.split(",")[0].trim() || input.trip.destination;
  const dateOf = new Map(input.days.map((d) => [d.id, d.date]));
  const booked = input.cards
    .filter((c) => c.day_id && dateOf.has(c.day_id) && c.status !== "interested" && c.status !== "cut" && c.confirmed === true && isTour(c))
    .sort((a, b) => dateOf.get(a.day_id!)!.localeCompare(dateOf.get(b.day_id!)!));
  const url = viatorLink(place);
  if (!booked.length) return { title: "Tours", line: `${place} · tours and day trips on Viator`, state: "open", url, dayId: null };
  const first = booked[0];
  const name = str(first.place?.title) ?? str(first.details?.title) ?? "Tour";
  return {
    title: "Tours", state: "booked", url, dayId: first.day_id,
    line: booked.length === 1 ? `${name} · ${short(dateOf.get(first.day_id!)!)}` : `${booked.length} tours booked · more on Viator`,
  };
}
