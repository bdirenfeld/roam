"use client";
// The map's Filter, shared (9 Dec 2026). It was drawn inline in FullMapClient; the world map
// uses the same pieces, by Brennan's ruling: "don't recreate things that we've already built".
// The look is unchanged: a Filter / Done chip that opens rows of glass pills upward.
import type { ReactNode } from "react";
import { Funnel } from "@phosphor-icons/react";

const GLASS = { backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)" } as const;
const INK = "#1A1A2E";

/** The Filter / Done chip. `narrowed` is the orange count of filters in force while it is shut. */
export function FilterToggle({ open, narrowed, onClick, targetClassName, walk }: {
  open: boolean;
  narrowed: number;
  onClick: () => void;
  /** The invisible larger tap area (FullMapClient's CHIP_TARGET). */
  targetClassName?: string;
  walk?: string;
}) {
  return (
    <button
      onClick={onClick}
      data-walk={walk}
      className="relative self-start flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-colors duration-200"
      style={{ ...GLASS, background: open ? INK : "rgba(255,255,255,0.9)", color: open ? "#FFFFFF" : "#374151" }}
    >
      {targetClassName && <span aria-hidden="true" data-testid="filter-target" className={targetClassName} />}
      <Funnel size={13} weight="light" color={open ? "#FFFFFF" : "#374151"} />
      {open ? "Done" : "Filter"}
      {!open && narrowed > 0 && (
        <span className="inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full text-[10px] font-bold" style={{ background: "#B0541F", color: "#FFFFFF" }}>
          {narrowed}
        </span>
      )}
    </button>
  );
}

/** A category pill with its colour dot: Activity / Food / Logistics, or Booked / Been / Wishlist. */
export function CategoryPill({ label, color, active, chosen, onClick }: {
  label: ReactNode; color: string; active: boolean; chosen: boolean; onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-all duration-200"
      style={{ ...GLASS, background: chosen ? INK : active ? "rgba(255,255,255,0.9)" : "rgba(255,255,255,0.5)", color: chosen ? "#FFFFFF" : active ? "#374151" : "#9CA3AF" }}
    >
      <span className="w-1.5 h-1.5 rounded-full flex-shrink-0 transition-opacity duration-200" style={{ background: chosen ? "#FFFFFF" : color, opacity: active ? 1 : 0.3 }} />
      {label}
    </button>
  );
}

/** A sub-kind pill with its count, the row that opens above a chosen category. */
export function SubPill({ label, n, on, chosen, onClick }: {
  label: string; n: number; on: boolean; chosen: boolean; onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      className="px-2.5 py-1 rounded-full text-[11.5px] font-medium transition-all duration-200"
      style={{ ...GLASS, background: chosen ? INK : on ? "rgba(255,255,255,0.9)" : "rgba(255,255,255,0.5)", color: chosen ? "#FFFFFF" : on ? "#374151" : "#9CA3AF" }}
    >
      {label} <span style={{ opacity: 0.55 }}>{n}</span>
    </button>
  );
}
