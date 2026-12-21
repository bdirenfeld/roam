/**
 * One day map, kept from day to day (21 Dec 2026).
 *
 * The day screen remounts on every day change, and its map went with it: the
 * box went blank for most of a second, came back grey, then the pins popped
 * in. Brennan: "almost like a hiccup". Now the map is parked as one day leaves
 * and picked up by the next in the same frame. The old picture (map and pins)
 * stays on top until the new place has drawn, then fades. Never a glide or a
 * zoom on a day change: his ruling of 6 Oct 2026.
 */

export interface KeptMap {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  map: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  mb: any;
  /** The map's own box, moved from one day's screen to the next. */
  el: HTMLElement;
  /** Has shown a day already, so there is a picture to hold. */
  framed?: boolean;
  markers: { remove: () => void; getElement: () => HTMLElement }[];
}

/** How long a map with no day waits before it is thrown away. */
export const PARK_MS = 1500;
/** The old picture never outstays this, however slow the signal. */
export const HOLD_MAX_MS = 900;
export const FADE_MS = 180;

let parked: { kept: KeptMap; timer: ReturnType<typeof setTimeout> } | null = null;

export function parkMap(kept: KeptMap): void {
  if (parked) { clearTimeout(parked.timer); parked.kept.map.remove(); }
  kept.el.remove();
  parked = { kept, timer: setTimeout(() => { parked = null; kept.map.remove(); }, PARK_MS) };
}

export function takeParked(): KeptMap | null {
  if (!parked) return null;
  const { kept, timer } = parked;
  clearTimeout(timer);
  parked = null;
  return kept;
}

/**
 * Pins are drawn the moment a map exists, not when its last tile lands (21 Dec
 * 2026, "it goes to like a map, then jerks to the map with the pins"). Only the
 * icon font can hold them back: until it is here a pin would show the icon's
 * name as a word (globals.css hides them while data-pins-wait is set).
 */
export function pinsWaitForIcons(el: HTMLElement): void {
  const fonts = document.fonts as FontFaceSet | undefined;
  if (!fonts || fonts.check('16px "Material Symbols Outlined"')) return;
  el.setAttribute("data-pins-wait", "");
  const show = () => el.removeAttribute("data-pins-wait");
  fonts.load('16px "Material Symbols Outlined"').then(show, show);
}

const held = new WeakMap<HTMLElement, { pic: HTMLElement; stop: () => void }>();

/**
 * Put a still of the map and its pins over it. Call before moving the map and
 * changing its pins, then `revealMap`. Two quick taps keep the first still.
 */
export function holdPicture(kept: KeptMap): void {
  const now = held.get(kept.el);
  if (now) { now.stop(); return; }
  const src = kept.map.getCanvas() as HTMLCanvasElement;
  const pic = document.createElement("div");
  pic.setAttribute("data-map-still", "1");
  // Under Mapbox's own controls (z 2), over its canvas and pins.
  pic.style.cssText = `position:absolute;inset:0;z-index:1;overflow:hidden;pointer-events:none;transition:opacity ${FADE_MS}ms ease-out;`;
  const still = document.createElement("canvas");
  still.width = src.width; still.height = src.height;
  still.style.cssText = "position:absolute;inset:0;width:100%;height:100%;";
  try { still.getContext("2d")?.drawImage(src, 0, 0); } catch { /* no still: the map simply changes */ }
  pic.appendChild(still);
  for (const m of kept.markers) pic.appendChild(m.getElement().cloneNode(true));
  kept.el.appendChild(pic);
  held.set(kept.el, { pic, stop: () => {} });
}

/** Fade the still away once the map has drawn where it is now. */
export function revealMap(kept: KeptMap): void {
  const h = held.get(kept.el);
  if (!h) return;
  const { map, el } = kept;
  const lift = () => {
    h.stop();
    held.delete(el);
    h.pic.style.opacity = "0";
    setTimeout(() => h.pic.remove(), FADE_MS + 40);
  };
  const drawn = () => { if (map.areTilesLoaded()) lift(); };
  const cap = setTimeout(lift, HOLD_MAX_MS);
  h.stop = () => { clearTimeout(cap); map.off("render", drawn); };
  map.on("render", drawn);
  map.triggerRepaint();
}
