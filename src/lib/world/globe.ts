// The world map's globe size (9 Dec 2026). It fills the SHORT side of the screen: a phone held
// sideways is 375 tall, so basing the zoom on the width (812) showed a slice of a giant globe.
// Mapbox's globe is 512·2^zoom / 2π pixels across the radius; 0.467 of the short side is what the
// phone upright already had (zoom 1.1 at 375), and a computer stops at the zoom it had (1.9).
export function fitZoom(w: number, h: number): number {
  // A box not laid out yet (0 tall) would be log2(0): no zoom at all, the globe a dot (9 Dec 2026).
  if (!(Math.min(w, h) > 0)) return 1.9;
  return Math.min(1.9, Math.log2((0.467 * Math.min(w, h) * 2 * Math.PI) / 512));
}

// ── The phone held sideways: a flat wall map (22 Dec 2026) ─────────────────
/** Held sideways. The margin keeps an upright phone upright when its keyboard takes half the screen. */
export function isSideways(w: number, h: number): boolean {
  return h > 0 && w > h * 1.2;
}
/** The map's own top and bottom edges. */
const EDGE_LAT = 85;
/** Halfway between the top of Greenland and the foot of South America. */
const LAND_MID_LAT = 14;
/**
 * The whole world on the screen, every coast of it (22 Dec 2026: "some parts look cut off").
 * Drawn equirectangular, where a degree is the same size everywhere: the usual web map stretches
 * the north so far that filling the width loses the top and the bottom.
 */
export function wallMap(w: number, h: number): { center: [number, number]; zoom: number } {
  // As wide as the screen, or wider on a squat one, so no edge of the map shows.
  const world = Math.max(w, (h * 360) / (2 * EDGE_LAT));
  const half = ((h / world) * 360) / 2;
  return { center: [0, Math.max(0, Math.min(LAND_MID_LAT, EDGE_LAT - half))], zoom: Math.log2(world / 512) };
}
/**
 * Where the middle of the wall map may go at a zoom, so the screen never runs past the map's edge
 * ([west, south], [east, north]). With the whole world in view that is next to nowhere.
 */
export function wallBounds(w: number, h: number, zoom: number): [[number, number], [number, number]] {
  const degree = (512 * Math.pow(2, zoom)) / 360;
  const lng = Math.max(0, 180 - w / degree / 2);
  const lat = Math.max(0, EDGE_LAT - h / degree / 2);
  return [[-lng, -lat], [lng, lat]];
}
/**
 * A pin's size: a quarter smaller with the whole world in view, where they pile up, and full size
 * from country level (Brennan, 22 Dec 2026). The tapped one stands half as big again.
 */
export function pinSize(selected: string | null): unknown[] {
  const at = (n: number) => (selected ? ["case", ["==", ["get", "key"], selected], n * 1.5, n] : n);
  return ["interpolate", ["linear"], ["zoom"], 1.2, at(0.75), 3.2, at(1)];
}
/** The globe's radius on screen at a zoom, in pixels. */
export function globeRadius(zoom: number): number {
  return (512 * Math.pow(2, zoom)) / (2 * Math.PI);
}

// ── What the map shows as you zoom in ──────────────────────────────────────
// The globe stays clean, countries and coastlines under the pins; zoom in and
// it becomes a map you can read: place names from country level, roads and
// rail from region level (Brennan, 20 Dec 2026: zoomed in "you don't see any
// streets or names of places"). Returns the zoom a style layer may first show
// at, or null to leave it as the style has it. Never earlier than the style's own.
export const NAMES_FROM_ZOOM = 4;
export const ROADS_FROM_ZOOM = 6;
export function detailMinZoom(layer: { id: string; type: string; minzoom?: number }): number | null {
  const own = layer.minzoom ?? 0;
  if (/road|bridge|tunnel|rail|aeroway/.test(layer.id)) return Math.max(own, ROADS_FROM_ZOOM);
  if (layer.type === "symbol") return Math.max(own, NAMES_FROM_ZOOM);
  return null;
}
