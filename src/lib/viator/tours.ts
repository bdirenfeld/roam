/**
 * Viator's Partner API, free-text search (Affiliate, Basic Access, 2 Dec 2026): the request and the
 * reading of its answer, pure. The calls are in lib/mcp/tourSearch. Docs: docs.viator.com/partner-api/
 * technical/#operation/searchFreeText (the page is drawn by script; its spec is in the HTML's
 * __redoc_state, which is where freetextSample.json came from).
 *
 * One POST /search/freetext finds a place's Viator destination id (searchType DESTINATIONS); a second
 * one, filtered to that destination and the trip's dates, finds its tours (PRODUCTS, up to 50).
 * Prices are Viator's "from" price per adult, the retail price an affiliate must show. productUrl is
 * the affiliate link (it carries Roam's partner id) and is passed on unchanged.
 */

export interface ViatorProduct {
  productCode?: string; title?: string; description?: string;
  images?: { isCover?: boolean; variants?: { width?: number; height?: number; url?: string }[] }[];
  reviews?: { totalReviews?: number; combinedAverageRating?: number };
  duration?: { fixedDurationInMinutes?: number; variableDurationFromMinutes?: number; variableDurationToMinutes?: number; unstructuredDuration?: string };
  pricing?: { summary?: { fromPrice?: number; fromPriceBeforeDiscount?: number }; currency?: string };
  productUrl?: string; flags?: string[]; confirmationType?: string;
}
export interface ViatorSearch {
  products?: { totalCount?: number; results?: ViatorProduct[] };
  destinations?: { totalCount?: number; results?: { id?: number; name?: string; parentDestinationName?: string }[] };
}

/** The body that finds a place's destination id. */
export function destinationQuery(place: string) {
  return { searchTerm: place, searchTypes: [{ searchType: "DESTINATIONS", pagination: { start: 1, count: 1 } }], currency: "USD" };
}

/** The body that finds tours: what (or the place's name), in the destination, on the trip's dates. */
export function toursQuery(o: { term: string; destinationId: string | null; from: string; to: string; currency: string; maxMinutes?: number }) {
  return {
    searchTerm: o.term,
    productFiltering: {
      ...(o.destinationId ? { destination: o.destinationId } : {}),
      dateRange: { from: o.from, to: o.to },
      ...(o.maxMinutes ? { durationInMinutes: { from: 0, to: o.maxMinutes } } : {}),
    },
    productSorting: { sort: "DEFAULT" },
    searchTypes: [{ searchType: "PRODUCTS", pagination: { start: 1, count: 50 } }],
    currency: o.currency,
  };
}

export interface TourOption {
  code: string; title: string; summary: string; rating: number | null; reviews: number;
  minutes: number | null; length: string | null; price: number; wasPrice: number | null; currency: string;
  url: string; photo: string | null; freeCancellation: boolean; likelyToSellOut: boolean; privateTour: boolean;
  instant: boolean; rank: number; why: string[];
}

/** "3 h", "1 h 30 min", "2–4 h", "45 min". */
export function lengthText(d: ViatorProduct["duration"]): { minutes: number | null; text: string | null } {
  const h = (m: number) => (m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`);
  if (d?.fixedDurationInMinutes) return { minutes: d.fixedDurationInMinutes, text: h(d.fixedDurationInMinutes) };
  const a = d?.variableDurationFromMinutes, b = d?.variableDurationToMinutes;
  if (a && b) return { minutes: Math.round((a + b) / 2), text: a % 60 === 0 && b % 60 === 0 ? `${a / 60}–${b / 60} h` : `${h(a)} to ${h(b)}` };
  if (a || b) return { minutes: (a || b)!, text: h((a || b)!) };
  return { minutes: null, text: d?.unstructuredDuration?.trim() || null };
}

/** The cover photo at about 720 px wide. */
function photo(p: ViatorProduct): string | null {
  const img = p.images?.find((i) => i.isCover) ?? p.images?.[0];
  const vs = (img?.variants ?? []).filter((v) => v.url && v.width);
  if (!vs.length) return null;
  return vs.reduce((best, v) => (Math.abs((v.width ?? 0) - 720) < Math.abs((best.width ?? 0) - 720) ? v : best)).url ?? null;
}

const clip = (s: string, n: number) => (s.length <= n ? s : s.slice(0, s.lastIndexOf(" ", n) > n * 0.6 ? s.lastIndexOf(" ", n) : n).replace(/[\s,.;:]+$/, "") + "…");

export function tourOptions(r: ViatorSearch): TourOption[] {
  return (r.products?.results ?? []).flatMap((p, rank) => {
    const price = p.pricing?.summary?.fromPrice;
    if (!p.productCode || !p.title || !p.productUrl || !Number.isFinite(price) || (price as number) <= 0) return [];
    const len = lengthText(p.duration);
    const before = p.pricing?.summary?.fromPriceBeforeDiscount;
    const flags = p.flags ?? [];
    return [{
      code: p.productCode, title: p.title.trim(), summary: clip((p.description ?? "").replace(/\s+/g, " ").trim(), 220),
      rating: p.reviews?.combinedAverageRating || null, reviews: p.reviews?.totalReviews ?? 0,
      minutes: len.minutes, length: len.text, price: price as number,
      wasPrice: before && before > (price as number) ? before : null, currency: p.pricing?.currency ?? "USD",
      url: p.productUrl, photo: photo(p), freeCancellation: flags.includes("FREE_CANCELLATION"), likelyToSellOut: flags.includes("LIKELY_TO_SELL_OUT"),
      privateTour: flags.includes("PRIVATE_TOUR"), instant: p.confirmationType === "INSTANT", rank, why: [],
    }];
  });
}

/** Rated well enough to put in front of a traveller: 4.3 or better on 10+ reviews. */
const proven = (t: TourOption) => (t.rating ?? 0) >= 4.3 && t.reviews >= 10;
/** Rating with a pull towards 4 for few reviews, so 5.0 on 2 reviews doesn't beat 4.9 on 3,000. */
const score = (t: TourOption) => ((t.rating ?? 0) * t.reviews + 4 * 20) / (t.reviews + 20);

/**
 * The few worth showing, each saying why: Viator's best match, the best rated, the most booked, the
 * cheapest and a private one, when they differ; then more of the best matches up to `max`. Unproven
 * tours (few or poor reviews) are left out unless there's nothing else.
 */
export function pickTours(all: TourOption[], o: { max?: number; privateOnly?: boolean } = {}): TourOption[] {
  const max = Math.max(1, Math.min(o.max ?? 5, 10));
  let pool = all.filter((t) => !o.privateOnly || t.privateTour);
  if (pool.filter(proven).length >= Math.min(3, max)) pool = pool.filter(proven);
  if (!pool.length) return [];
  const out: TourOption[] = [];
  const add = (t: TourOption | undefined, why: string) => {
    if (!t) return;
    const have = out.find((x) => x.code === t.code);
    if (have) { if (!have.why.includes(why)) have.why.push(why); return; }
    if (out.length < max) out.push({ ...t, why: [why] });
  };
  const by = (f: (a: TourOption, b: TourOption) => number) => [...pool].sort(f)[0];
  add(by((a, b) => a.rank - b.rank), "Viator's top match");
  add(by((a, b) => score(b) - score(a)), "best rated");
  add(by((a, b) => b.reviews - a.reviews), "most booked");
  add(by((a, b) => a.price - b.price), "cheapest");
  if (!o.privateOnly) add(pool.filter((t) => t.privateTour).sort((a, b) => score(b) - score(a))[0], "private, just your group");
  for (const t of [...pool].sort((a, b) => a.rank - b.rank)) { if (out.length >= max) break; if (!out.some((x) => x.code === t.code)) add(t, "also a top match"); }
  return out;
}
