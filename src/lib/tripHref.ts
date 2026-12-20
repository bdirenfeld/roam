import { createTap } from "@/lib/plan/createOnce";
/**
 * Where a link to a journey should point, so it lands there in one step
 * (29 Sep 2026). On a computer an owner plans on the week; links used to go
 * to the journey's front door (or its day), which then sent the owner on to
 * the week, and for a moment the day-shaped loading screen showed ("it takes
 * me to the old day view for a second, and then to the week view"). A phone,
 * and a guest, open on the day.
 */
export function tripHref(tripId: string, o: { phone: boolean; owner: boolean; openDayId?: string | null }): string {
  // Guests too (17 Nov 2026): a computer opens the week, read only for a guest.
  if (!o.phone) return `/trips/${tripId}/plan`;
  return o.openDayId ? `/trips/${tripId}/days/${o.openDayId}` : `/trips/${tripId}`;
}

/**
 * Where a new journey opens (19 Dec 2026, Brennan). "Plan it for me" opens it
 * with its days being filled: the phone's map, the computer's week, each with
 * ?create=1 (they make the draft, play the ending, and leave "Journey planned ·
 * Undo"). "I'll plan it myself", or a journey with no days, opens as tripHref does.
 */
export function newJourneyHref(tripId: string, o: { phone: boolean; planForMe: boolean; firstDayId?: string | null; tap?: string }): string {
  if (o.planForMe && o.firstDayId) return o.phone ? `/trips/${tripId}/map?create=${o.tap ?? createTap()}` : `/trips/${tripId}/plan?create=${o.tap ?? createTap()}`;
  return tripHref(tripId, { phone: o.phone, owner: true, openDayId: o.firstDayId });
}
