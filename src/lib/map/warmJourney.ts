/**
 * The journey map's tiles, loaded while a day is open (21 Dec 2026).
 *
 * Day to journey map, the soft cover lifted on a half-drawn map: pins over
 * blank ground while the tiles came in (Brennan: "still needs work"). Now, a
 * moment after a day has settled, an unseen map the size of the screen opens on
 * the journey's frame and loads its tiles, then goes. The journey map then finds
 * them already on the phone and draws at once. Once per trip per visit.
 */

export const WARM_AFTER_MS = 1200;
/** The unseen map goes by this at the latest, loaded or not. */
export const WARM_MAX_MS = 20_000;

const warmed = new Set<string>();

/** For tests. */
export function forgetWarmed(): void { warmed.clear(); }

interface Opts {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  load: () => Promise<any>;
  token: string | undefined;
}

/** Start it; the returned call stops a warm that has not begun. */
export function warmJourney(tripId: string, coords: [number, number][], { load, token }: Opts): () => void {
  if (!token || coords.length < 2 || warmed.has(tripId) || typeof document === "undefined") return () => {};
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (conn?.saveData) return () => {};
  let stopped = false;
  const timer = setTimeout(() => {
    if (stopped || warmed.has(tripId)) return;
    warmed.add(tripId);
    load().then((mod) => {
      const mb = mod.default ?? mod;
      mb.accessToken = token;
      // The journey map's own box on a phone: the whole screen (FullMapClient).
      const el = document.createElement("div");
      el.setAttribute("data-map-warm", "1");
      el.setAttribute("aria-hidden", "true");
      el.style.cssText = `position:fixed;left:-200vw;top:0;width:${window.innerWidth}px;height:${window.innerHeight}px;pointer-events:none;`;
      document.body.appendChild(el);
      const map = new mb.Map({
        container: el, style: "mapbox://styles/mapbox/streets-v12", projection: "mercator",
        center: coords[0], zoom: 10, attributionControl: false, interactive: false,
      });
      const bounds = coords.reduce(
        (b: { extend: (c: [number, number]) => unknown }, c) => (b.extend(c), b),
        new mb.LngLatBounds(coords[0], coords[0]),
      );
      // As the journey map frames it, so the same tiles are asked for.
      map.fitBounds(bounds, { padding: 80, maxZoom: 15, animate: false });
      let gone = false;
      const go = () => { if (gone) return; gone = true; clearTimeout(cap); map.remove(); el.remove(); };
      const cap = setTimeout(go, WARM_MAX_MS);
      map.once("idle", go);
    }, () => { /* no map library: nothing to warm */ });
  }, WARM_AFTER_MS);
  return () => { stopped = true; clearTimeout(timer); };
}
