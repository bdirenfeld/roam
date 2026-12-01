/**
 * Flights that make sense for a trip (1 Dec 2026, Brennan: "no one is going to do a complete purchase
 * using AI without seeing all of the other flight options because it's too much data … Roam just needs
 * the ability … to search for flights that make sense given the trip"). A live search returns hundreds
 * of results; the AI gets three to five, each with the reason it is there: the best all-round, the
 * cheapest, the fastest, the cheapest nonstop. Pure, and indifferent to where the flights came from —
 * lib/flights/kayak turns a KAYAK search into FlightOptions; the search itself is in lib/mcp/flightSearch.
 */

export interface Way {
  from: string; to: string;
  departDate: string; departTime: string; arriveDate: string; arriveTime: string;
  minutes: number; stops: number; via: string[]; flights: string[];
}
export interface FlightOption {
  id: string; price: number; currency: string; airline: string;
  ways: Way[]; minutes: number; stops: number; why: string[];
  /** Where the traveller books it (the seller's page, through KAYAK). */
  bookingUrl?: string; seller?: string;
}

/** A way from its flights: local "YYYY-MM-DDTHH:MM" times, minutes door to door. */
export function makeWay(segs: { from: string; to: string; departs: string; arrives: string; flight: string }[], minutes: number): Way {
  const a = segs[0], z = segs[segs.length - 1];
  return {
    from: a.from, to: z.to,
    departDate: a.departs.slice(0, 10), departTime: a.departs.slice(11, 16),
    arriveDate: z.arrives.slice(0, 10), arriveTime: z.arrives.slice(11, 16),
    minutes, stops: segs.length - 1, via: segs.slice(0, -1).map((s) => s.to), flights: segs.map((s) => s.flight).filter(Boolean),
  };
}

const hour = (hm: string) => Number(hm.slice(0, 2)) + Number(hm.slice(3, 5)) / 60;
/** Hard on a family: leaving before 7 am, landing after 11 pm. */
export function rough(w: Way): boolean { return hour(w.departTime) < 7 || hour(w.arriveTime) >= 23; }

/**
 * Three to five options, each with why it made the list. Duplicates (the same flights sold twice)
 * keep the cheaper. "Best" weighs price, time in the air, stops and — with children — rough hours.
 */
export function shortlist(options: FlightOption[], opts: { kids?: boolean; max?: number } = {}): FlightOption[] {
  const max = Math.min(5, Math.max(1, opts.max ?? 5));
  const byFlights = new Map<string, FlightOption>();
  for (const f of options) {
    if (!Number.isFinite(f.price) || f.price <= 0 || !f.ways.length) continue;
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
