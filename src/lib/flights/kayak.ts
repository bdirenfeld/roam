/**
 * KAYAK's Flights Search API (Affiliate Network, 1 Dec 2026) — the request and the reading of its
 * answer, pure. The calls themselves are in lib/mcp/flightSearch. Docs: developers.kayak.com
 * (flights-search-api, getting-started).
 *
 * A search is a POST to /i/api/affiliate/search/flight/v1/poll, then the same URL with &cluster= and
 * {searchId} until status is "complete". Results are ids into shared tables: result → legs → segments,
 * plus airlines and providers by code. Each result has booking options (a seller, a price, a
 * bookingUrl); the cheapest is the one shown.
 */
import { makeWay, type FlightOption } from "./shortlist";

/** Who is flying, in KAYAK's passenger codes: ADT 18+, YTH 12–17, CHD 2–11, INL a lap infant under 2. */
export function kayakPassengers(pax: { age?: number; type?: "adult" }[]): string[] {
  return pax.map((p) => (p.age == null ? "ADT" : p.age >= 18 ? "ADT" : p.age >= 12 ? "YTH" : p.age >= 2 ? "CHD" : "INL"));
}

const CABINS: Record<string, string> = { economy: "economy", premium_economy: "premiumEconomy", business: "business", first: "first" };

export function kayakStart(o: { from: string; to: string; out: string; back: string | null; pax: string[]; cabin: string }) {
  const leg = (a: string, b: string, date: string) => ({ origin: { locationType: "airports", airports: [a] }, destination: { locationType: "airports", airports: [b] }, date });
  return { searchStartParameters: {
    cabin: CABINS[o.cabin] ?? "economy", passengers: o.pax,
    legs: [leg(o.from, o.to, o.out), ...(o.back ? [leg(o.to, o.from, o.back)] : [])],
  } };
}

export interface KayakResponse {
  searchId?: string; cluster?: string; status?: string; currency?: string; errorCode?: string; errorMessage?: string;
  results?: { id: string; legs: { id: string }[]; bookingOptions?: { displayPrice?: { price?: number }; providerCode?: string; bookingUrl?: string }[] }[];
  legs?: Record<string, { duration?: number; segments: { id: string }[] }>;
  segments?: Record<string, { airline?: string; flightNumber?: string; origin: string; destination: string; departureTime: string; arrivalTime: string }>;
  airlines?: Record<string, { displayName?: string }>;
  providers?: Record<string, { displayName?: string }>;
}

/** Every result as a FlightOption, at its cheapest seller's price (the search asks for whole-party totals). */
export function kayakOptions(r: KayakResponse): FlightOption[] {
  const out: FlightOption[] = [];
  for (const res of r.results ?? []) {
    const offer = [...(res.bookingOptions ?? [])].filter((b) => Number.isFinite(b.displayPrice?.price)).sort((a, b) => a.displayPrice!.price! - b.displayPrice!.price!)[0];
    if (!offer) continue;
    let ok = true;
    const carriers: string[] = [];
    const ways = res.legs.map((l) => {
      const leg = r.legs?.[l.id];
      const segs = (leg?.segments ?? []).map((s) => r.segments?.[s.id]).filter((s): s is NonNullable<typeof s> => !!s);
      if (!leg || !segs.length) { ok = false; return null; }
      segs.forEach((s) => s.airline && carriers.push(s.airline));
      const spanned = Math.round((Date.parse(segs[segs.length - 1].arrivalTime + "Z") - Date.parse(segs[0].departureTime + "Z")) / 60000);
      return makeWay(segs.map((s) => ({ from: s.origin, to: s.destination, departs: s.departureTime, arrives: s.arrivalTime, flight: `${s.airline ?? ""}${s.flightNumber ?? ""}` })), leg.duration ?? Math.max(0, spanned));
    });
    if (!ok || !ways.length) continue;
    const names = Array.from(new Set(carriers)).map((c) => r.airlines?.[c]?.displayName ?? c);
    const w = ways as NonNullable<(typeof ways)[number]>[];
    out.push({
      id: res.id, price: offer.displayPrice!.price!, currency: r.currency ?? "USD",
      airline: names.slice(0, 3).join(" + ") || "Airline",
      ways: w, minutes: w.reduce((n, x) => n + x.minutes, 0), stops: Math.max(...w.map((x) => x.stops)), why: [],
      bookingUrl: offer.bookingUrl, seller: offer.providerCode ? r.providers?.[offer.providerCode]?.displayName ?? offer.providerCode : undefined,
    });
  }
  return out;
}
