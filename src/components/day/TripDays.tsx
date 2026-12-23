"use client";

import { useEffect, useMemo, useState, type ReactNode, type Ref } from "react";
import type { Card, Day } from "@/types/database";
import { monthGrids, type CalDay } from "@/lib/week/tripCalendar";
import { journeyStays, STAY_LAYOUT_MIN_DAYS } from "@/lib/week/journeyStays";

/** Today, decided in the browser after mount: a server in UTC calls it tomorrow from 8pm Eastern. */
export function useTodayStr(): string | null {
  const [today, setToday] = useState<string | null>(null);
  useEffect(() => {
    const n = new Date();
    setToday(`${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`);
  }, []);
  return today;
}

/**
 * Every day of the journey as tiles: the inside of the phone's calendar
 * (PhoneDayCalendar) and of the map's Day calendar (MapDayCalendar), drawn
 * once (23 Dec 2026). A dot marks a planned day; one with nothing on it is the
 * paler tile. By month, or by stay for a long journey with two or more.
 */
export default function TripDays({
  days, hotelCards, planned, activeDayId, todayStr, onPick, activeRef, emptyOff = false, cellClass = "h-10", first,
}: {
  days: Day[];
  /** Any status; only scheduled ones make a stay. */
  hotelCards: Card[];
  /** Null while it is still being read. */
  planned: Set<string> | null;
  activeDayId: string | null;
  todayStr: string | null;
  onPick: (day: Day) => void;
  activeRef?: Ref<HTMLButtonElement>;
  /** A day with nothing on it cannot be picked. */
  emptyOff?: boolean;
  cellClass?: string;
  /** Sits at the end of the first heading's line. */
  first?: ReactNode;
}) {
  const months = useMemo(() => monthGrids(days, planned ?? undefined), [days, planned]);
  const byId = useMemo(() => new Map(days.map((d) => [d.id, d])), [days]);
  const cellById = useMemo(() => {
    const m = new Map<string, CalDay>();
    for (const mo of months) for (const c of mo.weeks.flat()) if (c?.dayId) m.set(c.dayId, c);
    return m;
  }, [months]);
  // A saved idea can hold a day_id without being booked (Japan's saved pins
  // all hold day one); only a scheduled hotel card says where you sleep.
  const stays = useMemo(() => days.length < STAY_LAYOUT_MIN_DAYS ? null : journeyStays(
    days.map((d) => ({ id: d.id, dayNumber: d.day_number })),
    hotelCards
      .filter((c) => c.status === "in_itinerary" && c.day_id)
      .map((c) => ({ dayId: c.day_id, name: c.place?.title ?? null, address: c.place?.address ?? null })),
  ), [days, hotelCards]);
  const shortDate = (iso: string) => new Date(iso + "T00:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" });

  const cell = (d: Day, c: CalDay | undefined) => {
    const on = d.id === activeDayId;
    const today = d.date === todayStr;
    const has = !!c?.planned;
    const quiet = planned !== null && !has;
    const off = emptyOff && quiet;
    const what = has ? ", planned" : planned ? ", nothing planned" : "";
    return (
      <button
        key={d.id}
        ref={on ? activeRef : null}
        type="button"
        disabled={off}
        data-today={today || undefined}
        onClick={() => onPick(d)}
        aria-current={on ? "date" : undefined}
        aria-label={`${new Date(d.date + "T00:00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}${what}`}
        className={`${cellClass} rounded-[10px] flex flex-col items-center justify-center gap-[2px] text-[14px] font-medium`}
        style={{
          background: on ? "#1A1A2E" : quiet ? "#F8F6F0" : "#F3EFE4",
          color: on ? "#fff" : off ? "rgba(26,26,46,0.32)" : quiet ? "rgba(26,26,46,0.62)" : "#1A1A2E",
          boxShadow: today && !on ? "inset 0 0 0 1.5px #D18A2E" : "none",
        }}
      >
        <span className="leading-none">{+d.date.slice(8, 10)}</span>
        <span aria-hidden className="h-2 text-[9px] leading-[8px]">
          {has ? <span className="inline-block w-1 h-1 rounded-full bg-current align-middle" /> : null}
        </span>
      </button>
    );
  };
  const weekdays = (
    <div className="grid grid-cols-7 gap-[3px] text-[10px] mb-0.5" style={{ color: "rgba(26,26,46,0.45)" }}>
      {["M", "T", "W", "T", "F", "S", "S"].map((l, i) => <span key={i} className="text-center">{l}</span>)}
    </div>
  );
  const line = (i: number, heading: ReactNode) => i === 0 && first
    ? <div className="flex items-center justify-between gap-2">{heading}{first}</div>
    : heading;

  if (stays) return (
    <>
      {stays.map((s, i) => {
        const own = s.dayIds.map((id) => byId.get(id)).filter((d): d is Day => !!d);
        if (own.length === 0) return null;
        const start = own[0], last = own[own.length - 1];
        const lead = (new Date(start.date + "T00:00:00Z").getUTCDay() + 6) % 7;
        return (
          <section key={i} data-stay={i} className="mt-4">
            {line(i, (
              <p className="text-[16px] font-medium text-activity leading-tight">
                {s.label}
                <span className="ml-2 text-[12px] font-normal" style={{ color: "rgba(26,26,46,0.62)" }}>
                  {shortDate(start.date)} – {shortDate(last.date)} · {own.length} {own.length === 1 ? "day" : "days"}
                </span>
              </p>
            ))}
            {s.hotel !== s.label && (
              <p className="text-[12px] truncate mt-px" style={{ color: "rgba(26,26,46,0.62)" }}>{s.hotel}</p>
            )}
            <div className="mt-2">{weekdays}</div>
            <div className="grid grid-cols-7 gap-[3px]">
              {Array.from({ length: lead }, (_, k) => <span key={`b${k}`} />)}
              {own.map((d) => cell(d, cellById.get(d.id)))}
            </div>
          </section>
        );
      })}
    </>
  );
  return (
    <>
      {months.map((m, i) => (
        <div key={m.key} className="mt-3">
          {line(i, <p className="text-[13px] font-semibold text-activity mb-1.5">{m.label}</p>)}
          {weekdays}
          <div className="grid grid-cols-7 gap-[3px]">
            {/* On the map only the journey's own weeks: a week with none of its days says nothing there. */}
            {(emptyOff ? m.weeks.filter((w) => w.some((c) => c?.dayId)) : m.weeks).flat().map((c, k) => {
              if (!c) return <span key={k} />;
              const d = c.dayId ? byId.get(c.dayId) : undefined;
              if (!d) {
                return <span key={k} className={`${cellClass} flex items-center justify-center text-[13px]`} style={{ color: "rgba(26,26,46,0.25)" }}>{emptyOff ? "" : +c.date.slice(8, 10)}</span>;
              }
              return cell(d, c);
            })}
          </div>
        </div>
      ))}
    </>
  );
}
