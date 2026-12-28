// Column widths on the admin's tables (28 Dec 2026, Brennan: "like in Excel"). Dragging the line between two
// headings moves width from one column to the other, so the table always fills its box. Widths are kept as a
// share of the table, per table and per set of columns shown, in this browser only.

/** The narrowest a column goes, in pixels. */
export const MIN_COL = 72;

/** Two neighbours after the line between them moved `dx` pixels: neither goes under the minimum, the pair's total stays. */
export function trade(left: number, right: number, dx: number, min = MIN_COL): [number, number] {
  const total = left + right;
  if (!(total > 0) || !Number.isFinite(dx)) return [left, right];
  const floor = Math.min(min, total / 2);
  const l = Math.min(Math.max(left + dx, floor), total - floor);
  return [l, total - l];
}

/** Pixels as a share of the table, to two decimals. */
export const share = (px: number, table: number): number => (table > 0 ? Math.round((px / table) * 10000) / 100 : 0);

export type Saved = Record<number, number>;

/** What the browser kept: column number to share. Anything that isn't a sane share is dropped. */
export function readSaved(raw: string | null | undefined): Saved {
  if (!raw) return {};
  let got: unknown;
  try { got = JSON.parse(raw); } catch { return {}; }
  if (typeof got !== "object" || got === null || Array.isArray(got)) return {};
  const out: Saved = {};
  for (const [k, v] of Object.entries(got as Record<string, unknown>)) {
    const i = Number(k);
    if (Number.isInteger(i) && i >= 0 && i < 40 && typeof v === "number" && v > 0 && v < 100) out[i] = v;
  }
  return out;
}

/** Where a table's widths are kept. A narrower window shows fewer columns, so it keeps its own. */
export const colsKey = (table: string, all: boolean): string => `roam.admin.cols3.${table}.${all ? "all" : "few"}`;
