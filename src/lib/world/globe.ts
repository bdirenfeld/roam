// The world map's globe size (9 Dec 2026). It fills the SHORT side of the screen: a phone held
// sideways is 375 tall, so basing the zoom on the width (812) showed a slice of a giant globe.
// Mapbox's globe is 512·2^zoom / 2π pixels across the radius; 0.467 of the short side is what the
// phone upright already had (zoom 1.1 at 375), and a computer stops at the zoom it had (1.9).
export function fitZoom(w: number, h: number): number {
  // A box not laid out yet (0 tall) would be log2(0): no zoom at all, the globe a dot (9 Dec 2026).
  if (!(Math.min(w, h) > 0)) return 1.9;
  return Math.min(1.9, Math.log2((0.467 * Math.min(w, h) * 2 * Math.PI) / 512));
}
/** The globe's radius on screen at a zoom, in pixels. */
export function globeRadius(zoom: number): number {
  return (512 * Math.pow(2, zoom)) / (2 * Math.PI);
}
