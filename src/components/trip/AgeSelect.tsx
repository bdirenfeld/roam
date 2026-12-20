"use client";

import { useEffect, useRef, useState } from "react";

/**
 * A kid's age: the chip opens a short list right under it (20 Dec 2026,
 * Brennan: "make this simpler and not take up the whole page"). A native
 * <select> on Android opens a full-screen list of 18 rows.
 */
export const AGES = Array.from({ length: 18 }, (_, a) => a);
export const ageLabel = (a: number) => (a === 0 ? "Under 1" : `${a} yr${a === 1 ? "" : "s"}`);

export default function AgeSelect({ value, onChange, label }: { value: number; onChange: (n: number) => void; label: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    // Start the list at the chosen age.
    // Only the list scrolls, never the page behind it.
    const sel = list.current?.querySelector<HTMLElement>("[aria-selected='true']");
    if (list.current && sel) list.current.scrollTop = sel.offsetTop - list.current.clientHeight / 2 + sel.offsetHeight / 2;
    const away = (e: PointerEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); setOpen(false); } };
    document.addEventListener("pointerdown", away, true);
    document.addEventListener("keydown", esc, true);
    return () => { document.removeEventListener("pointerdown", away, true); document.removeEventListener("keydown", esc, true); };
  }, [open]);

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="h-7 rounded-full bg-gray-100 px-2.5 text-[12.5px] text-[#1A1A2E] tabular-nums"
      >
        {ageLabel(value)} <span aria-hidden className="text-[9px] text-gray-500">▾</span>
      </button>
      {open && (
        <div
          ref={list}
          role="listbox"
          aria-label={label}
          data-testid="age-list"
          className="absolute left-0 top-8 z-20 w-[96px] max-h-[188px] overflow-y-auto rounded-xl bg-white py-1"
          style={{ boxShadow: "0 8px 24px rgba(26,26,46,0.16)", border: "1px solid rgba(26,26,46,0.08)" }}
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
        </div>
      )}
    </div>
  );
}
