// The world map's globe itself (22 Dec 2026): made here so that Journeys can draw it unseen
// (lib/world/warmGlobe) and the world map screen can make the very same one when it has to.
import type { PinKind } from "./pins";
import { detailMinZoom, fitZoom } from "./globe";

export const INK = "#1A1A2E";
// Navy, green, periwinkle: told apart at a glance (9 Dec: the grey Been was too close to the others).
export const COLOR: Record<PinKind, string> = { booked: INK, been: "#1D9E75", wish: "#7C83D6" };
export const KINDS: PinKind[] = ["booked", "been", "wish"];
export const GROUND = "#F7F6F3";
/** Where the globe faces when he has set no home. */
export const NO_HOME_LNG = -35;

export const ICON: Record<PinKind, string> = {
  booked: `<path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 00-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z" fill="white"/>`,
  been: `<path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="white" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`,
  wish: `<path d="M12 20.5s-7.5-4.6-7.5-10A4.3 4.3 0 0112 8a4.3 4.3 0 017.5 2.5c0 5.4-7.5 10-7.5 10z" fill="white"/>`,
};
/** A pin: filled in the kind's colour with a white icon, or hollow (white, coloured edge and icon) for a place with no journey. */
function pinImage(kind: PinKind, hollow = false): Promise<HTMLImageElement> {
  const icon = hollow ? ICON[kind].replace(/white/g, COLOR[kind]) : ICON[kind];
  const body = hollow
    ? `<path d="M13 31s10.5-9.8 10.5-18A10.5 10.5 0 002.5 13c0 8.2 10.5 18 10.5 18z" fill="white" stroke="${COLOR[kind]}" stroke-width="2.2"/>`
    : `<path d="M13 31s10.5-9.8 10.5-18A10.5 10.5 0 002.5 13c0 8.2 10.5 18 10.5 18z" fill="${COLOR[kind]}" stroke="white" stroke-width="1.6"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="52" height="64" viewBox="0 0 26 32">${body}
    <g transform="translate(6.4 6.2) scale(0.55)">${icon}</g></svg>`;
  return new Promise((res) => { const i = new Image(52, 64); i.onload = () => res(i); i.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg); });
}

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
  /** Facing home, the whole globe in view. */
  face: (homeLng: number) => void;
  remove: () => void;
}

/** The globe, in `el`, facing home, with no pins on it yet. */
export function makeGlobe(mb: Mapbox, el: HTMLElement, homeLng: number, token: string): Globe {
  mb.accessToken = token;
  let gone = false;
  let fit = fitZoom(el.clientWidth, el.clientHeight);
  const map = new mb.Map({
    container: el, style: "mapbox://styles/mapbox/streets-v12", projection: "globe",
    center: [homeLng, 30], zoom: fit, attributionControl: false, fadeDuration: 0,
    // Moved to another screen, it keeps its picture.
    preserveDrawingBuffer: true,
  });
  // Turned sideways (or back): refit the globe, unless he has zoomed in himself.
  map.on("resize", () => {
    if (!el.clientHeight) return;
    const next = fitZoom(el.clientWidth, el.clientHeight);
    if (Math.abs(map.getZoom() - fit) < 0.05 && Math.abs(next - fit) > 0.01) map.setZoom(next);
    fit = next;
  });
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
        const images = await Promise.all([...KINDS.map((k) => pinImage(k)), pinImage("been", true)]);
        if (gone) return;
        [...KINDS.map((k) => `pin-${k}`), "pin-been-hollow"].forEach((name, i) => { if (!map.hasImage(name)) map.addImage(name, images[i], { pixelRatio: 2 }); });
        map.addSource("pins", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        map.addLayer({
          id: "pins", type: "symbol", source: "pins",
          layout: {
            "icon-image": ["get", "icon"], "icon-anchor": "bottom", "icon-allow-overlap": true, "icon-ignore-placement": true,
            "symbol-sort-key": ["match", ["get", "kind"], "booked", 2, "been", 1, 0], "symbol-z-order": "source",
            "text-field": ["get", "label"], "text-size": 12.5, "text-variable-anchor": ["top", "left", "right"], "text-radial-offset": 0.5,
            "text-font": ["DIN Pro Medium", "Arial Unicode MS Regular"], "text-optional": true,
          },
          paint: { "text-color": INK, "text-halo-color": "#fff", "text-halo-width": 1.6 },
        });
        globe.ready = true;
        res();
      });
    }),
    face: (lng) => { globe.homeLng = lng; map.stop(); map.jumpTo({ center: [lng, 30], zoom: fit, bearing: 0, pitch: 0 }); },
    remove: () => { gone = true; map.remove(); el.remove(); },
  };
  return globe;
}
