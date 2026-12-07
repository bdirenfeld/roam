/**
 * The trip as one picture to send to someone (6 Dec 2026).
 *
 * Brennan: on the phone you only see a day at a time; he wanted "one image of
 * the trip to send to someone". It is made from Settings, in the Share row,
 * and is not a screen you browse. This file decides WHAT the picture says;
 * TripPicture.tsx only draws it.
 *
 * One row per day:
 *   - the day's name: what he typed (days.theme), else what Roam would call it
 *     (autoDayTitle, the same answer the week board gives), else nothing.
 *     Never invented copy;
 *   - under the name, the flight time and/or the stay you check into that day;
 *   - a marker: a plane on a fly day, a train on a day you move between bases
 *     by train, a hollow dot on a day with nothing on it, a dot otherwise.
 *
 * No Roam mark and no QR code on the picture: he turned down every version.
 * The trip link is sent alongside it instead.
 */

import type { DayWithCards } from "@/types/database";
import { autoDayTitle } from "@/lib/autoDayTitle";
import { formatTimeValue } from "@/lib/formatTime";
import { timeFirst } from "@/lib/agendaOrder";
import { isTravelLeg, readMode } from "@/lib/travel/leg";
import { stayRuns, type StayDay } from "@/lib/stays/stayRuns";
import { cruiseRole, shipName } from "@/lib/cruise/voyage";

export type PictureMarker = "dot" | "plane" | "train" | "empty";

export interface PictureRow {
  date: string;
  /** "Tue" */
  weekday: string;
  /** Day of the month. */
  day: number;
  /** "" when the day has nothing to call itself. */
  name: string;
  /** "7:00 PM", when a flight leaves that day. */
  flight: string | null;
  /** The stay you check into that day (or the ship you board). */
  stay: string | null;
  marker: PictureMarker;
}

export type PictureDensity = "big" | "normal" | "tight";

export interface TripPictureModel {
  title: string;
  /** "24 Aug – 5 Sep 2027" */
  range: string;
  rows: PictureRow[];
  /** Height of one row, in the picture's 375-wide units. */
  rowH: number;
  density: PictureDensity;
  /** 2 when the name is too long for one line; the rows give up the room. */
  titleLines: 1 | 2;
  width: number;
  /** 812 (one phone screen) unless the trip is too long to fit. */
  height: number;
}

export const PICTURE_W = 375;
export const PICTURE_H = 812;
/** Room the day rows get on one screen. */
const LIST_H = 624;
const ROW_MIN = 40;
const ROW_MAX = 64;
/** Title block above the rows, and the margin under them. */
export const HEAD_H = 118;
export const BOTTOM_PAD = 36;
/** A long trip grows the picture, and still shows this much cover on top. */
const TOP_MIN = 30;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const parts = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return { y, m, d };
};
const weekdayOf = (iso: string) => WEEKDAYS[new Date(iso + "T12:00:00Z").getUTCDay()];

/** "24 Aug – 5 Sep 2027", "1 – 15 Apr 2028", "28 Dec 2027 – 3 Jan 2028", "4 Sep 2026". */
export function pictureRange(start: string | null | undefined, end: string | null | undefined): string {
  if (!start) return "";
  const a = parts(start);
  const b = parts(end || start);
  const one = `${a.d} ${MONTHS[a.m - 1]} ${a.y}`;
  if (!end || end === start) return one;
  if (a.y !== b.y) return `${one} – ${b.d} ${MONTHS[b.m - 1]} ${b.y}`;
  if (a.m !== b.m) return `${a.d} ${MONTHS[a.m - 1]} – ${b.d} ${MONTHS[b.m - 1]} ${b.y}`;
  return `${a.d} – ${b.d} ${MONTHS[b.m - 1]} ${b.y}`;
}

const CONNECTORS = new Set(["the", "and", "then", "to", "in", "of", "at", "a", "by", "on", "for", "with", "+", "&", "→", "-", "–", "—"]);

/**
 * A name cut to fit one line, keeping the part that says where you are.
 *   "Cinque Terre — villages by train and the beach" → "Cinque Terre"
 *   "Kyoto: Fushimi Inari and Kiyomizu"              → "Fushimi Inari and Kiyomizu"
 *   "Vatican + Sistine Chapel + St. Peter's"         → "Vatican + Sistine Chapel…"
 * A name that already fits comes back untouched.
 */
export function shortName(name: string, max: number): string {
  const full = name.replace(/\s+/g, " ").trim();
  if (full.length <= max) return full;

  // "A — B": A is the place, B the colour.
  const dash = /\s+[—–-]\s+/.exec(full);
  if (dash && dash.index >= 3) return shortName(full.slice(0, dash.index), max);

  // "A (B)": drop the aside.
  const paren = full.replace(/\s*\([^)]*\)\s*/g, " ").replace(/\s+/g, " ").trim();
  if (paren.length >= 3 && paren.length < full.length) return shortName(paren, max);

  // "A: B": B is the day, A the city it is in.
  const colon = full.indexOf(": ");
  if (colon >= 2) {
    const tail = full.slice(colon + 2).trim();
    if (tail.length >= 3 && tail.length <= max) return tail;
    return shortName(full.slice(0, colon), max);
  }

  // Whole words, no dangling "and" or "the".
  const words = full.split(" ");
  const kept: string[] = [];
  for (const w of words) {
    if ([...kept, w].join(" ").length > max - 1) break;
    kept.push(w);
  }
  while (kept.length > 1 && CONNECTORS.has(kept[kept.length - 1].toLowerCase().replace(/[,;:]$/, ""))) kept.pop();
  if (!kept.length) return full.slice(0, max - 1).trimEnd() + "…";
  return kept.join(" ").replace(/[,;:]$/, "") + "…";
}

type Trip = { title: string; start_date?: string | null; end_date?: string | null };

const live = (day: DayWithCards) => day.cards.filter((c) => c.status !== "cut" && c.status !== "interested");
const isFlight = (c: DayWithCards["cards"][number]) =>
  (c.place?.sub_type === "flight_arrival" || c.place?.sub_type === "flight_departure") && !isTravelLeg(c);
const noteTitle = (c: DayWithCards["cards"][number]) => {
  const t = (c.details as Record<string, unknown> | null)?.title;
  return typeof t === "string" && t.trim() ? t.trim() : null;
};

/** A name longer than this takes two lines at the size it is drawn. */
const TITLE_ONE_LINE = 21;
const TITLE_LINE_H = 34;

export function pictureLayout(n: number, titleLines: 1 | 2 = 1): { rowH: number; density: PictureDensity; height: number } {
  // A second line of name comes out of the rows, not out of the top, where
  // the close and send buttons sit over the picture on screen.
  const extra = (titleLines - 1) * TITLE_LINE_H;
  const rowH = Math.max(ROW_MIN, Math.min(ROW_MAX, Math.floor((LIST_H - extra) / Math.max(1, n))));
  const density: PictureDensity = n <= 7 ? "big" : n > 13 ? "tight" : "normal";
  const height = Math.max(PICTURE_H, TOP_MIN + HEAD_H + extra + n * rowH + BOTTOM_PAD);
  return { rowH, density, height };
}

export function tripPicture(trip: Trip, daysIn: DayWithCards[]): TripPictureModel {
  const days = [...daysIn].sort((a, b) => a.date.localeCompare(b.date)).map((d) => ({ ...d, cards: live(d) }));
  const titleLines = trip.title.trim().length > TITLE_ONE_LINE ? 2 : 1;
  const { rowH, density, height } = pictureLayout(days.length, titleLines);
  const nameMax = density === "big" ? 26 : density === "tight" ? 30 : 28;

  const lastDate = days[days.length - 1]?.date ?? trip.end_date ?? "";
  const runs = stayRuns(days as unknown as StayDay[], lastDate);

  // A day with nothing on it between getting on the ship and getting off is a day at sea.
  const boardDate = days.find((d) => d.cards.some((c) => cruiseRole(c) === "board"))?.date ?? null;
  const offDate = [...days].reverse().find((d) => d.cards.some((c) => cruiseRole(c) === "disembark"))?.date ?? null;

  const rows = days.map((day, i): PictureRow => {
    const first = i === 0;
    const last = i === days.length - 1;
    const atSea = !day.cards.length && !!boardDate && day.date > boardDate && (!offDate || day.date < offDate);

    const raw = day.theme?.trim()
      || autoDayTitle(day, first, last)
      || day.cards.map(noteTitle).find(Boolean)
      || (atSea ? "Day at sea" : "");

    const flightCard = timeFirst(day.cards.filter(isFlight))[0];
    const flight = flightCard?.start_time ? formatTimeValue(flightCard.start_time) : null;

    const runIndex = runs.findIndex((r) => r.checkIn === day.date);
    const boardCard = day.cards.find((c) => cruiseRole(c) === "board");
    const stay = runIndex >= 0 ? runs[runIndex].title : boardCard ? shipName(boardCard) : null;

    const trainMove = runIndex > 0 && day.cards.some((c) => isTravelLeg(c) && readMode(c.details) === "train");
    const marker: PictureMarker = flightCard ? "plane" : trainMove ? "train" : day.cards.length ? "dot" : "empty";

    return {
      date: day.date,
      weekday: weekdayOf(day.date),
      day: parts(day.date).d,
      name: raw ? shortName(raw, nameMax) : "",
      flight,
      stay,
      marker,
    };
  });

  return {
    title: trip.title.trim(),
    range: pictureRange(trip.start_date ?? days[0]?.date, trip.end_date ?? lastDate),
    rows,
    rowH,
    density,
    titleLines,
    width: PICTURE_W,
    height,
  };
}
