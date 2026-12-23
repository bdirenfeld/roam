/**
 * Open a booking's own card from the Bookings sheet (22 Dec 2026). The screen underneath opens it when
 * it holds the card; otherwise the caller goes to the card's day with ?card=, which opens it there.
 * Going to the day alone did nothing you could see when you were already on it.
 */
export const OPEN_CARD = "roam:open-card";

/** True when a screen took it. */
export function askOpenCard(cardId: string): boolean {
  return !window.dispatchEvent(new CustomEvent(OPEN_CARD, { detail: { cardId }, cancelable: true }));
}

/** A screen's side: `take` says whether it opened the card. Returns the clean-up. */
export function onOpenCard(take: (cardId: string) => boolean): () => void {
  const on = (e: Event) => {
    const id = (e as CustomEvent<{ cardId?: string }>).detail?.cardId;
    if (id && !e.defaultPrevented && take(id)) e.preventDefault();
  };
  window.addEventListener(OPEN_CARD, on);
  return () => window.removeEventListener(OPEN_CARD, on);
}
