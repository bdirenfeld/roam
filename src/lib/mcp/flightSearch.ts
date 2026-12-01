/**
 * The connector's search_flights (1 Dec 2026): live flights for a trip through Duffel, cut down to
 * the few that make sense (lib/flights/shortlist). Search only — nothing is booked or paid here; the
 * traveller books the one they pick on the airline's own site, and the AI puts it on the trip with
 * add_flight. No new screen in the app.
 *
 * The trip fills in what the AI leaves out: home airport (Profile), the destination's airport (its
 * flight cards, else the airports Duffel knows near it), its dates, and who is going.
 *
 * Off unless ROAM_FLIGHT_SEARCH is "on" and DUFFEL_ACCESS_TOKEN is set: switched off, the tool is not
 * offered at all. Duffel charges nothing for searches while they stay under 1,500 per booking; past
 * that, half a cent each.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { shortlist, wayLine, type DuffelOffer } from "@/lib/flights/shortlist";

export class FlightSearchError extends Error {}
type Env = Record<string, string | undefined>;
const API = "https://api.duffel.com";

export function flightSearchOn(env: Env = process.env): boolean {
  return env.ROAM_FLIGHT_SEARCH === "on" && !!env.DUFFEL_ACCESS_TOKEN?.trim();
}

const IATA = /^[A-Z]{3}$/;
const code = (v: unknown) => (typeof v === "string" && IATA.test(v.trim().toUpperCase()) ? v.trim().toUpperCase() : null);

async function duffel<T>(token: string, path: string, init: RequestInit = {}): Promise<T> {
  const r = await fetch(API + path, {
    ...init,
    cache: "no-store",
    headers: { authorization: `Bearer ${token}`, "duffel-version": "v2", accept: "application/json", "content-type": "application/json", ...(init.headers ?? {}) },
  });
  const j = await r.json().catch(() => null) as { data?: T; errors?: { message?: string; title?: string }[] } | null;
  if (!r.ok || !j?.data) {
    const why = j?.errors?.[0]?.message ?? j?.errors?.[0]?.title ?? `HTTP ${r.status}`;
    throw new FlightSearchError(`The flight search didn't answer (${why}).`);
  }
  return j.data;
}

/** Who is flying: the trip's party, children by age (party_ages), everyone else an adult. */
export function passengers(partySize: number | null, kidAges: number[] | null, override?: { adults?: unknown; child_ages?: unknown }): { age?: number; type?: "adult" }[] {
  const kids = (Array.isArray(override?.child_ages) ? override!.child_ages : kidAges ?? []).filter((a): a is number => Number.isInteger(a) && (a as number) >= 0 && (a as number) < 18);
  const adults = Number.isInteger(override?.adults) && (override!.adults as number) > 0 ? (override!.adults as number) : Math.max(1, (partySize ?? 2) - kids.length);
  return [...Array.from({ length: Math.min(adults, 9) }, () => ({ type: "adult" as const })), ...kids.slice(0, 9 - Math.min(adults, 9)).map((age) => ({ age }))];
}

interface Trip { id: string; destination: string | null; destination_lat: number | null; destination_lng: number | null; start_date: string; end_date: string; party_size: number | null }
type Args = Record<string, unknown>;

/** Where the trip lands: its own flight cards first, else the nearest airport Duffel knows. */
async function destinationAirport(db: SupabaseClient, token: string, t: Trip, home: string): Promise<string | null> {
  const { data } = await db.from("cards").select("details").eq("trip_id", t.id).not("archived", "is", true);
  for (const r of (data ?? []) as { details: Record<string, unknown> | null }[]) {
    const c = code(r.details?.arriving_at);
    if (c && c !== home) return c;
  }
  if (t.destination_lat == null || t.destination_lng == null) return null;
  const near = await duffel<{ type: string; iata_code?: string | null; iata_city_code?: string | null }[]>(token, `/places/suggestions?lat=${t.destination_lat}&lng=${t.destination_lng}&rad=100000`).catch(() => []);
  const ap = near.find((p) => p.type === "airport" && code(p.iata_code));
  return ap ? code(ap.iata_code) : null;
}

export async function searchFlights(db: SupabaseClient, userId: string, t: Trip, a: Args, env: Env = process.env) {
  const token = env.DUFFEL_ACCESS_TOKEN?.trim();
  if (!token) throw new FlightSearchError("Flight search isn't configured on the server.");
  const { data: me } = await db.from("users").select("home_airport").eq("id", userId).maybeSingle();
  const { data: tripRow } = await db.from("trips").select("party_ages").eq("id", t.id).maybeSingle();
  const from = code(a.from) ?? code((me as { home_airport?: string } | null)?.home_airport);
  if (!from) throw new FlightSearchError("No home airport: give from (an IATA code like YYZ), or the traveller can add their home airport in Roam's Profile.");
  const to = code(a.to) ?? (await destinationAirport(db, token, t, from));
  if (!to) throw new FlightSearchError(`Couldn't tell which airport ${t.destination ?? "the trip"} flies into: give to (an IATA code).`);
  const day = (k: string, dflt: string) => { const v = a[k]; if (v == null) return dflt; if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new FlightSearchError(`${k} must be YYYY-MM-DD`); return v; };
  const out = day("depart_date", t.start_date), back = a.one_way === true ? null : day("return_date", t.end_date);
  if (back && back < out) throw new FlightSearchError("return_date is before depart_date");
  const kidAges = ((tripRow as { party_ages?: number[] | null } | null)?.party_ages) ?? null;
  const pax = passengers(t.party_size, kidAges, { adults: a.adults, child_ages: a.child_ages });
  const cabin = typeof a.cabin === "string" ? a.cabin : "economy";

  const req = await duffel<{ offers?: DuffelOffer[] }>(token, "/air/offer_requests?return_offers=true&supplier_timeout=20000", {
    method: "POST",
    body: JSON.stringify({ data: {
      slices: [{ origin: from, destination: to, departure_date: out }, ...(back ? [{ origin: to, destination: from, departure_date: back }] : [])],
      passengers: pax, cabin_class: cabin, ...(a.nonstop_only === true ? { max_connections: 0 } : {}),
    } }),
  });
  const kids = pax.some((p) => p.age != null && p.age < 12);
  const picks = shortlist(req.offers ?? [], { kids, max: Number.isInteger(a.max_results) ? (a.max_results as number) : 5 });
  const people = pax.length;
  return {
    search: { from, to, depart_date: out, ...(back ? { return_date: back } : { one_way: true }), passengers: people, ...(kids ? { children: pax.filter((p) => p.age != null).map((p) => p.age) } : {}), cabin },
    offers_seen: (req.offers ?? []).length,
    options: picks.map((f) => ({
      why: f.why.join(", "),
      airline: f.airline,
      price: { total: Math.round(f.price), per_person: Math.round(f.price / people), currency: f.currency, covers: `${people} ${people === 1 ? "person" : "people"}, ${back ? "round trip" : "one way"}` },
      ways: f.ways.map(wayLine),
      // What add_flight takes for each way, once the traveller has booked it on the airline's site.
      add_flight: f.ways.map((w, i) => ({ date: w.departDate, from_airport: w.from, to_airport: w.to, depart_time: w.departTime, arrive_time: w.arriveTime, flight_number: w.flights.join(" / "), airline: f.airline, ...(i === 0 ? { cost: Math.round(f.price), currency: f.currency } : {}) })),
    })),
    note: picks.length
      ? "Live prices from Duffel right now, for the whole party. Nothing is booked: the traveller books the one they choose on the airline's own site (its price there can differ a little), then add it to the trip with add_flight."
      : "No flights came back for those dates. Try other dates, another nearby airport, or allow stops.",
  };
}
