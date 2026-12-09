/**
 * The connector's search_flights (1 Dec 2026): live flights for a trip through KAYAK's Flights Search
 * API (Affiliate Network, free), cut down to the few that make sense (lib/flights/shortlist). Search
 * only — nothing is booked or paid here; each option carries KAYAK's link to the seller, where the
 * traveller books it, and the AI then puts it on the trip with add_flight. No new screen in the app.
 * (Duffel was built first and dropped the same day: live searches needed a card on file.)
 *
 * The trip fills in what the AI leaves out: home airport (Profile), the destination's airport (its
 * flight cards, else KAYAK's airport search on the destination's name), its dates, and who is going.
 *
 * Off unless ROAM_FLIGHT_SEARCH is "on" and KAYAK_API_KEY is set: switched off, the tool is not offered
 * at all. KAYAK_API_HOST picks sandbox (the default; mocked prices, US market, key expires after three
 * months) or the production host KAYAK gives with production access.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { shortlist, wayLine } from "@/lib/flights/shortlist";
import { kayakOptions, kayakPassengers, kayakStart, type KayakResponse } from "@/lib/flights/kayak";

export class FlightSearchError extends Error {}
type Env = Record<string, string | undefined>;
export const KAYAK_SANDBOX = "https://sandbox-en-us.kayakaffiliates.com";
const SANDBOX = KAYAK_SANDBOX;
// KAYAK refuses a bare product name; this is an honest browser-style token naming Roam.
const UA = "Mozilla/5.0 (compatible; RoamTripPlanner/1.0; +https://roam-roan.vercel.app)";

/** One switch for the connector's KAYAK searches: flights, hotels and cars. */
export function flightSearchOn(env: Env = process.env): boolean {
  return env.ROAM_FLIGHT_SEARCH === "on" && !!env.KAYAK_API_KEY?.trim();
}

const IATA = /^[A-Z]{3}$/;
export const code = (v: unknown) => (typeof v === "string" && IATA.test(v.trim().toUpperCase()) ? v.trim().toUpperCase() : null);

/**
 * KAYAK's sandbox answers with made-up prices (US market only), and production access is still pending
 * (9 Dec 2026). Every result from it says so in words an AI cannot miss, carries sandbox: true on the
 * result and on each option, and its add_* settings lose the price so a sample never lands on a card.
 */
export const SAMPLE_LINE = "Sample prices from a test feed — not real; use get_booking_links for real prices.";
const ADD_KEYS = ["add_flight", "add_stay", "add_car_rental"] as const;
function unpriced(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(unpriced);
  if (!v || typeof v !== "object") return v;
  const { cost: _c, currency: _k, cost_per: _p, ...rest } = v as Record<string, unknown>;
  void _c; void _k; void _p;
  return rest;
}
function sampleOption(o: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { sandbox: true, ...o };
  for (const k of ADD_KEYS) if (k in out) out[k] = unpriced(out[k]);
  if (out.price && typeof out.price === "object") out.price = { ...(out.price as object), sample: SAMPLE_LINE };
  return out;
}
export function markSample<R extends { options: Record<string, unknown>[]; note: string; under_capacity?: Record<string, unknown>[] }>(r: R, sandbox: boolean): R & { sandbox?: true } {
  if (!sandbox) return r;
  return {
    sandbox: true,
    ...r,
    options: r.options.map(sampleOption),
    ...(r.under_capacity ? { under_capacity: r.under_capacity.map(sampleOption) } : {}),
    note: `${SAMPLE_LINE} Never show these prices to the traveller as real. ${r.note}`,
  };
}

export interface Kayak { host: string; key: string; ip: string; track: string; sandbox: boolean }

/** A KAYAK caller for one search: the key, the host (sandbox unless KAYAK_API_HOST), the traveller's IP, a fresh userTrackId. */
export function kayakClient(env: Env, ip?: string | null): Kayak {
  const key = env.KAYAK_API_KEY?.trim();
  if (!key) throw new FlightSearchError("Search isn't configured on the server.");
  const host = (env.KAYAK_API_HOST?.trim() || SANDBOX).replace(/\/$/, "");
  return { host, key, ip: ip?.trim() || "127.0.0.1", track: crypto.randomUUID(), sandbox: host === SANDBOX };
}
const headers = (k: Kayak) => ({ "content-type": "application/json", accept: "application/json", "user-agent": UA, "x-original-client-ip": k.ip });

export async function kayak<T = KayakResponse>(k: Kayak, path: string, body?: unknown): Promise<T> {
  const sep = path.includes("?") ? "&" : "?";
  const r = await fetch(`${k.host}${path}${sep}apiKey=${encodeURIComponent(k.key)}&userTrackId=${k.track}`, {
    method: body ? "POST" : "GET", cache: "no-store", headers: headers(k), ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const j = await r.json().catch(() => null) as (T & { errorCode?: string; errorMessage?: string }) | null;
  if (!r.ok || !j || j.errorCode) throw new FlightSearchError(`KAYAK didn't answer (${j?.errorMessage ?? j?.errorCode ?? `HTTP ${r.status}`}).`);
  return j;
}

/** Who is flying: the trip's party, children by age (party_ages), everyone else an adult. */
export function passengers(partySize: number | null, kidAges: number[] | null, override?: { adults?: unknown; child_ages?: unknown }): { age?: number; type?: "adult" }[] {
  const kids = (Array.isArray(override?.child_ages) ? override!.child_ages : kidAges ?? []).filter((a): a is number => Number.isInteger(a) && (a as number) >= 0 && (a as number) < 18);
  const adults = Number.isInteger(override?.adults) && (override!.adults as number) > 0 ? (override!.adults as number) : Math.max(1, (partySize ?? 2) - kids.length);
  return [...Array.from({ length: Math.min(adults, 9) }, () => ({ type: "adult" as const })), ...kids.slice(0, 9 - Math.min(adults, 9)).map((age) => ({ age }))];
}

export interface Trip { id: string; destination: string | null; destination_lat: number | null; destination_lng: number | null; start_date: string; end_date: string; party_size: number | null }
type Args = Record<string, unknown>;

/** Where the trip lands: its own flight cards first, else the first airport KAYAK finds for its name. */
async function destinationAirport(db: SupabaseClient, k: Kayak, t: Trip, home: string): Promise<string | null> {
  const { data } = await db.from("cards").select("details").eq("trip_id", t.id).not("archived", "is", true);
  for (const r of (data ?? []) as { details: Record<string, unknown> | null }[]) {
    const c = code(r.details?.arriving_at);
    if (c && c !== home) return c;
  }
  const name = (t.destination ?? "").split(",")[0].trim();
  if (!name) return null;
  const ac = await kayak<{ results?: { primaryPlaceType?: string; iataCode?: string }[] }>(k, `/api/affiliate/autocomplete/v1/flights?searchTerm=${encodeURIComponent(name)}`).catch(() => null);
  const ap = ac?.results?.find((p) => p.primaryPlaceType === "airport" && code(p.iataCode) && code(p.iataCode) !== home);
  return ap ? code(ap.iataCode) : null;
}

export const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function searchFlights(db: SupabaseClient, userId: string, t: Trip, a: Args, env: Env = process.env, client: { ip?: string | null } = {}, pollMs = 1500) {
  const k = kayakClient(env, client.ip);
  const { data: me } = await db.from("users").select("home_airport").eq("id", userId).maybeSingle();
  const { data: tripRow } = await db.from("trips").select("party_ages").eq("id", t.id).maybeSingle();
  const from = code(a.from) ?? code((me as { home_airport?: string } | null)?.home_airport);
  if (!from) throw new FlightSearchError("No home airport: give from (an IATA code like YYZ), or the traveller can add their home airport in Roam's Profile.");
  const to = code(a.to) ?? (await destinationAirport(db, k, t, from));
  if (!to) throw new FlightSearchError(`Couldn't tell which airport ${t.destination ?? "the trip"} flies into: give to (an IATA code).`);
  const day = (n: string, dflt: string) => { const v = a[n]; if (v == null) return dflt; if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new FlightSearchError(`${n} must be YYYY-MM-DD`); return v; };
  const out = day("depart_date", t.start_date), back = a.one_way === true ? null : day("return_date", t.end_date);
  if (back && back < out) throw new FlightSearchError("return_date is before depart_date");
  const kidAges = ((tripRow as { party_ages?: number[] | null } | null)?.party_ages) ?? null;
  const pax = passengers(t.party_size, kidAges, { adults: a.adults, child_ages: a.child_ages });
  const cabin = typeof a.cabin === "string" ? a.cabin : "economy";

  // Whole-party prices, plenty of results to choose from; nonstop asks KAYAK for direct flights only.
  const resultParameters = { priceMode: "total", pageSize: 200, sort: { key: "bestValue", direction: "asc" }, ...(a.nonstop_only === true ? { maxStops: 0 } : {}), ...(env.KAYAK_CURRENCY ? { currency: env.KAYAK_CURRENCY } : {}) };
  const POLL = "/i/api/affiliate/search/flight/v1/poll";
  let res = await kayak(k, POLL, { ...kayakStart({ from, to, out, back, pax: kayakPassengers(pax), cabin }), resultParameters });
  const searchId = res.searchId, cluster = res.cluster;
  // Poll until KAYAK says complete; past ~35 s, use what has come back (its "second-phase" is showable).
  const until = Date.now() + 35_000;
  while (res.status !== "complete" && searchId && Date.now() < until) {
    await wait(pollMs);
    res = await kayak(k, `${POLL}?cluster=${encodeURIComponent(cluster ?? "")}`, { searchId, resultParameters });
  }
  const all = kayakOptions(res);
  const kids = pax.some((p) => p.age != null && p.age < 12);
  const picks = shortlist(all, { kids, max: Number.isInteger(a.max_results) ? (a.max_results as number) : 5 });
  const people = pax.length;
  const sandbox = k.sandbox;
  return markSample({
    search: { from, to, depart_date: out, ...(back ? { return_date: back } : { one_way: true }), passengers: people, ...(kids ? { children: pax.filter((p) => p.age != null).map((p) => p.age) } : {}), cabin },
    offers_seen: all.length,
    options: picks.map((f) => ({
      why: f.why.join(", "),
      airline: f.airline,
      price: { total: Math.round(f.price), per_person: Math.round(f.price / people), currency: f.currency, covers: `${people} ${people === 1 ? "person" : "people"}, ${back ? "round trip" : "one way"}` },
      ways: f.ways.map(wayLine),
      book: { url: f.bookingUrl ?? null, seller: f.seller ?? null },
      // What add_flight takes for each way, once the traveller has booked it.
      add_flight: f.ways.map((w, i) => ({ date: w.departDate, from_airport: w.from, to_airport: w.to, depart_time: w.departTime, arrive_time: w.arriveTime, flight_number: w.flights.join(" / "), airline: f.airline, ...(i === 0 ? { cost: Math.round(f.price), currency: f.currency } : {}) })),
    })),
    note: (picks.length
        ? "Prices from KAYAK, for the whole party. Nothing is booked: the traveller books the one they choose through its book.url (the price there can differ a little), then add it to the trip with add_flight."
        : "No flights came back for those dates. Try other dates, another nearby airport, or allow stops."),
  }, sandbox);
}
