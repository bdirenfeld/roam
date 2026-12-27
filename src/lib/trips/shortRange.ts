/** "Aug 24 – Sep 5": a journey's dates in plain words, for the top bar and its journey list (27 Dec 2026: no capitals). */
export function shortRange(start: string, end: string): string {
  const fmt = (s: string) => {
    const [y, m, d] = s.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  };
  return `${fmt(start)} – ${fmt(end)}`;
}
