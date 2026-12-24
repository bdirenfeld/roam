/** One search's request to Google, and the key its answer is shared under (23 Dec 2026). Pure. */
export interface Box { s: number; w: number; n: number; e: number }
export interface SearchBody { q: string; lat: number; lng: number; radius: number; box: Box | null }

const num = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;

export function readBody(raw: unknown): SearchBody | null {
  const b = raw as Partial<Record<keyof SearchBody, unknown>> | null;
  const q = typeof b?.q === "string" ? b.q.trim().replace(/\s+/g, " ").slice(0, 120) : "";
  if (q.length < 2 || !num(b?.lat, -90, 90) || !num(b?.lng, -180, 180)) return null;
  const x = b.box as Partial<Box> | null | undefined;
  const box = x && num(x.s, -90, 90) && num(x.n, -90, 90) && num(x.w, -180, 180) && num(x.e, -180, 180) && x.n > x.s && x.e > x.w ? { s: x.s, w: x.w, n: x.n, e: x.e } : null;
  return { q, lat: b.lat, lng: b.lng, radius: num(b.radius, 200, 50000) ? b.radius : 15000, box };
}

/** Text Search's body: inside the box when the map was moved, else leaning towards the spot. */
export function googleBody(b: SearchBody): Record<string, unknown> {
  const where = b.box
    ? { locationRestriction: { rectangle: { low: { latitude: b.box.s, longitude: b.box.w }, high: { latitude: b.box.n, longitude: b.box.e } } } }
    : { locationBias: { circle: { center: { latitude: b.lat, longitude: b.lng }, radius: b.radius } } };
  return { textQuery: b.q, pageSize: 20, languageCode: "en", ...where };
}

/** About a kilometre apart is the same search, so two people at one villa share an answer. */
export function searchKeyParts(b: SearchBody): (string | number)[] {
  const r = (n: number) => n.toFixed(2);
  return b.box ? ["map2", b.q, r(b.box.s), r(b.box.w), r(b.box.n), r(b.box.e)] : ["map2", b.q, r(b.lat), r(b.lng), b.radius];
}
