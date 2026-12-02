/**
 * KAYAK's Cars Search API (Affiliate Network, 1 Dec 2026) — the request and the reading of its answer,
 * pure. The calls are in lib/mcp/carSearch. Docs: developers.kayak.com/cars-search-api.
 *
 * Polled like flights: POST /i/api/affiliate/search/car/v1/poll, then with &cluster= and {searchId}
 * until status is "complete". Pick-up is an airport (IATA) or a KAYAK city id (cars autocomplete);
 * times are whole or half hours. Results carry booking options (seller, agency, price, bookingUrl) that
 * point into shared agencies, carLocations and providers tables.
 */

/** "13:45" → hour 13, minute 30: KAYAK takes only :00 and :30. */
export function halfHour(hm: string | null | undefined, dflt: string): { hour: number; minute: 0 | 30 } {
  const m = /^(\d{1,2}):(\d{2})/.exec(hm ?? "") ?? /^(\d{1,2}):(\d{2})/.exec(dflt)!;
  return { hour: Math.min(23, Number(m[1])), minute: Number(m[2]) >= 30 ? 30 : 0 };
}

export function carStart(o: { pickup: { type: "airport" | "city"; value: string }; pickupDate: string; pickupTime: string; dropoffDate: string; dropoffTime: string }) {
  return { searchStartParameters: {
    pickup: { location: o.pickup, date: o.pickupDate, ...halfHour(o.pickupTime, "12:00") },
    dropoff: { date: o.dropoffDate, ...halfHour(o.dropoffTime, "10:00") },
  } };
}

export interface KayakCars {
  searchId?: string; cluster?: string; status?: string; currency?: string; days?: number;
  results?: { id: string; bookingOptions?: {
    providerCode?: string; agencyCode?: string; bookingUrl?: string; pickupLocationId?: string; paymentType?: string;
    price?: { price?: number };
    policy?: { cancellation?: { isUnlimited?: boolean; limitHours?: number }; mileage?: { code?: string } };
    car?: { type?: { code?: string; displayName?: string }; brand?: string; passengers?: number; bags?: number; transmission?: string };
  }[] }[];
  agencies?: Record<string, { displayName?: string }>;
  carLocations?: Record<string, { address?: string; cityName?: string; locationType?: string; airport?: { code?: string } }>;
  providers?: Record<string, { displayName?: string }>;
}

export interface CarOption {
  id: string; price: number; currency: string; car: string; type: string | null; seats: number | null; bags: number | null;
  automatic: boolean | null; agency: string | null; pickupAt: string | null; inTerminal: boolean; freeCancellation: boolean;
  payAtPickup: boolean; unlimitedKm: boolean; bookingUrl: string | null; seller: string | null; why: string[];
}

/** Every result as a CarOption, at its cheapest seller's price (the search asks for whole-rental totals). */
export function carOptions(r: KayakCars): CarOption[] {
  const out: CarOption[] = [];
  for (const res of r.results ?? []) {
    const b = [...(res.bookingOptions ?? [])].filter((x) => Number.isFinite(x.price?.price) && (x.price!.price as number) > 0).sort((x, y) => x.price!.price! - y.price!.price!)[0];
    if (!b) continue;
    const loc = b.pickupLocationId ? r.carLocations?.[b.pickupLocationId] : undefined;
    const t = b.car?.transmission;
    out.push({
      id: res.id, price: b.price!.price!, currency: r.currency ?? "USD",
      car: `${b.car?.brand ?? b.car?.type?.displayName ?? "Car"} or similar`, type: b.car?.type?.displayName ?? null,
      seats: b.car?.passengers ?? null, bags: b.car?.bags ?? null, automatic: t === "automatic" ? true : t === "manual" ? false : null,
      agency: b.agencyCode ? r.agencies?.[b.agencyCode]?.displayName ?? b.agencyCode : null,
      pickupAt: loc ? [loc.address, loc.cityName].filter(Boolean).join(", ") || null : null, inTerminal: loc?.locationType === "inTerminal",
      freeCancellation: !!b.policy?.cancellation?.isUnlimited, payAtPickup: b.paymentType === "payAtPickup", unlimitedKm: b.policy?.mileage?.code === "unlimited",
      bookingUrl: b.bookingUrl ?? null, seller: b.providerCode ? r.providers?.[b.providerCode]?.displayName ?? b.providerCode : null, why: [],
    });
  }
  return out;
}

/**
 * Three to five cars that fit the party, each with why: the best all-round, the cheapest, the cheapest
 * automatic, the most room for bags. Cars with too few seats are dropped while any fit; automatic_only
 * keeps only automatics.
 */
export function pickCars(all: CarOption[], opts: { seats?: number; automaticOnly?: boolean; max?: number } = {}): CarOption[] {
  const max = Math.min(5, Math.max(1, opts.max ?? 5));
  let pool = opts.automaticOnly ? all.filter((c) => c.automatic === true) : all;
  const fit = pool.filter((c) => !opts.seats || (c.seats ?? 0) >= opts.seats);
  if (fit.length) pool = fit;
  if (!pool.length) return [];
  const minP = Math.min(...pool.map((c) => c.price));
  const score = (c: CarOption) => c.price / minP + (c.automatic === false ? 0.15 : 0) + (c.inTerminal ? 0 : 0.08) + (c.freeCancellation ? 0 : 0.05) - 0.03 * Math.min(c.bags ?? 0, 5);
  const ranked = [...pool].sort((a, b) => score(a) - score(b));
  const picked: CarOption[] = [];
  const take = (c: CarOption | undefined, why: string) => {
    if (!c) return;
    const had = picked.find((p) => p.id === c.id);
    if (had) had.why.push(why); else if (picked.length < max) picked.push({ ...c, why: [why] });
  };
  take(ranked[0], "best all-round");
  take([...pool].sort((a, b) => a.price - b.price)[0], "cheapest");
  take([...pool].filter((c) => c.automatic).sort((a, b) => a.price - b.price)[0], "cheapest automatic");
  take([...pool].sort((a, b) => (b.bags ?? 0) - (a.bags ?? 0) || a.price - b.price)[0], "most room for bags");
  for (const c of ranked) if (picked.length < max && !picked.some((p) => p.id === c.id)) take(c, "good value");
  return picked;
}
