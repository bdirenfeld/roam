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

let parked: { kept: KeptMap; timer: ReturnType<typeof setTimeout>; box: DOMRect } | null = null;

export function parkMap(kept: KeptMap): void {
  if (parked) { clearTimeout(parked.timer); parked.kept.map.remove(); }
  // Its shape on the screen, for the journey map's fade (coverWithDayMap).
  const box = kept.el.getBoundingClientRect();
  kept.el.remove();
  parked = { kept, box, timer: setTimeout(() => { parked = null; kept.map.remove(); }, PARK_MS) };
}

/** How long the day's map waits while the journey map is open over it. */
export const PARK_UNDER_MAP_MS = 10 * 60_000;

/** A parked map waits this long from now (the journey map opening, then closing). */
export function keepParked(ms: number): void {
  if (!parked) return;
  clearTimeout(parked.timer);
  const { kept } = parked;
  parked.timer = setTimeout(() => { if (parked?.kept === kept) parked = null; kept.map.remove(); }, ms);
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

/** The map and its pins as they are now, as a plain picture. */
function picture(kept: Pick<KeptMap, "map" | "markers">): HTMLElement {
  const src = kept.map.getCanvas() as HTMLCanvasElement;
  const pic = document.createElement("div");
  pic.setAttribute("data-map-still", "1");
  const still = document.createElement("canvas");
  still.width = src.width; still.height = src.height;
  still.style.cssText = "position:absolute;inset:0;width:100%;height:100%;";
  try { still.getContext("2d")?.drawImage(src, 0, 0); } catch { /* no still: the map simply changes */ }
  pic.appendChild(still);
  for (const m of kept.markers) pic.appendChild(m.getElement().cloneNode(true));
  return pic;
}

/** An old picture never outstays this over a map that is only being made. */
export const NEW_MAP_MAX_MS = 2500;
/**
 * Day to journey map, tapped before the map was ready (lib/map/warmJourney): the soft cover
 * goes as soon as the map has drawn, and by this at the latest. It was 0.75 s for a day, and
 * lifted on bare grey ("it goes grey for a second then shows the map", 21 Dec 2026).
 */
export const OPEN_MAX_MS = 2500;

/** `box` stays unseen, `pic` (if any) over it, until the map in it has drawn; then one fades into the other. */
function fadeIn(box: HTMLElement, pic: HTMLElement | null, maxMs: number): (map: KeptMap["map"]) => void {
  box.style.opacity = "0";
  let watched: KeptMap["map"] | null = null;
  let done = false;
  const lift = () => {
    if (done) return;
    done = true;
    clearTimeout(cap);
    watched?.off("render", drawn);
    box.style.transition = `opacity ${FADE_MS}ms ease-out`;
    box.style.opacity = "1";
    if (pic) { pic.style.transition = `opacity ${FADE_MS}ms ease-out`; pic.style.opacity = "0"; }
    setTimeout(() => { pic?.remove(); box.style.transition = ""; box.style.opacity = ""; }, FADE_MS + 40);
  };
  // A map with no style yet says its tiles are all in: it has none.
  const drawn = () => { if (watched.isStyleLoaded() && watched.areTilesLoaded()) lift(); };
  const cap = setTimeout(lift, maxMs);
  return (map) => { if (done) return; watched = map; map.on("render", drawn); };
}

/**
 * The map button on a day (21 Dec 2026, "a similar effect"): the whole screen is the
 * day's map, large and soft, while the journey map draws unseen, then one fades into
 * the other. Never the day's map sharp in its old place on top: Brennan saw "this
 * rectangle" and it looked broken.
 * Call before the first paint, with the journey map's box; null when no day map
 * has just left the screen. Hand the returned call the new map.
 */
export function coverWithDayMap(box: HTMLElement): ((map: KeptMap["map"]) => void) | null {
  if (!parked || !parked.kept.framed || !parked.box.width || !box.parentElement) return null;
  const { kept, box: at } = parked;
  const pic = document.createElement("div");
  pic.setAttribute("data-map-still", "1");
  pic.style.cssText = "position:absolute;inset:0;overflow:hidden;pointer-events:none;background:#EEF0EC;";
  const src = kept.map.getCanvas() as HTMLCanvasElement;
  const soft = document.createElement("canvas");
  soft.width = 96; soft.height = Math.max(1, Math.round((96 * at.height) / at.width));
  soft.style.cssText = "position:absolute;inset:-8%;width:116%;height:116%;object-fit:cover;filter:blur(18px);";
  try { soft.getContext("2d")?.drawImage(src, 0, 0, soft.width, soft.height); } catch { /* the plain ground shows */ }
  pic.append(soft);
  box.after(pic);
  return fadeIn(box, pic, OPEN_MAX_MS);
}

let big: { pic: HTMLElement; box: DOMRect; timer: ReturnType<typeof setTimeout> } | null = null;

/** The journey map is leaving: keep its picture for the day it may be going back to. */
export function leaveBigMap(kept: Pick<KeptMap, "map" | "el">): void {
  const box = kept.el.getBoundingClientRect();
  if (!box.width) return;
  if (big) clearTimeout(big.timer);
  // No pins: the whole trip's, squeezed into the day's box, looked like a broken day map.
  big = { pic: picture({ map: kept.map, markers: [] }), box, timer: setTimeout(() => { big = null; }, PARK_MS) };
}

/**
 * A day's first map. Back from the journey map, the day's box is a window onto
 * that map, soft and without its pins, until the day's own has drawn. From anywhere else
 * (the main screen) there is no map to hold, so it fades in once drawn.
 */
export function coverDayBox(box: HTMLElement): HTMLElement | null {
  if (!big) return null;
  const { pic, box: at, timer } = big;
  clearTimeout(timer);
  big = null;
  const here = box.getBoundingClientRect();
  const view = document.createElement("div");
  view.style.cssText = "position:absolute;inset:0;z-index:1;overflow:hidden;pointer-events:none;";
  pic.style.cssText = `position:absolute;left:${at.left - here.left}px;top:${at.top - here.top}px;width:${at.width}px;height:${at.height}px;filter:blur(14px);`;
  view.appendChild(pic);
  box.appendChild(view);
  return view;
}

/** Show a day's first map once it has drawn, over whatever coverDayBox left. */
export function openDayMap(kept: KeptMap, cover: HTMLElement | null): void {
  fadeIn(kept.el, cover, NEW_MAP_MAX_MS)(kept.map);
}

const held = new WeakMap<HTMLElement, { pic: HTMLElement; stop: () => void }>();

/**
 * Put a still of the map and its pins over it. Call before moving the map and
 * changing its pins, then `revealMap`. Two quick taps keep the first still.
 */
export function holdPicture(kept: KeptMap): void {
  const now = held.get(kept.el);
  if (now) { now.stop(); return; }
  const pic = picture(kept);
  // Under Mapbox's own controls (z 2), over its canvas and pins.
  pic.style.cssText = `position:absolute;inset:0;z-index:1;overflow:hidden;pointer-events:none;transition:opacity ${FADE_MS}ms ease-out;`;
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
