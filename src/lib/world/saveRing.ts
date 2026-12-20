// ── A wishlist save rings the foot of its pin ──────────────────────────────
// (Brennan, 20 Dec 2026: a save gave no sign of where it went. He asked for "a
// circular pulse or ring around the bottom of it", mocked at the live app's
// speed, toned down once ("a little less"), then "yes build it".)
//
// When the map has arrived and the card opens, two light rings ripple out once
// from the pin's foot, the second a little after the first, then stop.

export const RING_MS = 1100;
export const RING_GAP_MS = 450;
/** The whole effect, after which its element is removed. */
export const RING_TOTAL_MS = RING_MS + RING_GAP_MS;

/** One ripple: from a dot at the foot to its full size, fading out. */
export function ringKeyframes(): Keyframe[] {
  return [
    { transform: "scale(.15)", opacity: 1 },
    { transform: "scale(.75)", opacity: 0.9, offset: 0.55 },
    { transform: "scale(1)", opacity: 0 },
  ];
}

/** A ring's look: a flat ellipse on the ground, in the wishlist's colour, with a light edge so it reads on water. */
export const RING_STYLE =
  "position:absolute;left:0;top:0;width:64px;height:23px;margin:-11.5px 0 0 -32px;border-radius:50%;"
  + "border:3px solid #5B62C4;background:rgba(124,131,214,.15);box-shadow:0 0 0 2px rgba(255,255,255,.85);"
  + "opacity:0;pointer-events:none;box-sizing:border-box;";

/** Two ripples, the second RING_GAP_MS after the first; each plays once. */
export function ringTimings(): { delay: number; duration: number; iterations: number }[] {
  return [0, RING_GAP_MS].map((delay) => ({ delay, duration: RING_MS, iterations: 1 }));
}
