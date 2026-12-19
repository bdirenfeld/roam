// ── The Plan my trip ending: what it says ─────────────────────────────────
// When Plan my trip finishes, one short full-screen ending plays over the
// app (Brennan, 18 Dec 2026: a receipt, a departure board, a flip clock, a
// luggage tag, a rail ticket or a neon sign, one at random). It shows only
// the trip: its name, its dates and the areas it was planned in. No status
// word ("the person knows it's planned, you showed it happening") and never
// a rundown of every day ("the animation does not need to show every single
// day"). The drawing is components/fx/planEnd.js; the wiring PlanEndFx.tsx.
// Mock: https://claude.ai/artifact/SKPegpMchVTZyCmc78SxWM

export const PLAN_END_KINDS = ["receipt", "board", "flipclock", "tag", "ticket", "neon"] as const;
export type PlanEndKind = (typeof PLAN_END_KINDS)[number];

export interface PlanEndWords {
  /** The trip's name, in capitals: "ITALY 2027". */
  title: string;
  /** "25 JUL – 9 AUG 2027". */
  dates: string;
  /** For the departure board, no year: "25 JUL-9 AUG". */
  shortDates: string;
  /** The areas it was planned in, in order, at most three. */
  places: string[];
  /** "VALLE D'ITRIA → SALENTO", or "" when there is no area to name. */
  route: string;
  /** The flip clock's run: every date of the trip as [day, MON], then back to the first. */
  flips: [string, string][];
}

const MON = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const MAX_FLIPS = 40;

function parse(d: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d ?? "");
  if (!m) return null;
  const v = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return isNaN(v.getTime()) ? null : v;
}
const dm = (d: Date) => `${d.getUTCDate()} ${MON[d.getUTCMonth()]}`;

export function planEndWords(trip: { title: string | null; start_date: string; end_date: string }, areas: string[] = []): PlanEndWords {
  const title = (trip.title ?? "").replace(/\s+/g, " ").trim().toUpperCase();
  const a = parse(trip.start_date), b = parse(trip.end_date) ?? a;
  let dates = "", shortDates = "";
  const flips: [string, string][] = [];
  if (a && b) {
    const sameYear = a.getUTCFullYear() === b.getUTCFullYear();
    const sameMonth = sameYear && a.getUTCMonth() === b.getUTCMonth();
    if (a.getTime() === b.getTime()) { dates = `${dm(a)} ${a.getUTCFullYear()}`; shortDates = dm(a); }
    else if (sameMonth) { dates = `${a.getUTCDate()} – ${dm(b)} ${b.getUTCFullYear()}`; shortDates = `${a.getUTCDate()}-${dm(b)}`; }
    else if (sameYear) { dates = `${dm(a)} – ${dm(b)} ${b.getUTCFullYear()}`; shortDates = `${dm(a)}-${dm(b)}`; }
    else { dates = `${dm(a)} ${a.getUTCFullYear()} – ${dm(b)} ${b.getUTCFullYear()}`; shortDates = `${dm(a)}-${dm(b)}`; }
    const n = Math.max(1, Math.round((b.getTime() - a.getTime()) / 86400000) + 1);
    const step = n > MAX_FLIPS ? n / MAX_FLIPS : 1;
    for (let i = 0; i < n && flips.length < MAX_FLIPS; i = Math.round((flips.length) * step)) {
      const d = new Date(a.getTime() + i * 86400000);
      flips.push([String(d.getUTCDate()), MON[d.getUTCMonth()]]);
    }
    flips.push([String(a.getUTCDate()), MON[a.getUTCMonth()]]);
  }
  const places: string[] = [];
  for (const raw of areas) {
    const p = (raw ?? "").replace(/\s+/g, " ").trim().toUpperCase();
    if (p && !places.includes(p)) places.push(p);
    if (places.length === 3) break;
  }
  return { title, dates, shortDates, places, route: places.join(" → "), flips };
}

/** One of the six, never the same one twice in a row. */
export function pickPlanEnd(last: string | null, rand: () => number = Math.random): PlanEndKind {
  const pool = PLAN_END_KINDS.filter((k) => k !== last);
  return pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))];
}
