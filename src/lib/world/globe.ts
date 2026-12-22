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
/** The whole world once across the screen, showing Iceland to Buenos Aires however short the screen is. */
export function wallMap(w: number, h: number): { center: [number, number]; zoom: number } {
  // Mercator's own up-and-down: the world is 2π wide in it.
  const half = (h / w) * Math.PI;
  const y = Math.min(0.61, half - 0.72);
  const lat = (2 * Math.atan(Math.exp(y)) - Math.PI / 2) * (180 / Math.PI);
  return { center: [8, lat], zoom: Math.log2(w / 512) };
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
