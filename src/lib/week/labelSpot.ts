/**
 * Where a quiet label on the week goes ("Docked in Castries · 7:00 AM", "On board", "In the air"),
 * so it never sits on a plan (5 Dec 2026, Brennan: the Pitons speedboat tour's title was under the
 * "Docked in" line on Dad's cruise). The first free spot wins; with none free the label is left
 * out, because the port is named at the top of the day and the plan matters more than the label.
 */

/** A label's height in px (10px text, py-0.5, its row). */
export const LABEL_H = 18;

export interface Rect { top: number; height: number }

const clear = (y: number, rects: Rect[]) => rects.every((r) => y + LABEL_H <= r.top || y >= r.top + r.height);

/** The first of `spots` (px from the top of the day) that overlaps none of `rects`, or null. */
export function labelTop(spots: number[], rects: Rect[], min = 0): number | null {
  for (const y of spots) if (y >= min && clear(y, rects)) return y;
  return null;
}

/** Spots down a band: its top, then a label's height lower each time, while the label still fits inside. */
export function bandSpots(top: number, height: number, first = 4): number[] {
  const out: number[] = [];
  for (let y = top + first; y + LABEL_H <= top + height; y += LABEL_H + 4) out.push(y);
  return out;
}
