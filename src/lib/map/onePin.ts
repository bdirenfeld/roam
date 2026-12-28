// One pin per place (27 Dec 2026). Putting a saved place on a day makes a second card for the
// day and keeps the saved one (lib/scheduleCard, Plan my trip's draftRows), so the maps drew two
// pins on one spot: one journey had 21 of them, the saved one's thumbs-up over a filled pin
// nobody could see. The maps draw the day's pin only.
// Nothing is changed in the cards themselves: take the place off the day and the saved pin is back.
// The day's pin shows its OWN "Recommended by" (28 Dec 2026). It used to borrow the saved card's, so
// clearing the name on the pin left the thumbs-up there. Every day card now carries the name itself
// (lib/scheduleCard, draftRows), and a change is written to both cards (lib/recommendedBy).
interface PinCard {
  id: string;
  place_id?: string | null;
  day_id?: string | null;
  status?: string | null;
}

export interface OnePin {
  /** Saved cards whose place is on a day: no pin of their own. */
  hidden: Set<string>;
}

export function onePin(cards: PinCard[]): OnePin {
  const onDay = new Map<string, string[]>();
  for (const c of cards) {
    if (c.status !== "in_itinerary" || !c.day_id || !c.place_id) continue;
    onDay.set(c.place_id, [...(onDay.get(c.place_id) ?? []), c.id]);
  }
  const hidden = new Set<string>();
  for (const c of cards) {
    if (c.status !== "interested" || !c.place_id) continue;
    if (onDay.has(c.place_id)) hidden.add(c.id);
  }
  return { hidden };
}
