/**
 * Sorting the admin's People and Trips tables by a column (31 Dec 2026, his ask: "sort each of the
 * columns"). A click on a heading sorts by it; a second click flips it. Rows with nothing in that
 * column always go last, whichever way it is sorted, and rows that tie keep the order they came in.
 */
import { STAGES, stageOf, type Person, type Trip } from "./model";
import { needsAttention } from "./kinds";

export type Dir = "up" | "down";
export interface ColSort { col: number; dir: Dir }
type Value = string | number | null | undefined;
interface Col<T> { /** The way a first click sorts: A to Z and soonest first are "up"; newest and most first are "down". */ first: Dir; get: (row: T, today: string) => Value }

/** In the order the People table shows them: Person, Email, Stage, Needs attention, Last active, City, Province, Country. */
export const PEOPLE_SORT: Col<Person>[] = [
  { first: "up", get: (p) => p.label },
  { first: "up", get: (p) => p.email },
  { first: "up", get: (p) => STAGES.indexOf(stageOf(p)) },
  // Up puts the people who need attention first.
  { first: "up", get: (p, today) => (needsAttention(p, today) ? 0 : 1) },
  { first: "down", get: (p) => p.last },
  { first: "up", get: (p) => p.lives?.city },
  { first: "up", get: (p) => p.lives?.region },
  { first: "up", get: (p) => p.lives?.country },
];

/** Trip, When, Country, Travellers, Days planned, Last planned. */
export const TRIPS_SORT: Col<Trip>[] = [
  { first: "up", get: (t) => t.name },
  { first: "up", get: (t) => t.start },
  { first: "up", get: (t) => t.country },
  { first: "down", get: (t) => t.party },
  { first: "down", get: (t) => (t.days > 0 ? t.filled / t.days : null) },
  { first: "down", get: (t) => t.last },
];

const blank = (v: Value) => v === null || v === undefined || v === "";

export function sortBy<T>(rows: T[], cols: Col<T>[], sort: ColSort | null, today: string): T[] {
  const col = sort ? cols[sort.col] : undefined;
  if (!sort || !col) return rows;
  const flip = sort.dir === "down" ? -1 : 1;
  return rows.map((row, i) => ({ row, i, v: col.get(row, today) })).sort((a, b) => {
    const ea = blank(a.v), eb = blank(b.v);
    if (ea || eb) return ea && eb ? a.i - b.i : ea ? 1 : -1;
    const d = typeof a.v === "number" && typeof b.v === "number" ? a.v - b.v : String(a.v).localeCompare(String(b.v), "en", { sensitivity: "base", numeric: true });
    return d * flip || a.i - b.i;
  }).map((x) => x.row);
}

/** What a click on a heading does: the column's own first way, then the other way on the next click. */
export function nextSort<T>(now: ColSort | null, col: number, cols: Col<T>[]): ColSort {
  return now?.col === col ? { col, dir: now.dir === "up" ? "down" : "up" } : { col, dir: cols[col]?.first ?? "up" };
}

/** For the heading: what a screen reader is told, and the arrow drawn. */
export const ariaSort = (now: ColSort | null, col: number): "ascending" | "descending" | "none" => (now?.col === col ? (now.dir === "up" ? "ascending" : "descending") : "none");
export const arrow = (now: ColSort | null, col: number): string => (now?.col === col ? (now.dir === "up" ? " \u2191" : " \u2193") : "");
