"use client";

/**
 * Plays the pin drop for every screen (lib/fx/pinDrop, 20 Dec 2026): each new
 * card's pin flies from its map spot into the element marked data-card-id with
 * its id, turning into the card as it lands. Cards whose slot is not on screen
 * (another week, another day) are skipped. The real card is hidden while its
 * pin is in the air and shown in the frame the pin lands, so it never looks
 * doubled (the 18 Dec mock's fix).
 */
import { useEffect } from "react";
import {
  PIN_DROP_EVENT, FLIGHT_MS, WAIT_FOR_SLOT_MS, staggerMs, startPoint, dropKeyframes, projectOnMap, pinDropPlayer,
  type PinDropItem, type DropPace,
} from "@/lib/fx/pinDrop";

function onScreen(el: HTMLElement): DOMRect | null {
  const r = el.getBoundingClientRect();
  if (!r.width || !r.height) return null;
  if (r.bottom < 0 || r.top > window.innerHeight || r.right < 0 || r.left > window.innerWidth) return null;
  return r;
}

function slotFor(id: string): HTMLElement | null {
  // The outermost marked element is the card itself (a timeline row wraps its card).
  return document.querySelector<HTMLElement>(`[data-card-id="${CSS.escape(id)}"]`);
}

async function waitForSlots(ids: string[]): Promise<Map<string, HTMLElement>> {
  const until = performance.now() + WAIT_FOR_SLOT_MS;
  for (;;) {
    const found = new Map<string, HTMLElement>();
    for (const id of ids) { const el = slotFor(id); if (el && onScreen(el)) found.set(id, el); }
    if (found.size || performance.now() > until) return found;
    await new Promise((r) => setTimeout(r, 100));
  }
}

export default function PinDropFx() {
  useEffect(() => {
    pinDropPlayer(true);
    const on = async (e: Event) => {
      const { items, done, pace = {} } = (e as CustomEvent<{ items: PinDropItem[]; done: () => void; pace?: DropPace }>).detail;
      const slots = await waitForSlots(items.map((i) => i.id));
      // A moment for the screen to settle after it opened (the phone's day).
      await new Promise((r) => setTimeout(r, 150));
      const flying = items.filter((i) => slots.has(i.id));
      if (!flying.length) { done(); return; }
      const gap = staggerMs(flying.length, pace.spreadMs);
      const view = { width: window.innerWidth, height: window.innerHeight };
      let left = flying.length;
      flying.forEach((item, n) => {
        const el = slots.get(item.id)!;
        const r = onScreen(el);
        if (!r) { if (--left === 0) done(); return; }
        const css = getComputedStyle(el);
        const bg = css.backgroundColor && css.backgroundColor !== "rgba(0, 0, 0, 0)" ? css.backgroundColor : "rgba(255,255,255,0.9)";
        const from = startPoint(projectOnMap(item.lat, item.lng), { left: r.left, top: r.top, width: r.width, height: r.height }, view);
        const ghost = document.createElement("div");
        ghost.setAttribute("aria-hidden", "true");
        ghost.style.cssText = "position:fixed;z-index:75;pointer-events:none;left:0;top:0;width:14px;height:14px;opacity:0";
        document.body.appendChild(ghost);
        el.style.visibility = "hidden";
        const a = ghost.animate(dropKeyframes(from, { left: r.left, top: r.top, width: r.width, height: r.height }, item.color, css.borderRadius || "8px", bg), {
          duration: pace.flightMs ?? FLIGHT_MS, delay: n * gap, easing: "cubic-bezier(.4,0,.2,1)", fill: "both",
        });
        const land = () => { el.style.visibility = ""; ghost.remove(); if (--left === 0) done(); };
        a.onfinish = land;
        a.oncancel = land;
      });
    };
    window.addEventListener(PIN_DROP_EVENT, on);
    return () => { window.removeEventListener(PIN_DROP_EVENT, on); pinDropPlayer(false); };
  }, []);
  return null;
}
