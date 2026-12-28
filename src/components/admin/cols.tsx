"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { colsKey, readSaved, share, trade, type Saved } from "@/lib/admin/colWidths";

const ALL = "(min-width:1400px)"; // admin.css hides some columns under this width

/**
 * Column widths he sets by dragging the line between two headings (lib/admin/colWidths).
 * `w(i)` is the heading's style, `grip(i)` the line on its right edge. Double-click a line to put the pair back.
 */
export function useCols(table: string): { w: (i: number) => CSSProperties | undefined; grip: (i: number) => ReactNode } {
  const [all, setAll] = useState(true);
  const [saved, setSaved] = useState<Saved>({});
  const [on, setOn] = useState<number | null>(null);
  const live = useRef<Saved>({});
  live.current = saved;

  useEffect(() => {
    const q = typeof window.matchMedia === "function" ? window.matchMedia(ALL) : null;
    const set = () => setAll(q ? q.matches : true);
    set();
    q?.addEventListener?.("change", set);
    return () => q?.removeEventListener?.("change", set);
  }, []);
  useEffect(() => {
    try { setSaved(readSaved(window.localStorage.getItem(colsKey(table, all)))); } catch { setSaved({}); }
  }, [table, all]);

  const keep = useCallback((next: Saved) => {
    try {
      if (Object.keys(next).length) window.localStorage.setItem(colsKey(table, all), JSON.stringify(next));
      else window.localStorage.removeItem(colsKey(table, all));
    } catch { /* private window: the widths last until the page closes */ }
  }, [table, all]);

  /** The heading the line belongs to, the next heading on screen, and the table's width. */
  const pair = (el: HTMLElement) => {
    const th = el.closest("th"), row = th?.parentElement, tableEl = th?.closest("table");
    if (!th || !row || !tableEl) return null;
    const cells = Array.from(row.children) as HTMLElement[], shown = (c: HTMLElement) => c.getBoundingClientRect().width > 0;
    const i = cells.indexOf(th as HTMLElement), j = cells.findIndex((c, n) => n > i && shown(c)), total = tableEl.getBoundingClientRect().width;
    if (i < 0 || j < 0 || !(total > 0)) return null;
    return { i, j, total, left: cells[i].getBoundingClientRect().width, right: cells[j].getBoundingClientRect().width };
  };
  const move = (p: NonNullable<ReturnType<typeof pair>>, dx: number): Saved => {
    const [l, r] = trade(p.left, p.right, dx);
    const next = { ...live.current, [p.i]: share(l, p.total), [p.j]: share(r, p.total) };
    setSaved(next);
    return next;
  };

  const grip = (i: number) => (
    <span
      className={on === i ? "grip on" : "grip"} role="separator" aria-orientation="vertical" aria-label="Column width" tabIndex={0}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => {
        const p = pair(e.currentTarget);
        if (!p) return;
        e.preventDefault();
        const el = e.currentTarget, x0 = e.clientX;
        let last: Saved | null = null;
        el.setPointerCapture?.(e.pointerId);
        setOn(i);
        const go = (ev: PointerEvent) => { last = move(p, ev.clientX - x0); };
        const end = () => { el.removeEventListener("pointermove", go); el.removeEventListener("pointerup", end); el.removeEventListener("pointercancel", end); setOn(null); if (last) keep(last); };
        el.addEventListener("pointermove", go); el.addEventListener("pointerup", end); el.addEventListener("pointercancel", end);
      }}
      onDoubleClick={(e) => {
        const p = pair(e.currentTarget);
        if (!p) return;
        const next = { ...live.current };
        delete next[p.i]; delete next[p.j];
        setSaved(next); keep(next);
      }}
      onKeyDown={(e) => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        const p = pair(e.currentTarget);
        if (!p) return;
        e.preventDefault(); e.stopPropagation();
        keep(move(p, e.key === "ArrowRight" ? 16 : -16));
      }}
    />
  );
  return { w: (i) => (saved[i] ? { width: `${saved[i]}%` } : undefined), grip };
}
