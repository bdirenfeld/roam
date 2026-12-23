"use client";

// ── The map's Day button and its calendar (23 Dec 2026) ───────────────────
// Beside the Filter, on every screen. The calendar stays open while you flip
// from day to day (Brennan: "it's annoying that the legend closes when you
// pick a day"); the × on the button brings every day back. The tiles are the
// day page's own (components/day/TripDays).
// Mock: https://claude.ai/artifact/EPA74gXrMe6hrQ6XUcpenL

import { forwardRef, useEffect, useMemo, useRef } from "react";
import { CalendarBlank } from "@phosphor-icons/react";
import type { Card, Day } from "@/types/database";
import TripDays, { useTodayStr } from "@/components/day/TripDays";
import { useEscapeKey } from "@/hooks/useEscapeKey";

const GLASS = { backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)" } as const;

/** "Day", or the picked day with an × that shows them all again. */
export function DayChip({ label, open, onClick, onClear, targetClassName }: {
  label: string | null;
  open: boolean;
  onClick: () => void;
  onClear: () => void;
  targetClassName?: string;
}) {
  const on = label !== null;
  return (
    <div className="flex items-center rounded-full text-xs font-medium" style={{ ...GLASS, background: on ? "#1A1A2E" : "rgba(255,255,255,0.9)", color: on ? "#FFFFFF" : "#374151" }}>
      <button type="button" onClick={onClick} aria-expanded={open} className="relative flex items-center gap-1.5 pl-3 pr-3 py-1.5 whitespace-nowrap">
        {targetClassName && <span aria-hidden="true" className={targetClassName} />}
        <CalendarBlank size={13} weight="light" color={on ? "#FFFFFF" : "#374151"} />
        {label ?? "Day"}
      </button>
      {on && (
        <button type="button" onClick={onClear} aria-label="Show all days" className="relative grid place-items-center self-stretch w-8 border-l border-white/25">
          <span aria-hidden="true" className="absolute left-0 -right-2 -top-1 -bottom-3" />
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      )}
    </div>
  );
}

/** Upright and on a computer it stands on the buttons; on a phone turned sideways it fills the left side. */
const SIDEWAYS_PANEL = "[@media(orientation:landscape)_and_(max-height:500px)]:max-h-[calc(100dvh-116px)] [@media(orientation:landscape)_and_(max-height:500px)]:pt-0";
const CELL = "h-[38px] [@media(orientation:landscape)_and_(max-height:500px)]:h-[29px]";

export const MapDayCalendar = forwardRef<HTMLDivElement, {
  days: Day[];
  cards: Card[];
  /** The days with something on the map (lib/map/dayPins pickableDays). */
  pickable: Set<string>;
  activeDayId: string | null;
  onPick: (day: Day) => void;
  onClose: () => void;
}>(function MapDayCalendar({ days, cards, pickable, activeDayId, onPick, onClose }, ref) {
  useEscapeKey(onClose);
  const todayStr = useTodayStr();
  const today = todayStr ? days.find((d) => d.date === todayStr && pickable.has(d.id)) ?? null : null;
  const hotels = useMemo(() => cards.filter((c) => c.place?.sub_type === "hotel"), [cards]);
  // Opens at the day you are on: the picked one, else today.
  const box = useRef<HTMLDivElement | null>(null);
  const active = useRef<HTMLButtonElement>(null);
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current || !todayStr) return;
    opened.current = true;
    const el = box.current, at = active.current ?? el?.querySelector<HTMLElement>("[data-today]") ?? null;
    if (el && at) el.scrollTop = at.offsetTop - el.clientHeight / 2;
  }, [todayStr]);

  return (
    <div
      ref={(el) => { box.current = el; if (typeof ref === "function") ref(el); else if (ref) ref.current = el; }}
      role="dialog"
      aria-label="Choose a day"
      className={`relative w-[min(302px,calc(100vw-76px))] max-h-[min(300px,calc(100dvh-180px))] overflow-y-auto overscroll-y-contain rounded-2xl bg-white px-3.5 pb-3 pt-0 animate-in fade-in duration-200 ${SIDEWAYS_PANEL}`}
      style={{ boxShadow: "0 6px 24px rgba(26,26,46,0.20)" }}
    >
      <TripDays
        days={days}
        hotelCards={hotels}
        planned={pickable}
        activeDayId={activeDayId}
        todayStr={todayStr}
        onPick={onPick}
        activeRef={active}
        emptyOff
        cellClass={CELL}
        first={today && today.id !== activeDayId ? (
          <button type="button" onClick={() => onPick(today)} className="flex-shrink-0 h-[26px] px-3 rounded-full bg-[#1A1A2E] text-white text-[12px] font-medium">
            Jump to today
          </button>
        ) : null}
      />
    </div>
  );
});
