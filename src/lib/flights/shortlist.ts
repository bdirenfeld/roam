/**
 * Flights that make sense for a trip (1 Dec 2026, Brennan: "no one is going to do a complete purchase
 * using AI without seeing all of the other flight options because it's too much data … Roam just needs
 * the ability … to search for flights that make sense given the trip"). A live search returns hundreds
 * of offers; the AI gets three to five, each with the reason it is there: the best all-round, the
 * cheapest, the fastest, the cheapest nonstop. Pure — the search itself is in lib/mcp/flightSearch.
 */

/** The parts of a Duffel offer this reads (Duffel API v2, /air/offer_requests). */
export interface DuffelOffer {
  id: string;
  total_amount: string;
  total_currency: string;
  owner?: { name?: string; iata_code?: string } | null;
  slices: {
    duration?: string | null;
    segments: {
      departing_at: string; // local time at the origin, no zone: 2027-08-26T18:30:00
      arriving_at: string;
      origin: { iata_code: string };
      destination: { iata_code: string };
      marketing_carrier?: { name?: string; iata_code?: string } | null;
      marketing_carrier_flight_number?: string | null;
    }[];
  }[];
}

export interface Way {
  from: string; to: string;
  departDate: string; departTime: string; arriveDate: string; arriveTime: string;
  minutes: number; stops: number; via: string[]; flights: string[];
}
export interface FlightOption {
  id: string; price: number; currency: string; airline: string;
  ways: Way[]; minutes: number; stops: number; why: string[];
}

/** "PT8H25M", "P1DT2H" → minutes. */
export function isoMinutes(d: string | null | undefined): number | null {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/.exec(d ?? "");
  if (!m || !d || d === "P" || d === "PT") return null;
  return Number(m[1] ?? 0) * 1440 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
}

export function toOption(o: DuffelOffer): FlightOption | null {
  const price = Number(o.total_amount);
  if (!Number.isFinite(price) || !o.slices?.length || o.slices.some((s) => !s.segments?.length)) return null;
  const ways = o.slices.map((s): Way => {
    const a = s.segments[0], z = s.segments[s.segments.length - 1];
    const spanned = (Date.parse(z.arriving_at + "Z") - Date.parse(a.departing_at + "Z")) / 60000; // wall clock, ignores zones
    return {
      from: a.origin.iata_code, to: z.destination.iata_code,
      departDate: a.departing_at.slice(0, 10), departTime: a.departing_at.slice(11, 16),
      arriveDate: z.arriving_at.slice(0, 10), arriveTime: z.arriving_at.slice(11, 16),
      minutes: isoMinutes(s.duration) ?? Math.max(0, Math.round(spanned)),
      stops: s.segments.length - 1,
      via: s.segments.slice(0, -1).map((x) => x.destination.iata_code),
      flights: s.segments.map((x) => `${x.marketing_carrier?.iata_code ?? ""}${x.marketing_carrier_flight_number ?? ""}`.trim()).filter(Boolean),
    };
  });
  return {
    id: o.id, price, currency: o.total_currency,
    airline: o.owner?.name ?? o.slices[0].segments[0].marketing_carrier?.name ?? "Airline",
    ways, minutes: ways.reduce((n, w) => n + w.minutes, 0), stops: Math.max(...ways.map((w) => w.stops)), why: [],
  };
}

const hour = (hm: string) => Number(hm.slice(0, 2)) + Number(hm.slice(3, 5)) / 60;
/** Hard on a family: leaving before 7 am, landing after 11 pm. */
export function rough(w: Way): boolean { return hour(w.departTime) < 7 || hour(w.arriveTime) >= 23; }

/**
 * Three to five options, each with why it made the list. Duplicates (the same flights sold twice)
 * keep the cheaper. "Best" weighs price, time in the air, stops and — with children — rough hours.
 */
export function shortlist(offers: DuffelOffer[], opts: { kids?: boolean; max?: number } = {}): FlightOption[] {
  const max = Math.min(5, Math.max(1, opts.max ?? 5));
  const byFlights = new Map<string, FlightOption>();
  for (const o of offers) {
    const f = toOption(o);
    if (!f) continue;
    const key = f.ways.map((w) => `${w.departDate}:${w.flights.join("-")}`).join("|");
    const had = byFlights.get(key);
    if (!had || f.price < had.price) byFlights.set(key, f);
  }
  const all = Array.from(byFlights.values());
  if (!all.length) return [];
  const minP = Math.min(...all.map((f) => f.price)), minM = Math.min(...all.map((f) => f.minutes)) || 1;
  const score = (f: FlightOption) => f.price / minP + 0.8 * (f.minutes / minM) + 0.3 * f.stops + (opts.kids ? 0.3 * f.ways.filter(rough).length : 0);
  const ranked = [...all].sort((a, b) => score(a) - score(b));
  const picked: FlightOption[] = [];
  const take = (f: FlightOption | undefined, why: string) => {
    if (!f) return;
    const have = picked.find((p) => p.id === f.id);
    if (have) have.why.push(why);
    else if (picked.length < max) picked.push({ ...f, why: [why] });
  };
  take(ranked[0], "best all-round");
  take([...all].sort((a, b) => a.price - b.price || a.minutes - b.minutes)[0], "cheapest");
  take([...all].sort((a, b) => a.minutes - b.minutes || a.price - b.price)[0], "fastest");
  take([...all].filter((f) => f.stops === 0).sort((a, b) => a.price - b.price)[0], "cheapest nonstop");
  for (const f of ranked) if (picked.length < max && !picked.some((p) => p.id === f.id)) take(f, "good value");
  return picked;
}

/** One way in words: "YYZ 18:30 → FCO 09:05 (+1) · 8 h 35 m · nonstop · AC890". */
export function wayLine(w: Way): string {
  const days = Math.round((Date.parse(w.arriveDate) - Date.parse(w.departDate)) / 86_400_000);
  const len = `${Math.floor(w.minutes / 60)} h ${String(w.minutes % 60).padStart(2, "0")} m`;
  const stops = w.stops === 0 ? "nonstop" : `${w.stops} stop${w.stops > 1 ? "s" : ""} (${w.via.join(", ")})`;
  return `${w.from} ${w.departTime} → ${w.to} ${w.arriveTime}${days > 0 ? ` (+${days})` : ""} · ${len} · ${stops} · ${w.flights.join(", ")}`;
}
