/**
 * The connector's get_booking_links (8 Dec 2026, Brennan: "so my AI can use the same real Kayak
 * booking links that already exist in the app's booking area"). The To book rows already work out
 * each Kayak search (lib/booking/checklist `search`); this only reads them out as JSON, with the
 * criteria spelled the way an AI reads them, and applies the few overrides the tool takes by
 * changing the criteria and calling the same searchUrl. No prices: these are links, not results.
 */
import type { CheckRow, Search } from "./checklist";
import { englishTown, isIata, kayakPlace, searchUrl, travellers, twoCars, type SearchCriteria } from "./kayak";
import type { ToursRow } from "./viator";

export type Mode = "production" | "sandbox";

/**
 * What a link really is, read off its host: KAYAK's test clickouts ("sandbox-clickout…") and any
 * sandbox host are sandbox; Kayak's public sites and Viator are production; anything else is
 * reported as sandbox rather than vouched for.
 */
export function linkMode(url: string): Mode {
  let host: string;
  try { host = new URL(url).hostname.toLowerCase(); } catch { return "sandbox"; }
  if (host.includes("sandbox")) return "sandbox";
  
  if (/(^|\.)kayak\.(com|ca|co\.uk|com\.au|ie|de|fr|it|es|nl|ch|com\.mx|co\.in)$/.test(host)) return "production";
  if (/(^|\.)viator\.com$/.test(host)) return "production";
  return "sandbox";
}

export interface LinkOverrides {
  from?: string; to?: string; depart_date?: string; return_date?: string;
  pickup?: string; pickup_date?: string; dropoff_date?: string; min_seats?: number;
}

export class LinkInputError extends Error {}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
function date(v: string | undefined, name: string): string | undefined {
  if (v === undefined) return undefined;
  if (!DATE.test(v) || Number.isNaN(Date.parse(v + "T00:00:00Z"))) throw new LinkInputError(`${name} must be YYYY-MM-DD.`);
  return v;
}
function code(v: string | undefined, name: string): string | undefined {
  if (v === undefined) return undefined;
  const c = v.trim().toUpperCase();
  if (!isIata(c)) throw new LinkInputError(`${name} must be a three-letter IATA airport code, e.g. YYZ.`);
  return c;
}

/** The overrides that touch each search, applied to its criteria; the URL is searchUrl of the result. */
export function applyOverrides(s: Search, o: LinkOverrides): Search {
  const c = s.criteria;
  let next: SearchCriteria = c;
  if (c.kind === "flights") {
    const to = o.to === undefined ? undefined : o.to.split(",").map((x) => code(x, "to")!).slice(0, 3);
    next = { ...c, from: code(o.from, "from") ?? c.from, to: to ?? c.to, out: date(o.depart_date, "depart_date") ?? c.out, back: date(o.return_date, "return_date") ?? c.back };
  } else if (c.kind === "car") {
    const p = o.pickup?.trim();
    const at = p ? (isIata(p.toUpperCase()) ? p.toUpperCase() : kayakPlace(englishTown(p))) : c.at;
    if (o.min_seats !== undefined && (!Number.isInteger(o.min_seats) || o.min_seats < 1 || o.min_seats > 15)) throw new LinkInputError("min_seats must be a whole number from 1 to 15.");
    next = { ...c, at, pickUp: date(o.pickup_date, "pickup_date") ?? c.pickUp, dropOff: date(o.dropoff_date, "dropoff_date") ?? c.dropOff, people: o.min_seats ?? c.people };
  }
  if (next === c) return s;
  return { url: searchUrl(next, s.site), site: s.site, criteria: next };
}

const hh = (h: number) => `${String(Math.min(23, Math.max(0, Math.round(h)))).padStart(2, "0")}:00`;

/** Kayak's seats filter as words, the way the URL encodes it. */
function seatFilter(people: number): string | null {
  if (people >= 7) return "7 to 9 seats";
  if (people >= 5) return "5 to 6 seats";
  return null;
}

/** The criteria as an AI reads them: airports, dates, travellers with children's ages, seats. */
export function criteriaOut(c: SearchCriteria): Record<string, unknown> {
  if (c.kind === "flights") {
    return { from: c.from, to: c.to, depart_date: c.out, return_date: c.back, travellers: travellers(c.party), adults: c.party.adults, child_ages: c.party.children, route_complete: !!c.from && c.to.length > 0 };
  }
  if (c.kind === "stays") {
    const rooms = Math.max(1, Math.ceil(travellers(c.party) / 4));
    return { place: decodeURIComponent(c.place) || null, check_in: c.checkIn, check_out: c.checkOut, travellers: travellers(c.party), adults: c.party.adults, child_ages: c.party.children, rooms };
  }
  return {
    pickup: decodeURIComponent(c.at) || null, pickup_date: c.pickUp, pickup_time: hh(c.pickUpHour),
    dropoff: decodeURIComponent(c.at) || null, dropoff_date: c.dropOff, dropoff_time: hh(c.dropOffHour),
    seats: c.people, seat_filter: seatFilter(c.people), two_cars_needed: twoCars(c.people),
    // The app's car link has no automatic-only filter: say so rather than imply one.
    automatic_only: false,
  };
}

export interface LinkEntry { provider: "kayak" | "viator"; mode: Mode; url: string; criteria: Record<string, unknown>; status: CheckRow["state"]; line: string }

/** Flights, cars, hotels (and tours, Viator's real link) for get_booking_links. */
export function bookingLinks(rows: CheckRow[], tours: ToursRow | null, o: LinkOverrides = {}) {
  const by = new Map(rows.map((r) => [r.key, r]));
  const entry = (key: "flights" | "stays" | "car"): LinkEntry | null => {
    const r = by.get(key);
    if (!r) return null;
    const s = applyOverrides(r.search, o);
    return { provider: "kayak", mode: linkMode(s.url), url: s.url, criteria: criteriaOut(s.criteria), status: r.state, line: r.line };
  };
  return {
    flights: entry("flights"),
    cars: entry("car"),
    hotels: entry("stays"),
    ...(tours ? { tours: { provider: "viator" as const, mode: linkMode(tours.url), url: tours.url, criteria: { place: new URL(tours.url).searchParams.get("text") }, status: tours.state, line: tours.line } } : {}),
  };
}
