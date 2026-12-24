/** Dates for the admin's four screens (24 Dec 2026). A period is "2026-12", "2026" or "from..to"; days are plain YYYY-MM-DD. */
export const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
const LONG = "January February March April May June July August September October November December".split(" ");
const DAY = 86_400_000;

export const dayNo = (d: string) => Math.round(Date.parse(d + "T12:00:00Z") / DAY - 0.5);
export const isoOf = (n: number) => new Date(n * DAY).toISOString().slice(0, 10);
/** "24 Dec" */
export const dm = (d: string) => `${+d.slice(8)} ${MONTHS[+d.slice(5, 7) - 1]}`;
/** Days from a to b. */
export const daysBetween = (a: string, b: string) => dayNo(b) - dayNo(a);

/** A month or a year, n later (or earlier). */
export const step = (k: string, n: number): string =>
  k.length === 4 ? String(+k + n) : new Date(Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1 + n, 1)).toISOString().slice(0, 7);
export const monthEnd = (m: string) => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).toISOString().slice(0, 10);

export function span(k: string): [string, string] {
  if (k.includes("..")) { const [a, b] = k.split(".."); return [a, b]; }
  return k.length === 4 ? [`${k}-01-01`, `${k}-12-31`] : [`${k}-01`, monthEnd(k)];
}
export function within(k: string, d: string | null | undefined): boolean {
  if (!d) return false;
  const [a, b] = span(k);
  return d >= a && d <= b;
}
export function monthsIn(k: string): string[] {
  const [a, b] = span(k), out: string[] = [];
  for (let m = a.slice(0, 7); m <= b.slice(0, 7) && out.length < 600; m = step(m, 1)) out.push(m);
  return out;
}
export function rangeLabel(a: string, b: string): string {
  if (a === b) return dm(a);
  if (a.slice(0, 7) === b.slice(0, 7)) return `${+a.slice(8)}–${dm(b)}`;
  return a.slice(0, 4) === b.slice(0, 4) ? `${dm(a)} – ${dm(b)}` : `${dm(a)} ${a.slice(0, 4)} – ${dm(b)} ${b.slice(0, 4)}`;
}
export function periodName(k: string): string {
  if (k.length === 4) return k;
  if (!k.includes("..")) return `${LONG[+k.slice(5) - 1]} ${k.slice(0, 4)}`;
  const [a, b] = span(k);
  return a.slice(8) === "01" && b === monthEnd(b.slice(0, 7)) && a.slice(0, 7) === b.slice(0, 7) ? periodName(a.slice(0, 7)) : rangeLabel(a, b);
}
export function presets(today: string, first: string): Record<string, string> {
  const m = today.slice(0, 7);
  return {
    "This month": m, "Last month": step(m, -1), "Last 3 months": `${step(m, -2)}-01..${today}`,
    "This year": today.slice(0, 4), "All time": `${first.slice(0, 7)}-01..${today}`,
  };
}
/** The fair comparison: the same stretch before, never part of a month against a whole one. Null when nothing came before. */
export function before(k: string, today: string, first: string): string | null {
  const a = span(k)[0]; let b = span(k)[1];
  if (b > today) b = today;
  if (a > b || a <= first) return null;
  if (a.slice(8) === "01") {
    const n = k.length === 4 ? 12 : monthsIn(`${a}..${b}`).length;
    const m = step(b.slice(0, 7), -n), end = monthEnd(m), same = m + b.slice(7);
    return `${step(a.slice(0, 7), -n)}-01..${b === monthEnd(b.slice(0, 7)) || same > end ? end : same}`;
  }
  const n = daysBetween(a, b) + 1;
  return `${isoOf(dayNo(a) - n)}..${isoOf(dayNo(a) - 1)}`;
}
/** How much of a month falls in the period; the current month counts only as far as today. */
export function shareOf(k: string, m: string, today: string): number {
  const [a, b] = span(k), s = `${m}-01`, e = m === today.slice(0, 7) ? today : monthEnd(m);
  const from = a > s ? a : s, to = b < e ? b : e;
  return to < from ? 0 : (daysBetween(from, to) + 1) / (daysBetween(s, e) + 1);
}
