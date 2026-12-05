/**
 * A cruise card's photo of the ship itself (5 Dec 2026): Wikimedia Commons has
 * free, credited photos of most named ships. Picked once, when the cruise is
 * added, and kept on the boarding card as details.ship_photo {url, credit, page}.
 * Commons' licence needs the credit shown, so the card shows it.
 */

export type ShipPhoto = { url: string; credit: string; page: string };

type CommonsPage = { index?: number; title: string; imageinfo?: { thumburl?: string; width?: number; height?: number; descriptionurl?: string; extmetadata?: Record<string, { value?: string }> }[] };

const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const plain = (html: string | undefined) => (html ?? "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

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
  const res = await fetch(`https://commons.wikimedia.org/w/api.php?${q}`, { headers: { "user-agent": "RoamTripPlanner/1.0 (trip planner)" } });
  if (!res.ok) return null;
  const j = await res.json() as { query?: { pages?: Record<string, CommonsPage> } };
  return pickShipPhoto(ship, Object.values(j.query?.pages ?? {}));
}
