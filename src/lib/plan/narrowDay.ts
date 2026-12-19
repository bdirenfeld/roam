import { resolveDefaultDay } from "@/lib/resolveDefaultDay";

/**
 * Where a narrow screen goes from the week (19 Dec 2026, Brennan: the old
 * day-column board "I never wanted to see again"). A phone on "Desktop site"
 * sends a computer's user agent, so the server serves the week, but the
 * screen is phone-width: it now gets the phone's day, the day asked for if
 * there is one, else today's (clamped to the trip). `narrow=1` tells the day
 * page not to send a computer back to the week, which would loop.
 */
export function narrowDayHref(
  tripId: string,
  days: { id: string; date: string }[],
  askedDayId: string | null,
): string | null {
  const day = (askedDayId && days.find((d) => d.id === askedDayId)) || resolveDefaultDay(days);
  return day ? `/trips/${tripId}/days/${day.id}?narrow=1` : null;
}
