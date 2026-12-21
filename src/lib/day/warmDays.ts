/**
 * Which days to load ahead while one is open (20 Dec 2026, speed).
 *
 * Only the days either side used to be warmed, so a tap on any other date in
 * the strip waited on the server. Now: the next and previous day at once (a
 * swipe goes there), then the rest of the week around this day, nearest first,
 * once the phone is idle. At most `reach` days each way.
 */
export function daysToWarm<T extends { id: string }>(days: T[], currentId: string, reach = 3): { now: string[]; idle: string[] } {
  const i = days.findIndex((d) => d.id === currentId);
  if (i < 0) return { now: [], idle: [] };
  const at = (j: number) => (j >= 0 && j < days.length ? days[j].id : null);
  const now = [at(i + 1), at(i - 1)].filter((x): x is string => !!x);
  const idle: string[] = [];
  for (let step = 2; step <= reach; step++) {
    for (const j of [i + step, i - step]) { const id = at(j); if (id) idle.push(id); }
  }
  return { now, idle };
}
