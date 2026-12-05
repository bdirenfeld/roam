/**
 * Cruises and tours through the connector (5 Dec 2026, his dad's Silversea cruise planned by Muse:
 * 74 of 86 cards were notes). The app already knows cruises (lib/cards/port, lib/plan/cruiseDays:
 * Port cards docks → all aboard, ship time pale blue, sea days) and tours (activity/guided), but the
 * connector had no door to either, so an AI fell back to notes. Pure planning here; the tools write.
 *
 * - add_cruise: "Board <ship>" at the embark terminal (a ship marker by its title, from its time),
 *   a Port card per port of call, "Disembark <ship>" on the last day (ends ship time), and each sea
 *   day titled "Day at sea" when it has no title. The same shapes the app writes from a cruise
 *   booking, except boarding is a terminal, not a Port: a Port card on boarding day would read the
 *   evening as time ashore (cruiseDays counts docks → midnight as ashore when there is no all aboard).
 * - add_tour: a real activity/guided place even when Google has no listing (Viator excursions).
 * - Notes: titles lose the clock and plan-speak an AI adds ("19:00 Dinner onboard — PLANNED"),
 *   because the card already has its time and its booked flag.
 */

export type CruisePortIn = { port: string; date: string; arrive?: string | null; depart?: string | null; nights?: number | null };
export type CruiseIn = {
  ship: string;
  board: { port: string; date: string; time?: string | null };
  disembark: { port?: string | null; date: string; time?: string | null };
  ports?: CruisePortIn[];
  sea_days?: string[];
};
export type CruiseRow =
  | { kind: "board" | "disembark"; date: string; start: string | null; query: string; title: string }
  | { kind: "port"; date: string; start: string | null; end: string | null; query: string; title: string; nights: number }
  | { kind: "sea"; date: string; title: "Day at sea" };

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const hhmm = (v: string | null | undefined): string | null => {
  const m = typeof v === "string" ? v.trim().match(/^(\d{1,2}):(\d{2})/) : null;
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
  return `${m[1].padStart(2, "0")}:${m[2]}:00`;
};

/** Every card and day title a cruise makes, in date order. Throws on a date outside board → disembark. */
export function cruisePlan(c: CruiseIn): CruiseRow[] {
  const ship = c.ship.trim();
  if (!ship) throw new Error("ship is required");
  const from = c.board.date, to = c.disembark.date;
  if (!ISO.test(from) || !ISO.test(to)) throw new Error("board.date and disembark.date must be YYYY-MM-DD");
  if (to <= from) throw new Error("disembark.date must be after board.date");
  const inside = (d: string) => ISO.test(d) && d >= from && d <= to;
  const rows: CruiseRow[] = [
    { kind: "board", date: from, start: hhmm(c.board.time) ?? "17:00:00", query: `${c.board.port.trim()} cruise terminal`, title: `Board ${ship}` },
  ];
  const portDates = new Set<string>();
  for (const p of c.ports ?? []) {
    if (!p.port?.trim()) continue;
    if (!inside(p.date)) throw new Error(`Port ${p.port} on ${p.date} is outside the cruise (${from} to ${to})`);
    const nights = Number.isInteger(p.nights) && (p.nights as number) > 0 ? (p.nights as number) : 0;
    rows.push({ kind: "port", date: p.date, start: hhmm(p.arrive), end: hhmm(p.depart), query: p.port.trim(), title: p.port.trim().split(",")[0].trim(), nights });
    portDates.add(p.date);
  }
  for (const d of c.sea_days ?? []) {
    if (!inside(d)) throw new Error(`Sea day ${d} is outside the cruise (${from} to ${to})`);
    if (!portDates.has(d)) rows.push({ kind: "sea", date: d, title: "Day at sea" });
  }
  const off = (c.disembark.port ?? c.board.port).trim();
  rows.push({ kind: "disembark", date: to, start: hhmm(c.disembark.time) ?? "08:00:00", query: `${off} cruise terminal`, title: `Disembark ${ship}` });
  return rows.sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * A note's title without the clock and plan-speak an AI adds. "19:00 Dinner onboard — PLANNED" →
 * "Dinner onboard"; "PROPOSAL — Catamaran Snorkel" → "Catamaran Snorkel". The card has its time and
 * booked flag already. Never empties a title: if nothing is left, the original stays.
 */
export function tidyTitle(title: string): string {
  let t = title.trim();
  t = t.replace(/^\d{1,2}[:.h]\d{2}\s*(?:[-–—:·]\s*)?/i, "");
  t = t.replace(/^(?:proposal|proposed|planned|idea|tentative|optional)\s*[-–—:]\s*/i, "");
  t = t.replace(/\s*[-–—(]\s*(?:planned|proposed|proposal|tentative|not booked|to book)\s*\)?\s*$/i, "");
  t = t.trim();
  return t || title.trim();
}

/**
 * What to ask Unsplash for when a tour comes with no photo (5 Dec 2026, Brennan: "any tour day ...
 * needs to have photos in it somehow"): the tour's name without its brackets, and the place's last
 * part (the island or country). coverQueries then falls back to the place alone.
 */
export function tourPhotoQuery(title: string, near: string | null): string {
  const core = title.replace(/\([^)]*\)/g, " ").replace(/\b(half|full)[- ]day\b/gi, " ").replace(/[:&]/g, " ").replace(/\s{2,}/g, " ").trim();
  // The town and the country (5 Dec 2026: the country alone found photos from anywhere on it), never a
  // plus code or a street. " | " parts the tour from its place: tour names have commas of their own.
  const parts = (near ?? "").split(",").map((p) => p.trim()).filter((p) => p && !p.includes("+") && !/\d/.test(p));
  const where = parts.slice(-2).join(", ");
  return where ? `${core} | ${where}` : core;
}

/** Notes without the "PLANNED — not booked." boilerplate (booked is a field, not a sentence). */
export function tidyNotes(text: string): string {
  const t = text
    .replace(/\b(?:PLANNED|PROPOSED)\s*[-–—:]\s*not booked(?:,\s*no confirmation(?:,\s*no price)?)?\.?\s*/gi, "")
    .replace(/(?:^|\s)not booked\.?(?=\s|$)/gi, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
  return t;
}
