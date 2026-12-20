/**
 * Moving and resizing a stop on the sideways week (20 Dec 2026, Brennan: "turn the phone sideways,
 * you should be able to long-press something and move it around or shrink or reduce the duration
 * ... kind of like how you do on the desktop view"; the mock was approved the same day).
 *
 * Hold a stop half a second and it lifts and follows the finger, across days too; tap it and
 * handles on its top and bottom edges change when it starts and ends. Times land on the half hour,
 * as on the computer week (lib/week/layout). This file is the arithmetic; WeekGlance draws.
 */
import { snap, toTime, MIN_LEN_MIN, fmt12 } from "@/lib/week/layout";
import { dayChip, spansMonths } from "@/lib/dayChip";

/** How long a finger rests on a stop before it lifts. */
export const HOLD_MS = 400;
/** A finger that moves further than this before the hold is a scroll, not a press. */
export const SLOP_PX = 8;

export interface GlanceGeometry {
  /** The scrolling box on screen, and how far it has scrolled. */
  left: number; top: number; scrollLeft: number; scrollTop: number;
  gutter: number; topH: number; colW: number; pph: number; from: number; days: number;
}

/** The day column and the minute (not snapped) under a point on the screen. */
export function pointAt(x: number, y: number, g: GlanceGeometry): { day: number; min: number } {
  const cx = x - g.left + g.scrollLeft - g.gutter;
  const cy = y - g.top + g.scrollTop - g.topH;
  const day = Math.max(0, Math.min(g.days - 1, Math.floor(cx / g.colW)));
  return { day, min: g.from * 60 + (cy / g.pph) * 60 };
}

/** A lifted stop: it keeps its length, its top lands on the half hour, and it stays on the grid. */
export function glanceMoved(stop: { start: number; end: number }, grab: number, at: number, from: number, to: number): { start: number; end: number } {
  const len = stop.end - stop.start;
  const start = Math.max(from * 60, Math.min(to * 60 - len, snap(at - grab)));
  return { start, end: start + len };
}

/** An edge dragged: on the half hour, never shorter than half an hour, never off the grid. */
export function glanceResized(edge: "top" | "bottom", stop: { start: number; end: number }, at: number, from: number, to: number): { start: number; end: number } {
  if (edge === "bottom") return { start: stop.start, end: Math.min(to * 60, Math.max(stop.start + MIN_LEN_MIN, snap(at))) };
  return { start: Math.max(from * 60, Math.min(stop.end - MIN_LEN_MIN, snap(at))), end: stop.end };
}

/**
 * What a drop writes to the card. A stop with no end time keeps having none when it moves (it
 * only draws 45 minutes tall); dragging its bottom edge gives it one.
 */
export function glanceWrite(dayId: string, t: { start: number; end: number }, open: boolean, edge: "move" | "top" | "bottom"): { day_id: string; start_time: string; end_time: string | null } {
  const keepOpen = open && edge !== "bottom";
  return { day_id: dayId, start_time: toTime(t.start), end_time: keepOpen ? null : toTime(t.end) };
}

/** The note after a drop, worded as the computer week's toasts are. */
export function glanceLine(edge: "move" | "top" | "bottom", title: string, date: string, allDates: string[], t: { start: number; end: number }): string {
  if (edge === "move") return `Moved to ${dayChip(date, spansMonths(allDates))} ${fmt12(t.start)}`;
  return edge === "top" ? `${title} now starts ${fmt12(t.start)}` : `${title} now ends ${fmt12(t.end)}`;
}
