// ── Map hand-off: the day map grows into the journey map, and back ──────────
// (Brennan, 20 Dec 2026: "go from the day view to the map view more
// seamlessly"; mocked on his Test trip until "feels right, build it".)
//
// Tapping the map disc on the day view lifts the day's LIVE map out of the
// page into a fixed layer on <body>, so it survives the route change. The
// layer grows from the card to the whole screen while the map zooms out; the
// journey map loads underneath, says where it is framed, the lifted map eases
// to exactly that view and fades, and the real journey map is there. Back runs
// it the other way: the journey map is lifted, the day page loads under it,
// the day map says where its card is and how it is framed, and the layer
// shrinks onto it. One map the whole way, so nothing swaps or jumps.
//
// Phone only (the disc is md:hidden); the plain link still works without it.

export interface Box { x: number; y: number; w: number; h: number; r: number }
export type HandoffDir = "toJourney" | "toDay";
export interface Camera { center: [number, number] | { lng: number; lat: number }; zoom: number }

/** The bits of a mapbox map this needs, so tests can pass a stand-in. */
export interface HandoffMap {
  resize: () => void;
  remove: () => void;
  easeTo: (o: Record<string, unknown>) => void;
  once: (ev: string, fn: () => void) => void;
  getZoom: () => number;
}

/** Ease-out, the same curve the mock used (fast start, soft landing). */
export function easeOut(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return 1 - (1 - c) ** 3;
}

/** The box part-way from a to b. */
export function boxAt(a: Box, b: Box, t: number): Box {
  const e = easeOut(t);
  const l = (p: number, q: number) => p + (q - p) * e;
  return { x: l(a.x, b.x), y: l(a.y, b.y), w: l(a.w, b.w), h: l(a.h, b.h), r: l(a.r, b.r) };
}

/** An element's box on screen, with the corner radius it is drawn with. */
export function boxOf(el: Element, r: number): Box {
  const b = el.getBoundingClientRect();
  return { x: b.left, y: b.top, w: b.width, h: b.height, r };
}

export function screenBox(): Box {
  return { x: 0, y: 0, w: window.innerWidth, h: window.innerHeight, r: 0 };
}

/** Timings, measured on the mock Brennan approved. */
export const GROW_MS = 340;
export const SHRINK_MS = 380;
export const FADE_MS = 160;
/** If the other screen never answers (a slow load, a different page), let go. */
export const GIVE_UP_MS = 4000;

export interface Handoff {
  dir: HandoffDir;
  map: HandoffMap;
  layer: HTMLDivElement;
  done: boolean;
  /** Resolves when the current box animation ends. */
  moving: Promise<void>;
  timer: ReturnType<typeof setTimeout>;
}

let current: Handoff | null = null;

export function pendingHandoff(dir: HandoffDir): Handoff | null {
  return current && !current.done && current.dir === dir ? current : null;
}

/** True while a hand-off holds this map: its page must not remove it on unmount. */
export function handedOff(map: unknown): boolean {
  return !!current && !current.done && current.map === map;
}

function place(layer: HTMLDivElement, b: Box) {
  Object.assign(layer.style, { left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, height: `${b.h}px`, borderRadius: `${b.r}px` });
}

/** Move the layer from one box to another, resizing the map every frame. */
export function moveBox(h: Handoff, from: Box, to: Box, ms: number): Promise<void> {
  h.moving = new Promise<void>((resolve) => {
    const start = performance.now();
    const step = (now: number) => {
      if (h.done) return resolve();
      const t = Math.min(1, (now - start) / ms);
      place(h.layer, boxAt(from, to, t));
      h.map.resize();
      if (t < 1) requestAnimationFrame(step); else resolve();
    };
    requestAnimationFrame(step);
  });
  return h.moving;
}

/** Lift a live map out of its page into a fixed layer at `from`. */
export function beginHandoff(dir: HandoffDir, map: HandoffMap, container: HTMLElement, from: Box): Handoff {
  if (current && !current.done) finishHandoff(current, 0);
  const layer = document.createElement("div");
  layer.setAttribute("data-map-handoff", dir);
  Object.assign(layer.style, { position: "fixed", zIndex: "80", overflow: "hidden", background: "#efe9df", pointerEvents: "none", boxShadow: "0 12px 40px rgba(0,0,0,.22)", transition: `opacity ${FADE_MS}ms ease` });
  place(layer, from);
  document.body.appendChild(layer);
  Object.assign(container.style, { position: "absolute", inset: "0" });
  layer.appendChild(container);
  const h: Handoff = { dir, map, layer, done: false, moving: Promise.resolve(), timer: setTimeout(() => finishHandoff(h), GIVE_UP_MS) };
  current = h;
  map.resize();
  return h;
}

/** Fade the layer away and free the lifted map. */
export function finishHandoff(h: Handoff, fade = FADE_MS): void {
  if (h.done) return;
  h.done = true;
  clearTimeout(h.timer);
  if (current === h) current = null;
  const end = () => { try { h.map.remove(); } catch { /* already gone */ } h.layer.remove(); };
  if (fade <= 0) return end();
  h.layer.style.opacity = "0";
  setTimeout(end, fade);
}

/** Ease the lifted map to a camera, resolving when it lands. */
function easeTo(map: HandoffMap, cam: Camera, ms: number): Promise<void> {
  return new Promise((resolve) => {
    map.once("moveend", () => resolve());
    map.easeTo({ center: cam.center, zoom: cam.zoom, duration: ms, easing: easeOut, essential: true });
  });
}

/** Day → journey, step 1 (the tap): lift the day map and start growing and pulling back. */
export function startToJourney(map: HandoffMap, container: HTMLElement, card: Box): Handoff {
  const h = beginHandoff("toJourney", map, container, card);
  void moveBox(h, card, screenBox(), GROW_MS);
  map.easeTo({ zoom: map.getZoom() - 2.5, duration: 700, easing: easeOut, essential: true });
  return h;
}

/** Day → journey, step 2: the journey map is framed (`cam`) and drawn. Land on it and let go. */
export async function landOnJourney(h: Handoff, cam: Camera): Promise<void> {
  if (h.done) return;
  await h.moving;
  await easeTo(h.map, cam, 380);
  finishHandoff(h);
}

/** Journey → day, step 1 (the tap on Back): lift the journey map, full screen. */
export function startToDay(map: HandoffMap, container: HTMLElement): Handoff {
  const h = beginHandoff("toDay", map, container, screenBox());
  h.layer.style.boxShadow = "none";
  return h;
}

/** Journey → day, step 2: the day map's card is at `card`, framed at `cam`. Shrink onto it and let go. */
export async function landOnDay(h: Handoff, card: Box, cam: Camera): Promise<void> {
  if (h.done) return;
  h.layer.style.boxShadow = "0 12px 40px rgba(0,0,0,.22)";
  await Promise.all([moveBox(h, screenBox(), card, SHRINK_MS), easeTo(h.map, cam, SHRINK_MS)]);
  finishHandoff(h, 120);
}

/** Motion off for people who ask for less of it: the plain link, no hand-off. */
export function wantsMotion(): boolean {
  try { return !window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return true; }
}
