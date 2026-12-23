// ── How a picked day looks on the pins (23 Dec 2026) ──────────────────────
// Numbers and the star are laid on the pin the map already draws, and taken
// off again. The number is the day map's own (components/day/DayMap): an 18px
// disc, the numeral in ink. Pins that would sit on each other share one.

import { pileLabel, type DayRole } from "@/lib/map/dayPins";
import { stackGroups, STACK_FACTOR } from "@/lib/map/stackGroups";

/** Another day's stop. The week's map fades to the same. */
export const FADED = "0.22";
const PIN_PX = 32;

const NUMBER_CSS =
  "position:absolute;top:-7px;right:-8px;min-width:18px;height:18px;border-radius:9px;" +
  "background:white;border:1.5px solid rgba(26,26,46,0.35);" +
  "font-family:'DM Sans',Inter,system-ui,sans-serif;font-size:11px;font-weight:700;" +
  "color:#1A1A2E;display:flex;align-items:center;justify-content:center;" +
  "padding:0 4px;line-height:1;pointer-events:none;z-index:1;white-space:nowrap;";
const STAR_CSS =
  "position:absolute;right:-6px;bottom:-6px;width:18px;height:18px;border-radius:50%;background:#F5A623;color:#fff;" +
  "border:1.5px solid #fff;box-shadow:0 1px 2px rgba(0,0,0,0.3);display:flex;align-items:center;justify-content:center;pointer-events:none;z-index:1;";
const STAR_SVG = '<svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2l3 6.6 7.2.8-5.4 4.8 1.6 7.1L12 17.6l-6.4 3.7 1.6-7.1L1.8 9.4l7.2-.8z"/></svg>';

function mark(pin: HTMLElement, kind: "number" | "star", want: boolean): HTMLElement | null {
  const now = pin.querySelector<HTMLElement>(`[data-day-${kind}]`);
  if (!want) { now?.remove(); return null; }
  if (now) return now;
  const el = document.createElement("span");
  el.setAttribute(`data-day-${kind}`, "");
  el.style.cssText = kind === "number" ? NUMBER_CSS : STAR_CSS;
  if (kind === "star") el.innerHTML = STAR_SVG;
  pin.appendChild(el);
  return el;
}

/** Put a pin in its part for the picked day; role null takes everything off (every day showing). */
export function dressPin(pin: HTMLElement, look: { role: DayRole | null; number?: number; starred?: boolean }): void {
  const n = mark(pin, "number", look.number !== undefined);
  if (n) n.textContent = String(look.number);
  mark(pin, "star", !!look.starred);
  pin.style.visibility = "";
  // Over the saved and faded pins; Mapbox's own buttons are at 2.
  pin.style.zIndex = look.role === "stop" || look.role === "home" ? "1" : "";
}

export interface Numbered { id: string; number: number; starred: boolean; pin: HTMLElement; x: number; y: number }

/**
 * Pins on top of each other become the first of them, its number naming them
 * all; they come apart as the map zooms in. The starred bed never joins a pile.
 * Returns, for each pin on top of a pile, everyone in it.
 */
export function pileUp(items: Numbered[]): Map<string, string[]> {
  const piles = new Map<string, string[]>();
  for (const set of [items.filter((i) => !i.starred), items.filter((i) => i.starred)]) {
    for (const g of stackGroups(set, PIN_PX * STACK_FACTOR)) {
      const all = g.map((k) => set[k]).sort((a, b) => a.number - b.number);
      all.forEach((m, k) => { m.pin.style.visibility = k === 0 ? "" : "hidden"; });
      const n = all[0].pin.querySelector("[data-day-number]");
      if (n) n.textContent = pileLabel(all.map((m) => m.number));
      if (all.length > 1) piles.set(all[0].id, all.map((m) => m.id));
    }
  }
  return piles;
}
