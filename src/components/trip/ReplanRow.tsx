"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import type { ReplanMode } from "@/lib/plan/replan";

/**
 * "Replan this journey" (20 Dec 2026, Brennan's mock): a Settings row that
 * opens a small menu under itself, as wide as its words, with the two choices.
 * Tapping outside closes it. The choice is handed up; the page plans it.
 */
export default function ReplanRow({ glyph, onPick }: { glyph: ReactNode; onPick: (mode: ReplanMode) => void }) {
  const [open, setOpen] = useState(false);
  const row = useRef<HTMLButtonElement>(null);
  const [spot, setSpot] = useState<{ top: number; right: number } | null>(null);
  useEscapeKey(() => setOpen(false));

  useLayoutEffect(() => {
    if (!open || !row.current) return;
    const r = row.current.getBoundingClientRect();
    setSpot({ top: r.bottom - 6, right: window.innerWidth - r.right + 8 });
  }, [open]);

  const pick = (mode: ReplanMode) => { setOpen(false); onPick(mode); };
  const item = "block w-full text-left px-4 py-3 text-[15px] text-[#1A1A2E] whitespace-nowrap";

  return (
    <>
      <button ref={row} type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-haspopup="menu"
        className="w-full flex items-center text-left px-4 min-h-[52px] py-2">
        {glyph}
        <span className="flex-1 text-[15px] text-[#1A1A2E]">Replan this journey</span>
        <span aria-hidden="true" className="text-[14px] flex-shrink-0 ml-2" style={{ color: "rgba(26,26,46,0.5)" }}>›</span>
      </button>
      {open && spot && typeof document !== "undefined" && createPortal(
        <div className="fixed inset-0 z-[95]" onClick={() => setOpen(false)} data-testid="replan-backdrop">
          <div role="menu" aria-label="Replan this journey" onClick={(e) => e.stopPropagation()}
            className="fixed bg-white rounded-[14px] overflow-hidden w-max"
            style={{ top: spot.top, right: spot.right, boxShadow: "0 8px 28px rgba(26,26,46,0.18)" }}>
            <button type="button" role="menuitem" className={item} onClick={() => pick("keep")}>Keep my places</button>
            <button type="button" role="menuitem" className={`${item} border-t border-[rgba(26,26,46,0.07)]`} onClick={() => pick("scratch")}>Start from scratch</button>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
