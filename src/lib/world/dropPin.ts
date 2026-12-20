// ── A wishlist save drops its pin onto the world map ───────────────────────
// (Brennan, 20 Dec 2026: a save "doesn't really pulse or do anything". He
// asked what other apps do; Google and Apple Maps drop the new pin onto its
// place with a small bounce. Mocked on his world map, "yes build it".)
//
// The pin falls from above, lands, bounces once and settles; the place card
// opens only once it has landed, above the pin, never over it.

export const DROP_MS = 650;
/** How far above its place the pin starts, in CSS pixels. */
export const DROP_FROM_PX = 140;
/** If the map never says it has arrived, drop anyway after this. */
export const ARRIVE_TIMEOUT_MS = 1500;

/** The fall, as Web Animations keyframes on the pin (anchored at its tip). */
export function dropKeyframes(): Keyframe[] {
  return [
    { transform: `translateY(-${DROP_FROM_PX}px)`, opacity: 0, offset: 0 },
    { transform: `translateY(-${DROP_FROM_PX}px)`, opacity: 1, offset: 0.05 },
    { transform: "translateY(0)", opacity: 1, easing: "ease-out", offset: 0.55 },
    { transform: "translateY(-16px)", opacity: 1, easing: "ease-in", offset: 0.75 },
    { transform: "translateY(0)", opacity: 1, offset: 1 },
  ];
}

/** The world map's wishlist pin as a DOM element's markup: the same drawing as its map layer, at 26×32. */
export function pinMarkup(color: string, icon: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="26" height="32" viewBox="0 0 26 32">`
    + `<path d="M13 31s10.5-9.8 10.5-18A10.5 10.5 0 002.5 13c0 8.2 10.5 18 10.5 18z" fill="${color}" stroke="white" stroke-width="1.6"/>`
    + `<g transform="translate(6.4 6.2) scale(0.55)">${icon}</g></svg>`;
}

/** Leave the pin out of the map's own layer while its dropped copy falls, so there are never two. */
export function withoutDropping<T extends { key: string }>(pins: T[], dropping: string | null): T[] {
  return dropping ? pins.filter((p) => p.key !== dropping) : pins;
}
