// The world map's globe itself (22 Dec 2026): made here so that Journeys can draw it unseen
// (lib/world/warmGlobe) and the world map screen can make the very same one when it has to.
import type { PinKind } from "./pins";
import { detailMinZoom, fitZoom, isSideways, pinSize, wallBounds, wallMap } from "./globe";

export const INK = "#1A1A2E";
// Navy, green, periwinkle: told apart at a glance (9 Dec: the grey Been was too close to the others).
export const COLOR: Record<PinKind, string> = { booked: INK, been: "#1D9E75", wish: "#7C83D6" };
export const KINDS: PinKind[] = ["booked", "been", "wish"];
export const GROUND = "#F7F6F3";
/** The map's own sea: behind the wall map, so nothing pale shows past its edges or before its land. */
export const SEA = "#66CCFF";
/** Where the globe faces when he has set no home. */
export const NO_HOME_LNG = -35;

export const ICON: Record<PinKind, string> = {
  booked: `<path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 00-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z" fill="white"/>`,
  been: `<path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="white" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`,
  wish: `<path d="M12 20.5s-7.5-4.6-7.5-10A4.3 4.3 0 0112 8a4.3 4.3 0 017.5 2.5c0 5.4-7.5 10-7.5 10z" fill="white"/>`,
};
/** Been, with no journey to open: the same pin in a paler green (Brennan, 22 Dec 2026: hollow or filled told him nothing). */
export const BEEN_SOFT = "#7DC3A8";
/** A pin: filled in the kind's colour with a white icon. */
function pinImage(kind: PinKind, colour = COLOR[kind]): Promise<HTMLImageElement> {
  const icon = ICON[kind];
  const body = `<path d="M13 31s10.5-9.8 10.5-18A10.5 10.5 0 002.5 13c0 8.2 10.5 18 10.5 18z" fill="${colour}" stroke="white" stroke-width="1.6"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="52" height="64" viewBox="0 0 26 32">${body}
    <g transform="translate(6.4 6.2) scale(0.55)">${icon}</g></svg>`;
  return new Promise((res) => { const i = new Image(52, 64); i.onload = () => res(i); i.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg); });
}

/** Turned, the map shows by now even if some land is still on its way. */
const TURN_MAX_MS = 1500;

type Mapbox = typeof import("mapbox-gl").default;

export interface Globe {
  map: import("mapbox-gl").Map;
  mb: Mapbox;
  /** The globe's own box, moved from screen to screen. */
  el: HTMLElement;
  homeLng: number;
  /** Its colours and its (empty) pins are on. */
  ready: boolean;
  whenReady: Promise<void>;
  /** Facing home, the whole globe in view (or the whole wall map, on a phone held sideways). */
  face: (homeLng: number) => void;
  /** Move to a place, and say when it is there. */
  fly: (to: import("mapbox-gl").EasingOptions, there: () => void) => void;
  /** One step out; the last step shows the whole world again. */
  zoomOut: () => void;
  remove: () => void;
}

/** Less than this past the whole world is a nudge, not a place he went to. */
const NUDGE = 0.6;
/** The globe, in `el`, facing home, with no pins on it yet. On a phone held sideways it is a flat wall map. */
export function makeGlobe(mb: Mapbox, el: HTMLElement, homeLng: number, token: string, phone: boolean): Globe {
  mb.accessToken = token;
  let gone = false;
  // Where the whole world is in view, for the box as it is now.
  const viewOf = (lng: number) => {
    const w = el.clientWidth, h = el.clientHeight;
    return phone && isSideways(w, h)
      ? { flat: true, ...wallMap(w, h) }
      : { flat: false, center: [lng, 30] as [number, number], zoom: fitZoom(w, h) };
  };
  const first = viewOf(homeLng);
  let { flat, zoom: fit } = first;
  const map = new mb.Map({
    container: el, style: "mapbox://styles/mapbox/streets-v12", projection: flat ? "equirectangular" : "globe",
    center: first.center, zoom: fit, minZoom: flat ? fit : -2, attributionControl: false, fadeDuration: 0,
    // Moved to another screen, it keeps its picture.
    preserveDrawingBuffer: true,
  });
  // The wall map stays put with the whole world in view, and zoomed in it stops at its own edges
  // (Brennan, 22 Dec 2026: it slid off the screen). It never tilts or turns. A globe does all of it.
  const isWhole = () => map.getZoom() - fit < 0.05;
  // A move of our own is let past the edges, which are for the finger: they are set for the zoom of
  // the frame before, so on a slow phone they stopped it short of its place (22 Dec 2026).
  let flying = false;
  // Two fingers down: no edges until they lift (23 Dec 2026, Brennan: pinching out "stops before you can
  // see the entire map"). Mapbox also reads the edges as the furthest out you may zoom, and ours are
  // where the MIDDLE of the map may go, so near the whole world they are tiny and it stopped short.
  let pinching = false;
  const hold = () => {
    if (!flat || flying || pinching) return;
    if (isWhole()) map.dragPan.disable(); else map.dragPan.enable();
    map.setMaxBounds(wallBounds(el.clientWidth, el.clientHeight, map.getZoom()));
  };
  const setHolds = () => {
    if (flat) {
      map.dragRotate.disable(); map.touchZoomRotate.disableRotation(); map.touchPitch.disable();
      hold();
    } else {
      map.setMaxBounds(null as never);
      map.dragPan.enable(); map.dragRotate.enable(); map.touchZoomRotate.enableRotation(); map.touchPitch.enable();
    }
  };
  if (flat) setHolds();
  map.on("zoom", hold);
  const fingers = (e: { originalEvent: TouchEvent }) => e.originalEvent.touches.length;
  map.on("touchstart", (e) => {
    if (!flat || fingers(e) < 2) return;
    pinching = true;
    map.setMaxBounds(null as never);
  });
  // Lifted, and any glide done: back inside the edges, eased there rather than snapped.
  const settle = () => {
    if (!pinching || !flat || flying || map.isMoving()) return;
    pinching = false;
    const [[w, south], [e, north]] = wallBounds(el.clientWidth, el.clientHeight, map.getZoom());
    const now = map.getCenter();
    const to: [number, number] = isWhole() ? viewOf(globe.homeLng).center : [Math.min(e, Math.max(w, now.lng)), Math.min(north, Math.max(south, now.lat))];
    if (Math.abs(now.lng - to[0]) < 0.01 && Math.abs(now.lat - to[1]) < 0.01) { hold(); return; }
    flying = true;
    map.once("moveend", () => { flying = false; hold(); });
    map.easeTo({ center: to, ...(isWhole() ? { zoom: fit } : {}), duration: 200 });
  };
  let down = false;
  map.on("touchstart", () => { down = true; });
  for (const up of ["touchend", "touchcancel"] as const) map.on(up, (e) => { down = fingers(e) > 0; if (!down) setTimeout(settle, 0); });
  map.on("moveend", () => { if (!down) settle(); });
  // Pinched back out: the whole world, where it belongs.
  map.on("zoomend", () => {
    if (!flat || pinching || flying || !isWhole()) return;
    const { center } = viewOf(globe.homeLng), now = map.getCenter();
    if (Math.abs(now.lng - center[0]) > 0.5 || Math.abs(now.lat - center[1]) > 0.5) map.easeTo({ center, zoom: fit, duration: 200 });
  });
  // A twist still under his fingers when the phone turned: the wall map is always straight.
  map.on("moveend", () => { if (flat && !flying && (map.getBearing() || map.getPitch())) map.jumpTo({ bearing: 0, pitch: 0 }); });
  // Turned sideways the globe opens out flat, and turned back it is a globe again: the whole world
  // each time, unless he has zoomed in on somewhere, which keeps his place. Always straight: a globe
  // nudged by a finger counted as zoomed in, and its twist was kept on a map that cannot be turned
  // back (Brennan, 23 Dec 2026: "the map gets all wonky").
  const reshape = () => {
    if (!el.clientHeight) return;
    const next = viewOf(globe.homeLng);
    const turned = next.flat !== flat;
    const whole = map.getZoom() - fit < (turned ? NUDGE : 0.05);
    const resized = Math.abs(next.zoom - fit) > 0.01;
    fit = next.zoom;
    if (!turned && !resized) return;
    flat = next.flat;
    pinching = false;
    map.setMinZoom(null);
    map.setMaxBounds(null as never);
    if (turned) {
      // The land is drawn again for the new shape, a moment after the pins: show them together.
      el.style.transition = "none";
      el.style.opacity = "0";
      const show = () => { el.style.transition = "opacity 200ms ease-out"; el.style.opacity = "1"; };
      map.once("idle", show);
      setTimeout(show, TURN_MAX_MS);
      map.setProjection(flat ? "equirectangular" : "globe");
    }
    if (turned) { map.stop(); map.jumpTo({ ...(whole ? { center: next.center, zoom: fit } : {}), bearing: 0, pitch: 0 }); }
    else if (whole) map.jumpTo(flat ? { center: next.center, zoom: fit } : { zoom: fit });
    // Smaller than this, the wall map would repeat the world.
    if (flat) map.setMinZoom(fit);
    setHolds();
  };
  map.on("resize", reshape);
  const globe: Globe = {
    map, mb, el, homeLng, ready: false,
    whenReady: new Promise<void>((res) => {
      map.on("style.load", async () => {
        // A plain ground around the globe instead of space and stars; the fog starts far past the
        // globe (its range tops out at 20), so pins and land keep their colour at world zoom.
        map.setFog({ color: GROUND, "high-color": GROUND, "space-color": GROUND, "horizon-blend": 0.02, "star-intensity": 0, range: [15, 20] } as never);
        // Countries and coastlines on the globe; names and roads come in as he zooms (lib/world/globe).
        for (const l of map.getStyle()?.layers ?? []) {
          const from = detailMinZoom(l as { id: string; type: string; minzoom?: number });
          if (from != null) map.setLayerZoomRange(l.id, from, (l as { maxzoom?: number }).maxzoom ?? 24);
        }
        const images = await Promise.all([...KINDS.map((k) => pinImage(k)), pinImage("been", BEEN_SOFT)]);
        if (gone) return;
        [...KINDS.map((k) => `pin-${k}`), "pin-been-soft"].forEach((name, i) => { if (!map.hasImage(name)) map.addImage(name, images[i], { pixelRatio: 2 }); });
        map.addSource("pins", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        map.addLayer({
          id: "pins", type: "symbol", source: "pins",
          layout: {
            "icon-image": ["get", "icon"], "icon-size": pinSize(null) as never, "icon-anchor": "bottom", "icon-allow-overlap": true, "icon-ignore-placement": true,
            "symbol-sort-key": ["match", ["get", "icon"], "pin-booked", 3, "pin-been", 2, "pin-been-soft", 1, 0], "symbol-z-order": "source",
            "text-field": ["get", "label"], "text-size": 12.5, "text-variable-anchor": ["top", "left", "right"], "text-radial-offset": 0.5,
            "text-font": ["DIN Pro Medium", "Arial Unicode MS Regular"], "text-optional": true,
          },
          paint: { "text-color": INK, "text-halo-color": "#fff", "text-halo-width": 1.6 },
        });
        globe.ready = true;
        res();
      });
    }),
    face: (lng) => { globe.homeLng = lng; map.stop(); map.jumpTo({ center: viewOf(lng).center, zoom: fit, bearing: 0, pitch: 0 }); },
    fly: (to, there) => {
      map.stop();
      flying = true;
      map.setMaxBounds(null as never);
      map.once("moveend", () => { flying = false; hold(); there(); });
      map.easeTo(to);
    },
    zoomOut: () => {
      if (flat && map.getZoom() - 1 <= fit) map.easeTo({ center: viewOf(globe.homeLng).center, zoom: fit, duration: 300 });
      else map.zoomOut({ duration: 300 });
    },
    remove: () => { gone = true; map.remove(); el.remove(); },
  };
  return globe;
}
