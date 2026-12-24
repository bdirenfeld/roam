/** Rings that spread from a place: three waves for one just saved, one for one just tapped in the list. Bigger and
 *  slower since 23 Dec 2026 ("isn't long enough and you can barely see it"; it was 2 s of a thin 60 px ring). (Brennan: "Is the pin going to pulse so that you know that it's on the map now"). */
const WAVE_MS = 1500;
export const RING_MS = 3 * WAVE_MS + 750;
/* eslint-disable @typescript-eslint/no-explicit-any */
export function ringAt(mb: any, map: any, lng: number, lat: number, colour: string, waves = 3): void {
  if (!mb || !map) return;
  const el = document.createElement("div");
  el.dataset.pulse = "1";
  el.style.cssText = "width:110px;height:110px;position:relative;pointer-events:none;";
  for (const delay of [0, WAVE_MS / 2]) {
    const ring = document.createElement("div");
    ring.style.cssText = `position:absolute;inset:0;border-radius:50%;border:4px solid ${colour};background:${colour}33;opacity:0;`;
    ring.animate?.([{ transform: "scale(0.25)", opacity: 1 }, { transform: "scale(0.8)", opacity: 0.7, offset: 0.6 }, { transform: "scale(1)", opacity: 0 }], { duration: WAVE_MS, delay, iterations: waves, easing: "ease-out" });
    el.appendChild(ring);
  }
  const marker = new mb.Marker({ element: el, anchor: "center" }).setLngLat([lng, lat]).addTo(map);
  window.setTimeout(() => marker.remove(), RING_MS);
}
