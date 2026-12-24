/** Two rings that spread from a place just saved, for two seconds (Brennan: "Is the pin going to pulse so that you know that it's on the map now"). */
export const RING_MS = 2500;
/* eslint-disable @typescript-eslint/no-explicit-any */
export function ringAt(mb: any, map: any, lng: number, lat: number, colour: string): void {
  if (!mb || !map) return;
  const el = document.createElement("div");
  el.dataset.pulse = "1";
  el.style.cssText = "width:60px;height:60px;position:relative;pointer-events:none;";
  for (const delay of [0, 500]) {
    const ring = document.createElement("div");
    ring.style.cssText = `position:absolute;inset:0;border-radius:50%;border:3px solid ${colour};opacity:0;`;
    ring.animate?.([{ transform: "scale(0.3)", opacity: 0.85 }, { transform: "scale(1.25)", opacity: 0 }], { duration: 1000, delay, iterations: 2, easing: "ease-out" });
    el.appendChild(ring);
  }
  const marker = new mb.Marker({ element: el, anchor: "center" }).setLngLat([lng, lat]).addTo(map);
  window.setTimeout(() => marker.remove(), RING_MS);
}
