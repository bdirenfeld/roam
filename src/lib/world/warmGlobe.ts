/**
 * The world map's globe, drawn unseen while Journeys is open, then handed over (22 Dec 2026).
 *
 * "Opening the wish list view with the globe takes too long": nothing began until the tap, which
 * then waited for the page, the map library, the style and the tiles, one after the other. Now the
 * globe is ready before the tap, and closing the world map gives it back for the next one.
 * The same idea as lib/map/warmJourney.
 */
import { makeGlobe, type Globe } from "./globeMap";
import { pinFeatures, type WorldPin } from "./pins";

export const WARM_AFTER_MS = 600;
/** Off Journeys, or the world map closed: the globe waits this long for the other screen to take it. */
export const HANDOVER_MS = 5000;

let warm: Globe | null = null;
let making = 0;
let busy = false;
let dropTimer: ReturnType<typeof setTimeout> | null = null;

function stopDrop(): void { if (dropTimer) clearTimeout(dropTimer); dropTimer = null; }
/** The phone is turned while the globe waits: it takes the new shape now, not on the tap. */
let turned: (() => void) | null = null;
function stopTurned(): void { if (turned) window.removeEventListener("resize", turned); turned = null; }
function waitFor(g: Globe, phone: boolean): void {
  stopTurned();
  warm = g;
  turned = () => { size(g.el, phone); g.map.resize(); };
  window.addEventListener("resize", turned);
}
function drop(): void { stopDrop(); stopTurned(); warm?.remove(); warm = null; }

/** Off the screen, at the size the world map will have. */
function size(el: HTMLElement, phone: boolean): void {
  // A computer's world map sits under the 64px top bar (WorldMap's md:top-16).
  const h = window.innerHeight - (!phone && window.innerWidth >= 768 ? 64 : 0);
  el.style.width = `${window.innerWidth}px`;
  el.style.height = `${h}px`;
}
function hide(el: HTMLElement, phone: boolean): void {
  el.setAttribute("data-globe-warm", "1");
  el.setAttribute("aria-hidden", "true");
  el.style.cssText = "position:fixed;left:-200vw;top:0;pointer-events:none;";
  size(el, phone);
  document.body.appendChild(el);
}

interface Opts {
  phone: boolean;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  load: () => Promise<any>;
  token: string | undefined;
  /** The places to put on it. The first pins take the map a moment, so they are drawn ahead too. */
  pins: () => Promise<WorldPin[]>;
}

/** Start it, once the page has settled; the returned call stops one that has not begun. */
export function warmGlobe(homeLng: number, { phone, load, token, pins }: Opts): () => void {
  if (!token || typeof document === "undefined") return () => {};
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (conn?.saveData) return () => {};
  stopDrop();
  if (warm || busy) return () => {};
  const timer = setTimeout(() => {
    const mine = ++making;
    busy = true;
    const places = pins().catch((): WorldPin[] => []);
    load().then((mod) => {
      if (mine !== making) return; // Journeys closed meanwhile
      busy = false;
      const el = document.createElement("div");
      hide(el, phone);
      const g = makeGlobe(mod.default ?? mod, el, homeLng, token, phone);
      waitFor(g, phone);
      // Once the world map has it, the pins are that screen's.
      const unseen = () => el.hasAttribute("data-globe-warm");
      void Promise.all([places, g.whenReady]).then(([p]) => {
        if (!unseen()) return;
        (g.map.getSource("pins") as import("mapbox-gl").GeoJSONSource | undefined)?.setData(pinFeatures(p));
        g.map.once("idle", () => { if (unseen()) el.setAttribute("data-globe-warm", "drawn"); });
      });
    }).catch(() => { if (mine === making) busy = false; /* no map library: nothing to warm */ });
  }, WARM_AFTER_MS);
  return () => clearTimeout(timer);
}

/** Journeys has closed. Unless the world map takes it now, the globe goes. */
export function leaveGlobe(): void {
  making++;
  busy = false;
  stopDrop();
  if (warm) dropTimer = setTimeout(drop, HANDOVER_MS);
}

/** The world map takes the globe, in its own box from here on. */
export function takeGlobe(box: HTMLElement, homeLng: number): Globe | null {
  if (!warm) return null;
  const g = warm;
  warm = null;
  stopDrop();
  stopTurned();
  g.el.removeAttribute("data-globe-warm");
  g.el.removeAttribute("aria-hidden");
  g.el.style.cssText = "position:absolute;inset:0;width:100%;height:100%;";
  box.appendChild(g.el);
  g.map.resize();
  if (g.homeLng !== homeLng) g.face(homeLng);
  return g;
}

/** The world map has closed: its globe, facing home again, waits for Journeys. */
export function putBackGlobe(g: Globe, phone: boolean): void {
  // One not finished is no use to anyone.
  if (!g.ready) { g.remove(); return; }
  drop();
  hide(g.el, phone);
  g.el.setAttribute("data-globe-warm", "drawn");
  g.map.resize();
  g.face(g.homeLng);
  waitFor(g, phone);
  dropTimer = setTimeout(drop, HANDOVER_MS);
}
