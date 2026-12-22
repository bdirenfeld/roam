/**
 * The journey map, drawn unseen while a day is open, then handed over (21 Dec 2026).
 *
 * A map made on the tap takes a second or more to draw on a phone, and all that
 * time is a blur or bare grey ("it goes grey for a second then shows the map").
 * So a moment after a day settles, the map is made off the screen, on the journey's
 * frame, and the journey map screen takes that very map: already drawn, nothing to
 * wait for. It is the map the screen would have made, so it costs a map load only
 * when the map is never opened.
 */

export const WARM_AFTER_MS = 400;
/** A day has closed: the map waits this long for the journey map screen to take it. */
export const WARM_HANDOVER_MS = 5000;

export interface WarmMap {
  tripId: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  map: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  mb: any;
  /** The map's own box, moved onto the journey map screen. */
  el: HTMLElement;
  /** Its "load" event has been. */
  loaded: boolean;
  /** Every tile of the frame is on it. */
  drawn: boolean;
}

let warm: WarmMap | null = null;
let making: string | null = null;
let dropTimer: ReturnType<typeof setTimeout> | null = null;

function stopDrop(): void { if (dropTimer) clearTimeout(dropTimer); dropTimer = null; }

function drop(): void {
  stopDrop();
  making = null;
  if (!warm) return;
  warm.map.remove();
  warm.el.remove();
  warm = null;
}

interface Opts {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  load: () => Promise<any>;
  token: string | undefined;
}

/** Start it; the returned call stops one that has not begun. */
export function warmJourney(tripId: string, coords: [number, number][], { load, token }: Opts): () => void {
  if (!token || coords.length < 2 || typeof document === "undefined") return () => {};
  // The phone's button only: a wide screen's map has other panels, so another frame.
  if (window.innerWidth >= 768) return () => {};
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (conn?.saveData) return () => {};
  stopDrop();
  if (warm?.tripId === tripId || making === tripId) return () => {};
  const timer = setTimeout(() => {
    drop();
    making = tripId;
    load().then((mod) => {
      if (making !== tripId) return; // the day closed meanwhile
      making = null;
      const mb = mod.default ?? mod;
      mb.accessToken = token;
      const el = document.createElement("div");
      el.setAttribute("data-map-warm", "1");
      el.setAttribute("aria-hidden", "true");
      el.style.cssText = `position:fixed;left:-200vw;top:0;width:${window.innerWidth}px;height:${window.innerHeight}px;pointer-events:none;`;
      document.body.appendChild(el);
      // As FullMapClient makes its own.
      const map = new mb.Map({
        container: el, style: "mapbox://styles/mapbox/streets-v12", projection: "mercator",
        center: coords[0], zoom: 10, attributionControl: false, logoPosition: "bottom-right", preserveDrawingBuffer: true,
      });
      const mine: WarmMap = { tripId, map, mb, el, loaded: false, drawn: false };
      warm = mine;
      const bounds = coords.reduce(
        (b: { extend: (c: [number, number]) => unknown }, c) => { b.extend(c); return b; },
        new mb.LngLatBounds(coords[0], coords[0]),
      );
      map.fitBounds(bounds, { padding: 80, maxZoom: 15, animate: false });
      map.on("style.load", () => { try { map.setFog(null); } catch { /* older styles have none */ } });
      map.once("load", () => { mine.loaded = true; });
      map.once("idle", () => { mine.drawn = true; el.setAttribute("data-map-warm", "drawn"); });
    }, () => { making = null; /* no map library: nothing to warm */ });
  }, WARM_AFTER_MS);
  return () => clearTimeout(timer);
}

/** The day has closed. Unless the journey map takes it now, the map goes. */
export function leaveWarm(): void {
  making = null;
  stopDrop();
  if (warm) dropTimer = setTimeout(drop, WARM_HANDOVER_MS);
}

/** The journey map screen takes the map, in its own box from here on. */
export function takeWarm(tripId: string, box: HTMLElement): WarmMap | null {
  if (!warm || warm.tripId !== tripId) return null;
  const mine = warm;
  warm = null;
  stopDrop();
  mine.el.removeAttribute("data-map-warm");
  mine.el.removeAttribute("aria-hidden");
  mine.el.style.cssText = "position:absolute;inset:0;width:100%;height:100%;";
  box.appendChild(mine.el);
  mine.map.resize();
  return mine;
}

/** Taken, but the screen closed before using it. */
export function putBackWarm(mine: WarmMap): void {
  drop();
  mine.el.remove();
  warm = mine;
  dropTimer = setTimeout(drop, WARM_HANDOVER_MS);
}
