// ── Guides ─────────────────────────────────────────────────────────────────
// What a cruise line or a host hands you that is not a booking (6 Dec 2026):
// a 68-page shore-excursion booklet (Dad's Silver Spirit sailing: 116 tours in
// 9 ports), a villa's 50-page house guide, a host's WhatsApp. Claude reads it
// once (./read) into this shape, stored in trip_guides.content.
//
// ONE shape for every kind (Brennan: "it just needs to be one feature that can
// work for all these different scenarios"):
//   places  — a cruise has one per port, with its date; a rental has one.
//   groups  — the source's own headings ("Highlight experiences", "Eat").
//   kind    — what + does: place → the trip map; tour → its port's day;
//             service (massage, groceries, a chef) → asks which day.
//   good    — the rules and practical notes (booking deadlines, check-out).

export type GuideKind = "place" | "tour" | "service";
export type GuideItem = { name: string; sub: string; detail?: string; card_id?: string; where?: string };
export type GuideGroup = { label: string; kind: GuideKind; items: GuideItem[] };
export type GuidePlace = { name: string; date: string | null; hours: string | null; near: string | null; groups: GuideGroup[] };
export type GuideContent = { good: { t: string; s: string }[]; places: GuidePlace[] };

const KINDS: GuideKind[] = ["place", "tour", "service"];
const MAX_PLACES = 30;
const MAX_ITEMS = 400;

export const GUIDE_PROMPT = `You read a travel guide that is NOT a booking: a cruise line's shore-excursion booklet, a holiday rental's house guide, or a host's message. Pull out what a traveller could do or use, and the practical rules.

Return ONLY a JSON object, no markdown:
{"title": "short name, e.g. 'Silversea tour booklet' or 'Villa house guide'",
 "good": [{"t": "one rule or practical note", "s": "one short line more"}],
 "places": [{"name": "port or stay name, e.g. 'Willemstad, Curaçao' or 'Villa'", "date": "YYYY-MM-DD or null", "hours": "e.g. '8:00 AM to 10:00 PM' or null", "near": "town and country, for the map, e.g. 'Willemstad, Curaçao'",
   "groups": [{"label": "the guide's own heading, e.g. 'Highlight experiences', 'Eat', 'Do', 'At the house'", "kind": "place|tour|service",
     "items": [{"name": "its name as written", "sub": "under 60 characters: length, price, the one thing to know", "detail": "under 25 words: what it is"}]}]}]}

Rules:
- Every item in the guide, none skipped, in the guide's order. A 100-tour booklet gives 100 items.
- kind "tour": a guided excursion or experience (has a length, a meeting point, a group). "place": somewhere you go yourself (a restaurant, beach, shop, sight). "service": something the host or ship arranges for you (massage, groceries, a chef, a transfer, cleaning).
- A cruise booklet: one place per port of call with its date and the ship's hours there; skip days at sea. A rental or a message: one place.
- good: at most 6. Booking and cancellation deadlines, check-in/out, Wi-Fi name, rubbish days, anything free that needs no booking. Never a door code or a password: write "on the fridge" or "in the guide" instead.
- Never invent a price, length or date the guide does not give.`;

const s = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const isoDate = (v: unknown): string | null => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v.trim()) ? v.trim() : null);

/** The first JSON object in Claude's text, whether bare, fenced or wrapped in prose. */
export function extractGuideJson(text: string): Record<string, unknown> | null {
  const t = text.trim();
  const tries = [t, t.match(/```(?:json)?\s*([\s\S]*?)```/)?.[1], t.match(/\{[\s\S]*\}/)?.[0]];
  for (const x of tries) {
    if (!x) continue;
    try { const o = JSON.parse(x.trim()); if (o && typeof o === "object" && !Array.isArray(o)) return o as Record<string, unknown>; } catch { /* next */ }
  }
  return null;
}

/**
 * Claude's answer, made safe to store and render: strings trimmed and capped,
 * unknown kinds read as places, empty groups and places dropped, at most 400
 * items in all. Returns the title Claude gave, or null.
 */
export function normalizeGuide(raw: Record<string, unknown> | null): { title: string | null; content: GuideContent } {
  const out: GuideContent = { good: [], places: [] };
  if (!raw) return { title: null, content: out };
  const good = Array.isArray(raw.good) ? raw.good : [];
  for (const g of good.slice(0, 6)) {
    const o = (g ?? {}) as Record<string, unknown>;
    const t = s(o.t, 120);
    if (t) out.good.push({ t, s: s(o.s, 160) });
  }
  let budget = MAX_ITEMS;
  const places = Array.isArray(raw.places) ? raw.places : [];
  for (const p of places.slice(0, MAX_PLACES)) {
    const po = (p ?? {}) as Record<string, unknown>;
    const groups: GuideGroup[] = [];
    for (const g of Array.isArray(po.groups) ? po.groups : []) {
      const go = (g ?? {}) as Record<string, unknown>;
      const kind = KINDS.includes(go.kind as GuideKind) ? (go.kind as GuideKind) : "place";
      const items: GuideItem[] = [];
      for (const it of Array.isArray(go.items) ? go.items : []) {
        if (budget <= 0) break;
        const io = (it ?? {}) as Record<string, unknown>;
        const name = s(io.name, 120);
        if (!name) continue;
        const item: GuideItem = { name, sub: s(io.sub, 90) };
        const detail = s(io.detail, 240);
        if (detail) item.detail = detail;
        items.push(item);
        budget--;
      }
      if (items.length) {
        const label = s(go.label, 60) || (kind === "tour" ? "Tours" : kind === "service" ? "Services" : "Places");
        const same = groups.find((x) => x.label === label && x.kind === kind);
        if (same) same.items.push(...items); else groups.push({ label, kind, items });
      }
    }
    if (groups.length) out.places.push({ name: s(po.name, 80) || "Places", date: isoDate(po.date), hours: s(po.hours, 60) || null, near: s(po.near, 100) || null, groups });
  }
  return { title: s(raw.title, 80) || null, content: out };
}

/** How many tips a guide holds. */
export function guideCount(c: GuideContent): number {
  return (c?.places ?? []).reduce((n, p) => n + p.groups.reduce((m, g) => m + g.items.length, 0), 0);
}

/** "116 tours", "24 tips": tours when every item is a tour. */
export function guideCountLabel(c: GuideContent): string {
  const n = guideCount(c);
  const allTours = n > 0 && (c?.places ?? []).every((p) => p.groups.every((g) => g.kind === "tour"));
  return `${n} ${allTours ? (n === 1 ? "tour" : "tours") : n === 1 ? "tip" : "tips"}`;
}

/** The item at an address, or null. */
export function guideItemAt(c: GuideContent, place: number, group: number, item: number): { place: GuidePlace; group: GuideGroup; item: GuideItem } | null {
  const p = c.places[place];
  const g = p?.groups[group];
  const it = g?.items[item];
  return p && g && it ? { place: p, group: g, item: it } : null;
}

/**
 * What the AI gets with the trip: one short line per tip, so a 116-tour
 * booklet costs a few thousand characters, not the 200,000 of the booklet.
 * get_guide gives one place in full.
 */
export function guideSummary(c: GuideContent): { good: string[]; places: { place: string; date: string | null; tips: string[] }[] } {
  return {
    good: (c?.good ?? []).map((g) => (g.s ? `${g.t} (${g.s})` : g.t)),
    places: (c?.places ?? []).map((p) => ({
      place: p.name,
      date: p.date,
      tips: p.groups.flatMap((g) => g.items.map((it) => `${g.kind}: ${it.name}${it.sub ? ` · ${it.sub}` : ""}${it.card_id ? " · already on the trip" : ""}`)),
    })),
  };
}

/** "Sun 10 Jan" for 2027-01-10. */
export function shortDate(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).replace(",", "");
}

/**
 * What + does for one tip, as a connector call, so the app's + and the AI add
 * things exactly the same way (a photo, a pin, a real tour card):
 *   place   → add_places on the trip map, searched near the guide's town
 *   tour    → add_tour on its port's day (on the map when the guide gives no date)
 *   service → add_note on the day the person picked
 */
export function guideAddCall(tripId: string, guideTitle: string, place: GuidePlace, group: GuideGroup, item: GuideItem, day?: string | null): { tool: string; args: Record<string, unknown> } {
  const about = [item.sub, item.detail].filter(Boolean).join(". ");
  if (group.kind === "place") {
    return { tool: "add_places", args: { trip_id: tripId, places: [{ query: [item.name, place.near].filter(Boolean).join(" "), ...(about ? { notes: `${about} (from ${guideTitle})` } : {}) }] } };
  }
  if (group.kind === "tour") {
    return { tool: "add_tour", args: { trip_id: tripId, title: item.name, ...(place.date ? { date: place.date } : {}), ...(place.near ? { near: place.near } : {}), description: about || item.name, notes: `From ${guideTitle}` } };
  }
  return { tool: "add_note", args: { trip_id: tripId, title: item.name, text: about ? `${about} (from ${guideTitle})` : `From ${guideTitle}`, ...(day ? { date: day } : {}), user_asked: true } };
}
