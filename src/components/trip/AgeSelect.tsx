"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { dropdownPlacement, DROPDOWN_GAP } from "@/lib/ui/dropdownPlacement";

/**
 * A kid's age: the chip opens a short list beside it (20 Dec 2026, Brennan:
 * "make this simpler and not take up the whole page"). A native <select> on
 * Android opens a full-screen list of 18 rows.
 *
 * The list is drawn on document.body at the chip's measured spot, so no card
 * can clip it: inside Settings' rounded card it was cut off below Seniors
 * (his screenshot, same day). It opens upward when there is no room below.
 */
export const AGES = Array.from({ length: 18 }, (_, a) => a);
export const ageLabel = (a: number) => (a === 0 ? "Under 1" : `${a} yr${a === 1 ? "" : "s"}`);
const LIST_MAX = 188; // about five rows

type Spot = { left: number; top?: number; bottom?: number; maxHeight: number };

export default function AgeSelect({ value, onChange, label }: { value: number; onChange: (n: number) => void; label: string }) {
  const [open, setOpen] = useState(false);
  const [spot, setSpot] = useState<Spot | null>(null);
  const chip = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);

  // Measure the chip and place the list in the visible screen.
  useLayoutEffect(() => {
    if (!open) { setSpot(null); return; }
    const r = chip.current?.getBoundingClientRect();
    if (!r) return;
    const vv = window.visualViewport;
    const view = vv ? { offsetTop: vv.offsetTop, height: vv.height } : { offsetTop: 0, height: window.innerHeight };
    const p = dropdownPlacement({ top: r.top, bottom: r.bottom }, view);
    const maxHeight = Math.min(LIST_MAX, p.maxHeight);
    setSpot(p.side === "below"
      ? { left: r.left, top: r.bottom + DROPDOWN_GAP, maxHeight }
      : { left: r.left, bottom: window.innerHeight - r.top + DROPDOWN_GAP, maxHeight });
  }, [open]);

  useEffect(() => {
    if (!open || !spot) return;
    // Start the list at the chosen age; only the list scrolls.
    const sel = list.current?.querySelector<HTMLElement>("[aria-selected='true']");
    if (list.current && sel) list.current.scrollTop = sel.offsetTop - list.current.clientHeight / 2 + sel.offsetHeight / 2;
    const inside = (t: EventTarget | null) => !!t && ((list.current?.contains(t as Node) ?? false) || (chip.current?.contains(t as Node) ?? false));
    const away = (e: PointerEvent) => { if (!inside(e.target)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); setOpen(false); } };
    // The page or sheet scrolling moves the chip away from the list: close it.
    const scrolled = (e: Event) => { if (!inside(e.target)) setOpen(false); };
    document.addEventListener("pointerdown", away, true);
    document.addEventListener("keydown", esc, true);
    document.addEventListener("scroll", scrolled, true);
    window.addEventListener("resize", scrolled);
    return () => {
      document.removeEventListener("pointerdown", away, true);
      document.removeEventListener("keydown", esc, true);
      document.removeEventListener("scroll", scrolled, true);
      window.removeEventListener("resize", scrolled);
    };
  }, [open, spot]);

  return (
    <>
      <button
        ref={chip}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="h-7 rounded-full bg-gray-100 px-2.5 text-[12.5px] text-[#1A1A2E] tabular-nums"
      >
        {ageLabel(value)} <span aria-hidden className="text-[9px] text-gray-500">▾</span>
      </button>
      {open && spot && createPortal(
        <div
          ref={list}
          role="listbox"
          aria-label={label}
          data-testid="age-list"
          className="fixed z-[95] w-[96px] overflow-y-auto rounded-xl bg-white py-1"
          style={{ left: spot.left, top: spot.top, bottom: spot.bottom, maxHeight: spot.maxHeight, boxShadow: "0 8px 24px rgba(26,26,46,0.16)", border: "1px solid rgba(26,26,46,0.08)" }}
        >
          {AGES.map((a) => (
            <button
              key={a}
              type="button"
              role="option"
              aria-selected={a === value}
              onClick={() => { onChange(a); setOpen(false); }}
              className={`block w-full text-left px-3 h-9 text-[13px] tabular-nums ${a === value ? "font-semibold text-[#1A1A2E] bg-gray-100" : "text-[#1A1A2E]"}`}
            >
              {ageLabel(a)}
            </button>
          ))}
        </div>,
        document.body,
      )}
    </>
  );
}
