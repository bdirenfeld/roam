/**
 * KAYAK's Hotels Search API (Affiliate Network, 1 Dec 2026) — the request and the reading of its
 * answers, pure. The calls are in lib/mcp/hotelSearch. Docs: developers.kayak.com/hotels-search-api.
 *
 * Unlike flights and cars, hotels are plain GETs: /api/3.0/hotels (a destination's hotels, repeated
 * until isComplete) and /api/3.0/hotel (one hotel's rates, each with its seller and bookUri). The list
 * carries each hotel's lowest nightly rate; the whole-stay price and the booking link come from the
 * one-hotel call, made only for the few that are shown. In the answer, the one-hotel rates are under
 * `results` (the docs call them `rates`; the live API sends an empty `rates` beside them).
 */

/** Who is staying, in KAYAK's rooms format: "2:9,7" (two adults, children 9 and 7), rooms split by "|". */
export function hotelRooms(adults: number, kidAges: number[], rooms = 1): string {
  const n = Math.max(1, Math.min(rooms, adults, 8));
  const per = Array.from({ length: n }, (_, i) => ({ adults: Math.floor(adults / n) + (i < adults % n ? 1 : 0), kids: [] as number[] }));
  kidAges.forEach((a, i) => per[i % n].kids.push(a));
  return per.map((r) => (r.kids.length ? `${r.adults}:${r.kids.join(",")}` : String(r.adults))).join("|");
}

export interface KayakHotelList {
  isComplete?: boolean; currencyCode?: string; totalResults?: number;
  results?: { id: number; key: string; name: string; address?: string; latitude?: number; longitude?: number; starRating?: number; lowestRate?: number; guestRating?: number; numberOfReviews?: number; images?: { large?: string }[] }[];
}
export interface KayakHotelDetail {
  isComplete?: boolean; currencyCode?: string;
  providers?: { code: string; name?: string }[];
  results?: { roomName?: string; totalRate?: number; hasFreeCancellation?: boolean; canPayLater?: boolean; providerIndex?: number; bookUri?: string }[];
}

export interface HotelOption {
  key: string; name: string; address: string | null; lat: number | null; lng: number | null;
  stars: number | null; rating: number | null; reviews: number; nightly: number; photo: string | null; why: string[];
}

const SANDBOX_IMG = /\/affiliate\/sandbox\.png$/;
export function hotelOptions(r: KayakHotelList): HotelOption[] {
  return (r.results ?? []).filter((h) => h.key && h.name && Number.isFinite(h.lowestRate) && (h.lowestRate as number) > 0).map((h) => ({
    key: h.key, name: h.name, address: h.address ?? null, lat: h.latitude ?? null, lng: h.longitude ?? null,
    stars: h.starRating || null, rating: h.guestRating || null, reviews: h.numberOfReviews ?? 0, nightly: h.lowestRate as number,
    photo: h.images?.[0]?.large && !SANDBOX_IMG.test(h.images[0].large) ? h.images[0].large : null, why: [],
  }));
}

/**
 * Three to five hotels, each with why: the best all-round (price against guest rating and stars), the
 * cheapest, the best rated (with enough reviews to mean it), then good value. A rating out of 10 under
 * 7, or under 30 reviews, counts for little.
 */
export function pickHotels(all: HotelOption[], opts: { max?: number; minStars?: number } = {}): HotelOption[] {
  const max = Math.min(5, Math.max(1, opts.max ?? 5));
  const pool = all.filter((h) => !opts.minStars || (h.stars ?? 0) >= opts.minStars);
  if (!pool.length) return [];
  const minP = Math.min(...pool.map((h) => h.nightly));
  const trusted = (h: HotelOption) => (h.reviews >= 30 ? h.rating ?? 0 : Math.min(h.rating ?? 0, 7));
  const score = (h: HotelOption) => h.nightly / minP - 0.25 * Math.max(0, trusted(h) - 7) - 0.05 * (h.stars ?? 0);
  const ranked = [...pool].sort((a, b) => score(a) - score(b));
  const picked: HotelOption[] = [];
  const take = (h: HotelOption | undefined, why: string) => {
    if (!h) return;
    const had = picked.find((p) => p.key === h.key);
    if (had) had.why.push(why); else if (picked.length < max) picked.push({ ...h, why: [why] });
  };
  take(ranked[0], "best all-round");
  take([...pool].sort((a, b) => a.nightly - b.nightly)[0], "cheapest");
  take([...pool].filter((h) => h.reviews >= 30).sort((a, b) => trusted(b) - trusted(a) || a.nightly - b.nightly)[0], "best rated");
  for (const h of ranked) if (picked.length < max && !picked.some((p) => p.key === h.key)) take(h, "good value");
  return picked;
}

/** One hotel's cheapest rate for the stay: its total, the room, and where to book it. */
export function cheapestRate(d: KayakHotelDetail): { total: number; room: string | null; freeCancellation: boolean; payLater: boolean; url: string | null; seller: string | null } | null {
  const rate = [...(d.results ?? [])].filter((x) => Number.isFinite(x.totalRate) && (x.totalRate as number) > 0).sort((a, b) => (a.totalRate as number) - (b.totalRate as number))[0];
  if (!rate) return null;
  const seller = rate.providerIndex != null ? d.providers?.[rate.providerIndex] : undefined;
  return { total: rate.totalRate as number, room: rate.roomName ?? null, freeCancellation: !!rate.hasFreeCancellation, payLater: !!rate.canPayLater, url: rate.bookUri ?? null, seller: seller?.name ?? seller?.code ?? null };
}
