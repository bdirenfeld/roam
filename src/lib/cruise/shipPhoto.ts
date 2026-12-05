/**
 * A cruise card's photo of the ship itself (5 Dec 2026): Wikimedia Commons has
 * free, credited photos of most named ships. Picked once, when the cruise is
 * added, and kept on the boarding card as details.ship_photo {url, credit, page}.
 * Commons' licence needs the credit shown, so the card shows it.
 */

export type ShipPhoto = { url: string; credit: string; page: string };

// Wikimedia asks every API client to name itself with a way to reach it, and throttles those that do not.
const UA = "RoamTripPlanner/1.0 (https://roam-roan.vercel.app; trip planner)";

type CommonsPage = { index?: number; title: string; imageinfo?: { thumburl?: string; width?: number; height?: number; descriptionurl?: string; extmetadata?: Record<string, { value?: string }> }[] };

const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const plain = (html: string | undefined) => (html ?? "").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/\s+/g, " ").trim();

/** The best photo of `ship` from a Commons search: its name in the file's title, alone, landscape. */
export function pickShipPhoto(ship: string, pages: CommonsPage[]): ShipPhoto | null {
  const want = norm(ship);
  const scored = pages.flatMap((p) => {
    const i = p.imageinfo?.[0];
    if (!i?.thumburl || !i.width || !i.height) return [];
    const t = norm(p.title.replace(/^File:/, "").replace(/\.[a-z]+$/i, ""));
    if (!t.includes(want)) return [];
    let score = 10 - (p.index ?? 10) * 0.1;
    if (/\b(and|assisted|with|next to|alongside)\b/.test(t)) score -= 4; // another ship in the frame
    if (i.width >= i.height * 1.2) score += 2;
    if (i.width < 800) score -= 3;
    const md = i.extmetadata ?? {};
    const credit = [plain(md.Artist?.value), plain(md.LicenseShortName?.value)].filter(Boolean).join(" · ");
    return [{ score, photo: { url: i.thumburl, credit: credit || "Wikimedia Commons", page: i.descriptionurl ?? `https://commons.wikimedia.org/wiki/${encodeURIComponent(p.title)}` } }];
  });
  scored.sort((a, b) => b.score - a.score);
  return scored[0]?.photo ?? null;
}

/** Search Commons for the ship; null when nothing named for it is found. */
export async function fetchShipPhoto(ship: string): Promise<ShipPhoto | null> {
  const q = new URLSearchParams({
    action: "query", generator: "search", gsrsearch: `"${ship}" ship`, gsrnamespace: "6", gsrlimit: "10",
    prop: "imageinfo", iiprop: "url|extmetadata|size", iiurlwidth: "1200", format: "json", origin: "*",
  });
  const res = await fetch(`https://commons.wikimedia.org/w/api.php?${q}`, { headers: { "user-agent": UA } });
  if (!res.ok) return null;
  const j = await res.json() as { query?: { pages?: Record<string, CommonsPage> } };
  return pickShipPhoto(ship, Object.values(j.query?.pages ?? {}));
}

const STOP = new Set(["the", "and", "with", "tour", "tours", "day", "half", "full", "trip", "experience", "transfer", "airport", "by", "of", "to", "a", "in", "on", "at", "from", "for", "your", "choose", "excursion", "lunch", "cruise", "terminal", "pier", "port", "dock"]);
/** The words worth matching in a file's title: places and things, not tour-speak. */
export const keywords = (q: string): string[] => Array.from(new Set(norm(q).split(" ").filter((w) => w.length > 2 && !STOP.has(w))));

/** "Speedboat Tour to the Pitons | Castries, St Lucia" → town "Castries", country "St Lucia" (lib/mcp/cruise tourPhotoQuery). */
const placeOf = (q: string) => {
  const [, right] = q.split(" | ");
  const parts = (right ?? q).split(",").map((x) => x.trim()).filter(Boolean);
  return { town: parts[0] ?? q, country: parts.length > 1 ? parts[parts.length - 1] : "" };
};

/**
 * A good landscape photo for a tour from a Commons search: the PLACE named in its title (5 Dec 2026: "beach"
 * alone found a beach in Scotland), the tour's own words and scenery as a bonus, never a vehicle or a plaque.
 */
export function pickCommonsPhoto(query: string, pages: CommonsPage[]): ShipPhoto | null {
  const { town, country } = placeOf(query);
  const where = keywords(town), land = keywords(country).filter((w) => !where.includes(w));
  const want = keywords(query).filter((w) => !where.includes(w) && !land.includes(w));
  const seen = new Set<string>();
  const scored = pages.flatMap((p) => {
    const i = p.imageinfo?.[0];
    if (!i?.thumburl || !i.width || !i.height || i.width < 1000 || i.width < i.height * 1.2) return [];
    const t = norm(p.title.replace(/^File:/, "").replace(/\.[a-z]+$/i, ""));
    if (seen.has(p.title)) return [];
    seen.add(p.title);
    const at = where.filter((w) => t.includes(w)).length;
    if (!at) return [];
    const scenic = /\b(beach|bay|island|coast|view|panorama|reef|sea|harbou?r|waterfront|lagoon|snorkel(ing)?|catamaran|sunset|pitons?|mountain|cove)\b/.test(t) ? 4 : 0;
    // A short town name matches anywhere (St John's: a church in Macedonia), so with a country given the
    // photo names the country too, or is plainly scenery.
    const inLand = land.some((w) => t.includes(w));
    if (land.length && !inLand && !scenic) return [];
    const hits = want.filter((w) => t.includes(w)).length + (inLand ? 1 : 0);
    // Scenery, not vehicles or news (5 Dec 2026: a bus for Fort-de-France, a coast guard cutter for Barbados).
    if (/\b(map|logo|flag|diagram|plan|sign|stamp|coat of arms|plaque|office|bus|imo|cutter|truck|tram|locomotive|aircraft|airport|police|protest|crash|election|ferry)\b/.test(t)) return [];
    const md = i.extmetadata ?? {};
    const credit = [plain(md.Artist?.value), plain(md.LicenseShortName?.value)].filter(Boolean).join(" · ");
    return [{ score: at * 2 + hits * 3 + scenic - (p.index ?? 10) * 0.1, photo: { url: i.thumburl, credit: credit || "Wikimedia Commons", page: i.descriptionurl ?? `https://commons.wikimedia.org/wiki/${encodeURIComponent(p.title)}` } }];
  });
  scored.sort((a, b) => b.score - a.score);
  return scored[0]?.photo ?? null;
}

/** Search Commons for a tour's photo, no key needed (5 Dec 2026: Unsplash's key is server-only). */
export async function fetchCommonsPhoto(query: string): Promise<ShipPhoto | null> {
  const place = keywords(placeOf(query).town).join(" ");
  const kw = keywords(query).join(" ");
  // Up to three searches, one at a time and stopping at the first good photo (5 Dec 2026: Commons rate-limits
  // bursts): the tour's own words, the town with scenery words (its bay, not its city bus), the town alone.
  // The picker keeps only photos naming the town, and prefers scenery.
  const search = async (s: string, offset: number) => {
    const q = new URLSearchParams({
      action: "query", generator: "search", gsrsearch: s, gsrnamespace: "6", gsrlimit: "15",
      prop: "imageinfo", iiprop: "url|extmetadata|size", iiurlwidth: "1200", format: "json", origin: "*",
    });
    const res = await fetch(`https://commons.wikimedia.org/w/api.php?${q}`, { headers: { "user-agent": UA } }).catch(() => null);
    if (!res?.ok) return [];
    const j = await res.json() as { query?: { pages?: Record<string, CommonsPage> } };
    return Object.values(j.query?.pages ?? {}).map((p) => ({ ...p, index: (p.index ?? 10) + offset }));
  };
  const seen: CommonsPage[] = [];
  for (const [q, offset] of [[kw !== place ? kw : "", 0], [`${place} beach OR bay OR coast OR view OR harbour`, 0], [place, 5]] as [string, number][]) {
    if (!q) continue;
    seen.push(...await search(q, offset));
    const p = pickCommonsPhoto(query, seen);
    if (p) return p;
  }
  return null;
}
