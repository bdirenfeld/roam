// ── "Recommended by" ──────────────────────────────────────────────────────
// A person, not a rating. `details.recommended_by` is a free-text name written
// by the map's add flow, the pin popup, and the card sheet's own field; every
// surface reads it through here so the wording can't drift.
//
// The line is written "via Gorav" everywhere — chosen over "Gorav's rec"
// because it survives names ending in s and reads the same at 10px as at 14px.

/** Pull a usable recommender name off a card's `details`, or null. */
export function readRecommendedBy(details: unknown): string | null {
  if (typeof details !== "object" || details === null) return null;
  const raw = (details as { recommended_by?: unknown }).recommended_by;
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** True when someone is named as recommending it. The map filters' "Recommended" pill reads this. */
export function isRecommended(details: unknown): boolean {
  return readRecommendedBy(details) !== null;
}

/**
 * The page that made you want to go, when the card has one (16 Nov 2026): the
 * TikTok, the article. A Google Maps link is not it — the add sheet saves one on
 * every map pick, and the address already does directions — so those don't count.
 */
export function recommendedLink(sourceUrl: string | null | undefined): { url: string; host: string } | null {
  if (!sourceUrl) return null;
  let u: URL;
  try { u = new URL(sourceUrl); } catch { return null; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const host = u.hostname.replace(/^www\./, "").replace(/^(vt|vm|m)\.(?=tiktok\.com$)/, "");
  const isMaps = /(^|\.)maps\.google\.[a-z.]+$/.test(u.hostname) || (/(^|\.)google\.[a-z.]+$/.test(u.hostname) && u.pathname.startsWith("/maps"))
    || u.hostname === "maps.app.goo.gl" || (u.hostname === "goo.gl" && u.pathname.startsWith("/maps"));
  return isMaps ? null : { url: sourceUrl, host };
}

/** Two links on the same site (www. ignored): a card's saved page and the place's website (16 Nov 2026). */
export function sameSite(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  try {
    const h = (u: string) => new URL(u).hostname.replace(/^www\./, "");
    return h(a) === h(b);
  } catch { return false; }
}

/** The one phrasing: "via Gorav". */
export function recommendedByLine(name: string): string {
  return `via ${name}`;
}

/** A card's details with the recommender set, or taken off when the name is blank. The key is deleted, never null. */
export function withRecommendedBy(details: unknown, value: string | null | undefined): Record<string, unknown> {
  const next = { ...((typeof details === "object" && details !== null ? details : {}) as Record<string, unknown>) };
  const name = (value ?? "").trim();
  if (name) next.recommended_by = name; else delete next.recommended_by;
  return next;
}

interface TwinDb {
  from(table: "cards"): {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    select(cols: string): any;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    update(row: { details: Record<string, unknown> }): any;
  };
}

/**
 * The same name on the place's other cards on this journey (28 Dec 2026). A place on a day is two cards, the
 * saved one and the day's; changing or clearing the name on one left the other holding the old one, and a
 * replan put it back. Best effort: the card being edited is already saved, so a failure here is only logged.
 */
export async function syncRecommendedBy(db: TwinDb, card: { id: string; trip_id?: string | null; place_id?: string | null }, value: string | null | undefined): Promise<number> {
  if (!card.trip_id || !card.place_id) return 0;
  const { data, error } = await db.from("cards").select("id, details").eq("trip_id", card.trip_id).eq("place_id", card.place_id).neq("id", card.id);
  if (error || !Array.isArray(data)) { if (error) console.error("[Roam] recommended by, other cards:", error.message); return 0; }
  const want = (value ?? "").trim() || null;
  let n = 0;
  for (const t of data as { id: string; details: unknown }[]) {
    if (readRecommendedBy(t.details) === want) continue;
    const { error: e } = await db.from("cards").update({ details: withRecommendedBy(t.details, want) }).eq("id", t.id);
    if (e) console.error("[Roam] recommended by, other cards:", e.message); else n++;
  }
  return n;
}

/**
 * The screen's copy of the same change (28 Dec 2026): the place's other cards in a list take the edited card's
 * name, so a saved pin that comes back when its place leaves the day is not showing the old one. The same list
 * comes back when nothing changed.
 */
export function shareRecommendedBy<T extends { id: string; place_id?: string | null; details?: unknown }>(cards: T[], edited: { id: string; place_id?: string | null; details?: unknown }): T[] {
  if (!edited.place_id) return cards;
  const want = readRecommendedBy(edited.details);
  let changed = false;
  const next = cards.map((c) => {
    if (c.id === edited.id || c.place_id !== edited.place_id || readRecommendedBy(c.details) === want) return c;
    changed = true;
    return { ...c, details: withRecommendedBy(c.details, want) };
  });
  return changed ? next : cards;
}
