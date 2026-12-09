/**
 * The week at a glance on a phone turned sideways (8 Dec 2026, Brennan: "if you turned your phone
 * sideways could it give you an Outlook view of the entire week?"; mock D/E approved the same day).
 *
 * An hour grid, days across, the whole day on one screen, every stop readable. What it is built
 * from is the computer week's own rules, not copies of them:
 *   • a port names its day and is not a block; time on a ship is pale blue (lib/plan/cruiseDays);
 *   • a flight is a grey band from takeoff to landing (lib/week/flightTime);
 *   • a travel leg (lib/travel/leg) is a dotted line, labelled only when it is long (45 min+) or
 *     ends at where you are staying ("→ Villa Zambaldi"); a short hop says nothing, because the
 *     next stop already says where you went;
 *   • the day's subtitle is the port, "At sea", or the day's own name (typed, else autoDayTitle).
 *
 * Geometry is separate (stackStops) so the screen can size it to the phone it is on.
 */
import type { Card, Day } from "@/types/database";
import { cardTimes } from "@/lib/cardTime";
import { cardTitle } from "@/lib/cardTitle";
import { autoDayTitle } from "@/lib/autoDayTitle";
import { isPortCard, portName } from "@/lib/cards/port";
import { cruiseDayIds, shipSpans, shipSpanSource } from "@/lib/plan/cruiseDays";
import { flightBands } from "@/lib/week/flightTime";
import { isPassFlight } from "@/lib/flights/pass";
import { isTravelLeg, legDestTitle, legDurationMins, iconSubType } from "@/lib/travel/leg";
import { stayRuns } from "@/lib/stays/stayRuns";
import { fmt12, NO_END_MIN } from "@/lib/week/layout";

export const GLANCE_DAYS = 7;
/** A leg this long or longer says where it goes and how long it takes. */
export const LONG_LEG_MIN = 45;

export type StopKind = "activity" | "food" | "logistics" | "note";

export interface GlanceStop { card: Card; start: number; end: number; open: boolean; name: string; kind: StopKind; inset: boolean }
/**
 * A name as a narrow column can show it: a bracketed aside goes ("Cantina De' Pucci (Restaurant &
 * Wine Window)", "Florence (Santa Maria Novella)", "Montepulciano (P7 car park)"). The card keeps
 * the full name; a tap shows it (9 Dec 2026: every cut-off name on the sideways week checked).
 */
export function brief(name: string): string {
  const short = name.replace(/\s*\([^)]*\)/g, "").replace(/\s{2,}/g, " ").trim();
  return short || name;
}

export interface GlanceLeg { card: Card; start: number; end: number; icon: string | null; label: string | null }
export interface GlanceBand { start: number; end: number; label: string | null; card: Card | null }
/**
 * The all-day row, as Google and Apple Calendar keep one above the hours (9 Dec 2026): where you
 * sleep that night, the port or "At sea" on a cruise, then anything on the day with no time —
 * the sideways week is a clock, so before this an untimed card simply didn't show.
 */
export interface GlanceAllDay { label: string; kind: "stay" | "port" | "sea" | "untimed"; card: Card | null }

export interface GlanceDock { min: number; label: string; card: Card }

export interface GlanceDay {
  day: Day;
  docks: GlanceDock[];
  allDay: GlanceAllDay[];
  subtitle: string | null;
  subtitleKind: "port" | "sea" | "name" | null;
  stops: GlanceStop[];
  legs: GlanceLeg[];
  ship: GlanceBand[];
  air: GlanceBand[];
}

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const kindOf = (c: Card): StopKind => {
  const t = c.place?.type;
  return t === "activity" || t === "food" || t === "logistics" ? t : "note";
};
const fmtDur = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}` : `${m}m`);
const norm = (s: string) => s.trim().toLowerCase();

/** The window of days a sideways week shows: the GLANCE_DAYS-long page that holds `dayId`. */
export function glanceWindow<D extends { id: string; date: string }>(days: D[], dayId: string, page = 0): { days: D[]; page: number; pages: number } {
  const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date));
  const pages = Math.max(1, Math.ceil(sorted.length / GLANCE_DAYS));
  const at = Math.max(0, sorted.findIndex((d) => d.id === dayId));
  const p = Math.min(pages - 1, Math.max(0, Math.floor(at / GLANCE_DAYS) + page));
  return { days: sorted.slice(p * GLANCE_DAYS, (p + 1) * GLANCE_DAYS), page: p, pages };
}

/**
 * Every day of the journey as the sideways week draws it. `days` is the whole journey (ship time
 * and flights cross days); `cards` every scheduled card of it, with its place.
 */
export function glanceDays(days: Day[], cards: Card[], tripEnd: string): GlanceDay[] {
  const live = cards.filter((c) => c.status !== "cut" && c.day_id);
  const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date));
  const byDay = new Map<string, Card[]>(sorted.map((d) => [d.id, [] as Card[]]));
  live.forEach((c) => byDay.get(c.day_id!)?.push(c));

  const ship = shipSpans(sorted, live);
  const onShip = cruiseDayIds(sorted, live);
  const air = flightBands(sorted, live, 0, 23);
  const runs = stayRuns(sorted.map((d) => ({ date: d.date, cards: byDay.get(d.id) ?? [] })), tripEnd);
  const stayNames = runs.map((r) => r.title).filter(Boolean);
  const stayOf = (to: string) => stayNames.find((s) => norm(s) === norm(to) || norm(s).includes(norm(to)) || norm(to).includes(norm(s))) ?? null;

  return sorted.map((day, i) => {
    const mine = byDay.get(day.id) ?? [];
    const ports = mine.filter(isPortCard);
    const stops: GlanceStop[] = [];
    const legs: GlanceLeg[] = [];
    const untimed: GlanceAllDay[] = [];
    for (const c of mine) {
      if (isPortCard(c)) continue;
      if (isPassFlight(c.details, c.place?.sub_type)) continue; // the grey band is the flight
      const t = cardTimes(c);
      if (!t.start) {
        if (c.place?.sub_type !== "hotel") untimed.push({ label: brief(isTravelLeg(c) ? `→ ${legDestTitle(c) ?? cardTitle(c)}` : cardTitle(c)), kind: "untimed", card: c });
        continue;
      }
      const start = toMin(t.start);
      if (isTravelLeg(c)) {
        const d = legDurationMins(c);
        const end = t.end ? Math.max(start + 1, toMin(t.end)) : start + (d ?? 15);
        const to = legDestTitle(c);
        const stay = to ? stayOf(to) : null;
        const mins = end - start;
        const dest = brief(stay ?? to ?? "");
        const label = mins >= LONG_LEG_MIN ? `→ ${dest} · ${fmtDur(mins)}` : stay ? `→ ${dest}` : null;
        legs.push({ card: c, start, end, icon: iconSubType(c), label: to ? label : null });
        continue;
      }
      const end = t.end && toMin(t.end) > start ? toMin(t.end) : start + NO_END_MIN;
      const run = c.place?.sub_type === "hotel" ? runs.find((r) => r.placeId === c.place_id && (r.checkIn === day.date || r.checkOut === day.date)) : null;
      const name = brief(run ? `${run.checkIn === day.date ? "Check in" : "Check out"} · ${run.title}` : cardTitle(c));
      stops.push({ card: c, start, end, open: !t.end, name, kind: kindOf(c), inset: false });
    }
    stops.sort((a, b) => a.start - b.start || b.end - a.end);
    // Something that happens inside a longer block (a snack stop during the Bravio, lunch at the
    // start of the Vernazza walk) sits over its right half; the longer block keeps the full width,
    // so both names show. Pushing it below instead put Cinque Terre's lunch two hours late.
    stops.forEach((a, j) => {
      a.inset = stops.slice(0, j).some((b) => !b.inset && b.start <= a.start && a.start < b.end && a.end <= b.end + 15 && b.end - b.start > a.end - a.start);
    });

    // The cruise as the computer week says it (9 Dec 2026, Brennan: "why did we take away the whole
    // on board or disembark the way that we have it on the desktop view?"): "On board" on 2 h or more
    // of blue, "At sea" on a whole day of it, each opening the port the ship just left; and "Docked in
    // Castries · 7am" where the time ashore starts, opening the port.
    const shipBands: GlanceBand[] = (ship.get(day.id) ?? []).map(([a, z]) => {
      const label = z - a >= 120 ? (a <= 0 && z >= 1440 ? "At sea" : "On board") : null;
      return { start: a, end: z, label, card: label ? shipSpanSource(sorted, live, day.id, a) : null };
    });
    const docks: GlanceDock[] = ports.filter((p) => p.start_time).map((p) => {
      const m = toMin(p.start_time!);
      return { min: m, label: `Docked in ${portName(p)} · ${fmt12(m)}`, card: p };
    });
    const airBands: GlanceBand[] = (air.get(day.id) ?? []).map((b) => ({
      start: b.from, end: b.to, card: b.card,
      label: b.takeoff ? `${fmt12(b.from)} → ${b.dest}` : `→ ${b.dest}`,
    }));

    let subtitle: string | null = null;
    let subtitleKind: GlanceDay["subtitleKind"] = null;
    if (ports.length) { subtitle = ports.map(portName).join(" · "); subtitleKind = "port"; }
    else if (onShip.has(day.id) && !shipBands.some((b) => b.start > 0 || b.end < 1440) && shipBands.length) { subtitle = "At sea"; subtitleKind = "sea"; }
    else {
      const typed = day.theme?.trim();
      const auto = autoDayTitle({ ...day, cards: mine } as Parameters<typeof autoDayTitle>[0], i === 0, i === sorted.length - 1);
      subtitle = typed || auto;
      subtitleKind = subtitle ? "name" : null;
    }
    const allDay: GlanceAllDay[] = [];
    if (subtitleKind === "port") ports.forEach((p) => allDay.push({ label: portName(p), kind: "port", card: p }));
    else if (subtitleKind === "sea") allDay.push({ label: "At sea", kind: "sea", card: null });
    else {
      const night = runs.find((r) => r.checkIn <= day.date && day.date < r.checkOut);
      if (night?.title) allDay.push({ label: brief(night.title), kind: "stay", card: live.find((c) => c.place_id === night.placeId) ?? null });
    }
    allDay.push(...untimed);
    return { day, docks, allDay, subtitle, subtitleKind, stops, legs, ship: shipBands, air: airBands };
  });
}

/** The hours the grid shows: 8 am to 10 pm, stretched to fit anything earlier or later in the window. */
export function glanceHours(window: GlanceDay[]): { from: number; to: number } {
  let from = 8, to = 22;
  for (const d of window) {
    for (const x of [...d.stops, ...d.legs]) {
      from = Math.min(from, Math.floor(x.start / 60));
      to = Math.max(to, Math.ceil(Math.min(x.end, 1440) / 60));
    }
  }
  return { from: Math.max(0, from), to: Math.min(24, to) };
}

export interface Stacked { stop: GlanceStop; top: number; height: number; lines: number; showTime: boolean; kids: boolean }

/**
 * Where each stop draws, in px. True start and at least one readable line; a long name gets a
 * second line only when the next stop leaves room, so a crowded afternoon (Florence: the Duomo,
 * the wine window, Pino's, Vivoli) drifts minutes, not the hour it did when every long name took
 * two lines. A one-line stop is pushed a few px rather than hidden; tapping gives the exact time.
 *
 * A stop inside a longer one (Il Pirata and the Castello inside Vernazza) nests: the longer one
 * keeps its name on a full-width first line, and the stops inside it stack below that line, almost
 * full width, the longer block growing to hold them (9 Dec 2026). Side by side, each got half a
 * column and neither name could be read ("Vernazza, you can't read") — the way Apple Calendar
 * nests rather than Google's equal columns, which only works with far more width than a phone
 * column has.
 */
export function stackStops(stops: GlanceStop[], pph: number, hourFrom: number, opts: { line?: number; charsPerLine?: number } = {}): Stacked[] {
  const line = opts.line ?? 12;
  const one = line + 2, two = 2 * line + 2;
  const cpl = opts.charsPerLine ?? 15;
  const y = (m: number) => (m / 60 - hourFrom) * pph;
  let lastBottom = -Infinity;
  const out: Stacked[] = [];
  const flow = stops.filter((s) => !s.inset);
  let parent: Stacked | null = null;
  let kidBottom = -Infinity;
  for (const s of stops) {
    const trueTop = y(s.start), trueHt = y(s.end) - trueTop - 1;
    if (s.inset && parent && parent.stop.start <= s.start && s.start < parent.stop.end) {
      const top = Math.max(trueTop, parent.top + one + 1, kidBottom + 1);
      const height = Math.max(one, Math.min(trueHt, trueTop + trueHt - top), s.name.length > cpl - 2 ? Math.min(two, Math.max(one, y(parent.stop.end) - top - 3)) : one);
      kidBottom = top + height;
      parent.kids = true;
      parent.showTime = false;
      parent.lines = 1;
      parent.height = Math.max(parent.height, kidBottom + 2 - parent.top);
      lastBottom = Math.max(lastBottom, parent.top + parent.height);
      out.push({ stop: s, top, height, lines: Math.max(1, Math.floor((height - 1) / line)), showTime: false, kids: false });
      continue;
    }
    const top = Math.max(trueTop, lastBottom + 1);
    const next = flow[flow.indexOf(s) + 1];
    const room = (next ? y(next.start) : Infinity) - top - 1;
    const need = s.name.length > cpl ? Math.min(two, Math.max(one, room)) : one;
    const height = Math.max(one, trueHt, need);
    const showTime = height >= 3 * line + 2;
    const lines = Math.max(1, Math.floor((height - 1 - (showTime ? line + 1 : 0)) / line));
    lastBottom = top + height;
    const placed: Stacked = { stop: s, top, height, lines, showTime, kids: false };
    out.push(placed);
    parent = placed;
    kidBottom = -Infinity;
  }
  return out;
}
