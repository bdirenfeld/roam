// One pin per place (27 Dec 2026). Putting a saved place on a day makes a second card for the
// day and keeps the saved one (lib/scheduleCard, Plan my trip's draftRows), so the maps drew two
// pins on one spot: one journey had 21 of them, the saved one's thumbs-up over a filled pin
// nobody could see. The maps draw the day's pin only, and it carries the saved one's thumbs-up.
// Nothing is changed in the cards themselves: take the place off the day and the saved pin is back.
interface PinCard {
  id: string;
  place_id?: string | null;
  day_id?: string | null;
  status?: string | null;
  details?: unknown;
}

const recommended = (c: PinCard) => !!(c.details as { recommended_by?: unknown } | null)?.recommended_by;

export interface OnePin {
  /** Saved cards whose place is on a day: no pin of their own. */
  hidden: Set<string>;
  /** Day cards that show a thumbs-up because their saved card has one. */
  thumbs: Set<string>;
}

export function onePin(cards: PinCard[]): OnePin {
  const onDay = new Map<string, string[]>();
  for (const c of cards) {
    if (c.status !== "in_itinerary" || !c.day_id || !c.place_id) continue;
    onDay.set(c.place_id, [...(onDay.get(c.place_id) ?? []), c.id]);
  }
  const hidden = new Set<string>();
  const thumbs = new Set<string>();
  for (const c of cards) {
    if (c.status !== "interested" || !c.place_id) continue;
    const twins = onDay.get(c.place_id);
    if (!twins) continue;
    hidden.add(c.id);
    if (recommended(c)) twins.forEach((id) => thumbs.add(id));
  }
  return { hidden, thumbs };
}
