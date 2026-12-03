/**
 * The phone day header's title: the month only ("September"), 2 Dec 2026.
 * The day strip right under it already shows the day ("4 SAT"), and
 * "Saturday, 4 September" ran under the List/Day switch, so a tap on the
 * date kept hitting the switch. Tapping the month opens the calendar.
 */
export function monthTitle(dateStr: string): string {
  const d = new Date(dateStr.slice(0, 10) + "T00:00:00");
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-GB", { month: "long" });
}
