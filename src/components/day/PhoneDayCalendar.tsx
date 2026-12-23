"use client";

import { useEffect, useRef, useState } from "react";
import type { Card, Day } from "@/types/database";
import { createClient } from "@/lib/supabase/client";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import TripDays, { useTodayStr } from "./TripDays";

/**
 * The phone's way to any day of the journey (27 Sep 2026). The date in the
 * Agenda header opens it — the same door as the dates in the desktop
 * masthead (TripCalendar). Before this the phone's only way across a 62-day
 * summer was the date strip, swipe after swipe; the "Day N of M" calendar
 * lived on the phone Plan board, which a phone has no door to.
 *
 * It drops from under the header (`top` is the header's measured bottom),
 * where the thumb already is, like the ··· menu. A dot marks a planned day;
 * a day with nothing on it is the paler tile. Two states, no key: a travel-day
 * arrow shipped the same day and was cut when Brennan asked what it meant.
 * The marks cost one small read, made only on open, and
 * fail quietly: without them it is still a calendar.
 *
 * A long journey (STAY_LAYOUT_MIN_DAYS or more) with two or more stays is
 * laid out by stay, not by month (27 Sep 2026): each stay's days under its
 * name. A short one is a plain calendar. The bar of stays that sat on top
 * said the headings twice and was cut the same day (Brennan: "overkill").
 * The stays come from the hotel cards the page already holds, so the layout
 * is right on the first frame; only the marks wait for the read. The tiles are
 * TripDays, shared with the big map's Day calendar.
 */
export default function PhoneDayCalendar({
  tripId, days, hotelCards, activeDayId, top, onSelect, onClose,
}: {
  tripId: string;
  days: Day[];
  /** The page's hotel cards (any status); only scheduled ones make a stay. */
  hotelCards: Card[];
  activeDayId: string;
  /** Viewport y of the header's bottom edge. */
  top: number;
  onSelect: (day: Day) => void;
  onClose: () => void;
}) {
  useEscapeKey(onClose);
  const [planned, setPlanned] = useState<Set<string> | null>(null);
  const todayStr = useTodayStr();
  const activeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let off = false;
    createClient()
      .from("cards")
      .select("day_id")
      .eq("trip_id", tripId)
      .eq("status", "in_itinerary")
      .not("archived", "is", true)
      .not("day_id", "is", null)
      .then(({ data, error }) => {
        if (off) return;
        if (error) { console.error("PhoneDayCalendar marks:", error); return; }
        setPlanned(new Set((data ?? []).map((r) => r.day_id as string)));
      });
    return () => { off = true; };
  }, [tripId]);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest" });
  }, []);

  const panelRef = useRef<HTMLDivElement>(null);
  const todayDay = todayStr ? days.find((d) => d.date === todayStr) ?? null : null;
  const pick = (d: Day) => { onClose(); onSelect(d); };

  return (
    <div className="md:hidden fixed inset-0 z-[70]" onClick={onClose}>
      <div className="absolute inset-x-0 bottom-0" style={{ top, background: "rgba(26,26,46,0.18)" }} />
      <div
        ref={panelRef}
        role="dialog"
        aria-label="Jump to a day"
        onClick={(e) => e.stopPropagation()}
        className="absolute inset-x-0 bg-white overflow-y-auto overscroll-y-contain px-4 pt-3 pb-4"
        style={{
          top,
          maxHeight: `calc(100dvh - ${top}px - 48px)`,
          borderBottom: "1px solid rgba(26,26,46,0.10)",
          boxShadow: "0 16px 34px rgba(26,26,46,0.17)",
        }}
      >
        {todayDay && todayDay.id !== activeDayId && (
          <button
            type="button"
            onClick={() => pick(todayDay)}
            className="w-full mb-1 py-2.5 rounded-full text-[13px] font-medium text-white bg-[#1A1A2E]"
          >
            Jump to today
          </button>
        )}
        <TripDays days={days} hotelCards={hotelCards} planned={planned} activeDayId={activeDayId} todayStr={todayStr} onPick={pick} activeRef={activeRef} />
      </div>
    </div>
  );
}
