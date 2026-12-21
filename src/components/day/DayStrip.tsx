"use client";

import { useRef, useEffect, useState } from "react";
import type { Day } from "@/types/database";
import { dayTone, type DayTone } from "@/lib/day/dayTheme";

interface Props {
  days: Day[];
  activeDayId: string;
  tripId: string;
  onDaySelect: (day: Day) => void;
  /** Hold a day for its actions (rename, give times, rearrange). */
  onDayLongPress?: (day: Day) => void;
  /** Profile > Theme (lib/day/dayTheme); navy unless given. */
  tone?: DayTone;
}

/**
 * The day switcher, in the top of the day view (21 Dec 2026): seven days across,
 * the weekday over the date, the open one bright. "Today" in place of its weekday.
 * The city bands and the daily highs under the dates went: several cities are the
 * calendar's job (tap the month), and the hours open in the top under this row.
 */
export default function DayStrip({ days, activeDayId, onDaySelect, onDayLongPress, tone = dayTone("navy") }: Props) {
  const activeRef = useRef<HTMLButtonElement>(null);
  const pressTimer = useRef<number | null>(null);
  const pressed = useRef(false);
  const start = useRef({ x: 0, y: 0 });
  const clearPress = () => { if (pressTimer.current !== null) { window.clearTimeout(pressTimer.current); pressTimer.current = null; } };
  const onDown = (day: Day) => (e: React.PointerEvent) => {
    if (!onDayLongPress) return;
    start.current = { x: e.clientX, y: e.clientY }; pressed.current = false;
    pressTimer.current = window.setTimeout(() => { pressTimer.current = null; pressed.current = true; try { navigator.vibrate?.(30); } catch { /* */ } onDayLongPress(day); }, 500);
  };
  const onMove = (e: React.PointerEvent) => { if (Math.abs(e.clientX - start.current.x) > 8 || Math.abs(e.clientY - start.current.y) > 8) clearPress(); };

  const [todayKey, setTodayKey] = useState<string | null>(null);
  useEffect(() => {
    const d = new Date();
    setTodayKey(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`);
  }, []);

  const hasPositioned = useRef(false);
  useEffect(() => {
    activeRef.current?.scrollIntoView({ behavior: hasPositioned.current ? "smooth" : "auto", block: "nearest", inline: "center" });
    hasPositioned.current = true;
  }, [activeDayId]);

  return (
    <div data-testid="day-strip" className="flex-1 min-w-0 flex overflow-x-auto scrollbar-none md:hidden">
      {days.map((day) => {
        const isActive = day.id === activeDayId;
        const today = todayKey !== null && day.date === todayKey;
        const dt = new Date(day.date + "T00:00:00");
        return (
          <button
            key={day.id}
            ref={isActive ? activeRef : null}
            type="button"
            onClick={() => { if (pressed.current) { pressed.current = false; return; } onDaySelect(day); }}
            onPointerDown={onDown(day)}
            onPointerMove={onMove}
            onPointerUp={clearPress}
            onPointerCancel={clearPress}
            onContextMenu={(e) => e.preventDefault()}
            aria-current={isActive ? "date" : undefined}
            aria-label={dt.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}
            data-walk={onDayLongPress && isActive ? "day-strip-day" : undefined}
            data-testid="strip-day-target"
            className="relative flex-shrink-0 basis-[calc(100%/7)] h-11 pb-[5px] flex flex-col items-center justify-center transition-colors"
            // A trip shorter than a week shares the width out evenly.
            style={{ color: isActive ? tone.ink : tone.dim, flexBasis: days.length < 7 ? `${100 / days.length}%` : undefined }}
          >
            <span className="block text-[10.5px] leading-[13px] font-medium whitespace-nowrap" style={today ? { color: tone.today } : undefined}>
              {today ? "Today" : dt.toLocaleDateString("en-GB", { weekday: "short" })}
            </span>
            <span className={`block text-[17px] leading-[20px] tabular-nums ${isActive ? "font-bold" : "font-medium"}`}>
              {dt.getDate()}
            </span>
          </button>
        );
      })}
    </div>
  );
}
