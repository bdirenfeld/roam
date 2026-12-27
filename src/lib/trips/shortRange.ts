/**
 * "Aug 24 – Sep 5, 2027": a journey's dates in plain words, for the top bar and its journey list.
 * No capitals (27 Dec 2026). The year is on it since the same day: after a few years of journeys,
 * "Mar 4 – Mar 12" could be any of them. A journey over New Year gets a year on each end.
 */
export function shortRange(start: string, end: string): string {
  const parts = (s: string) => {
    const [y, m, d] = s.split("-").map(Number);
    return { y, text: new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "short", day: "numeric" }) };
  };
  const a = parts(start);
  const b = parts(end);
  return a.y === b.y ? `${a.text} – ${b.text}, ${b.y}` : `${a.text}, ${a.y} – ${b.text}, ${b.y}`;
}
