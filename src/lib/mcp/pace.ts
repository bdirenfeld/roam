/**
 * The pace check in get_trip (12 Dec 2026, from the New York conference replan: the user had to point
 * out the empty afternoons himself). Each day is read the way a traveller reads it: is the morning
 * planned, is the afternoon, is there anything to do at all. The AI fills the gaps before it hands the
 * trip back, instead of waiting for the complaint.
 *
 * Morning is 9 to 12, afternoon 13 to 17: a half-day is empty when no timed card touches it. A day is
 * light when it has at most one thing to do (an activity, a tour or an event; meals and logistics don't
 * count) and under four planned hours between 9 and 21. Days mostly in the air or on the road (six
 * hours or more of flights and travel) are left alone, and so are a cruise's sea days.
 */

export interface PaceCard {
  day_id: string | null;
  start_time: string | null;
  end_time: string | null;
  details?: Record<string, unknown> | null;
  place?: { type: string | null; sub_type: string | null } | null;
}
export interface PaceDay { id: string; date: string; day_number: number; theme?: string | null }
export interface PaceFlag { date: string; day: number; empty_half_days: ("morning" | "afternoon")[]; light: boolean; things_to_do: number; planned_hours: number; untimed: number; note: string }

const HALF = { morning: [9 * 60, 12 * 60], afternoon: [13 * 60, 17 * 60] } as const;
const toM = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

const isStay = (c: PaceCard) => typeof c.details?.check_out === "string";
const isMove = (c: PaceCard) => typeof c.details?.origin_airport === "string" || !!c.details?.from || c.place?.sub_type === "transit" || c.place?.sub_type === "flight_arrival" || c.place?.sub_type === "flight_departure";
const isThing = (c: PaceCard) => !!c.details?.event || c.place?.type === "activity";

/** A card's span in minutes; a card with no end runs 30 minutes; an overnight end runs to midnight. */
function span(c: PaceCard): [number, number] | null {
  if (!c.start_time) return null;
  const s = toM(c.start_time);
  const e = c.end_time ? toM(c.end_time) : s + 30;
  return [s, e > s ? e : 24 * 60];
}

function overlap(a: [number, number], lo: number, hi: number): number {
  return Math.max(0, Math.min(a[1], hi) - Math.max(a[0], lo));
}

export function paceCheck(days: PaceDay[], cards: PaceCard[]): PaceFlag[] {
  const out: PaceFlag[] = [];
  for (const d of days) {
    if (d.theme && /\bat sea\b/i.test(d.theme)) continue;
    const mine = cards.filter((c) => c.day_id === d.id && !isStay(c));
    const timed = mine.map((c) => ({ c, s: span(c) })).filter((x): x is { c: PaceCard; s: [number, number] } => !!x.s);
    const moving = timed.filter((x) => isMove(x.c)).reduce((n, x) => n + (x.s[1] - x.s[0]), 0);
    if (moving >= 6 * 60) continue;
    const empty = (Object.keys(HALF) as ("morning" | "afternoon")[]).filter((k) => !timed.some((x) => overlap(x.s, HALF[k][0], HALF[k][1]) > 0));
    // Planned time between 9 and 21, overlaps counted once.
    const busy = new Set<number>();
    for (const x of timed) for (let m = Math.max(x.s[0], 9 * 60); m < Math.min(x.s[1], 21 * 60); m += 15) busy.add(m - (m % 15));
    const hours = Math.round((busy.size * 15) / 6) / 10;
    const things = mine.filter(isThing).length;
    const untimed = mine.filter((c) => !c.start_time).length;
    const light = things <= 1 && hours < 4;
    if (!empty.length && !light) continue;
    const parts: string[] = [];
    if (empty.length) parts.push(`nothing planned in the ${empty.join(" or the ")}`);
    if (light) parts.push(things ? "only one thing to do" : "nothing to do");
    if (untimed) parts.push(`${untimed} card${untimed === 1 ? "" : "s"} with no time yet`);
    out.push({ date: d.date, day: d.day_number, empty_half_days: empty, light, things_to_do: things, planned_hours: hours, untimed, note: parts.join("; ") });
  }
  return out;
}
