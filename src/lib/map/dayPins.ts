// ── One day on the big map (23 Dec 2026) ──────────────────────────────────
// The map opens with every day. Pick one and its stops are numbered in the
// day's own order, the other days' stops fade (as on the computer's week),
// saved places stay as they are, and the bed for that night gets a star.
// Mock: https://claude.ai/artifact/EPA74gXrMe6hrQ6XUcpenL
//
// The rules only; lib/map/dayLook draws them and FullMapClient wires them.

import type { Card, Day } from "@/types/database";
import { agendaOrder } from "@/lib/agendaOrder";
import { isRealPlace } from "@/lib/map/journeyFrame";
import { framePins } from "@/lib/map/framePins";
import { isHotel, stayOn, stayRuns } from "@/lib/stays/stayRuns";

/**
 * stop: on the picked day. home: where they sleep that night, when it is not a
 * stop. other: planned on another day, faded. saved: not planned. hidden: the
 * same place is already drawn as one of the others.
 */
export type DayRole = "stop" | "home" | "other" | "saved" | "hidden";

export interface DayView {
  dayId: string;
  /** Card id → its number, 1 first. */
  numbers: Map<string, number>;
  /** Cards that carry the star: that night's hotel, as a stop or on its own. */
  starred: Set<string>;
  role: (card: Card) => DayRole;
  /** [lng, lat] of everything the day opens framed on. */
  frame: [number, number][];
}

const isFlight = (c: Card) => c.place?.sub_type === "flight_arrival" || c.place?.sub_type === "flight_departure";
const planned = (c: Card) => c.status === "in_itinerary" && !!c.day_id && isRealPlace(c);
const placeOf = (c: Card) => c.place_id ?? c.place?.id ?? c.id;
const at = (c: Card): [number, number] => [c.place!.lng as number, c.place!.lat as number];
const km = (a: [number, number], b: [number, number]) => Math.hypot((a[0] - b[0]) * 111 * Math.cos((a[1] * Math.PI) / 180), (a[1] - b[1]) * 111);

/** The planned stops, less the flight at home: an airport 300 km from the trip is not a place on its map. */
function onTheTrip(cards: Card[]): Card[] {
  const real = cards.filter(isRealPlace);
  const near = new Set(framePins(real.map((c) => ({ id: c.id, lat: c.place!.lat as number, lng: c.place!.lng as number, isFlight: isFlight(c) }))).map((p) => p.id));
  return cards.filter((c) => planned(c) && near.has(c.id));
}

/** The days with something to show. Any other day is grey in the calendar, whatever the filter says. */
export function pickableDays(cards: Card[]): Set<string> {
  return new Set(onTheTrip(cards).map((c) => c.day_id as string));
}

/** A day trip is framed on the day, not on the bed 15 km or more away (as the day's own map does). */
const NEAR_BED_KM = 15;

export function dayView(dayId: string, cards: Card[], days: Day[], tripEnd: string): DayView {
  const stops = cards.filter((c) => planned(c) && c.day_id === dayId).sort(agendaOrder);
  const numbers = new Map(stops.map((c, i) => [c.id, i + 1]));

  // Where you sleep that night: the day page's own rule (lib/stays/stayRuns).
  const hotels = cards.filter((c) => planned(c) && isHotel(c));
  const date = days.find((d) => d.id === dayId)?.date;
  const run = date ? stayOn(stayRuns(days.map((d) => ({ date: d.date, cards: hotels.filter((c) => c.day_id === d.id) })), tripEnd), date) : null;
  const beds = run ? hotels.filter((c) => c.place_id === run.placeId) : [];
  const today = beds.filter((c) => c.day_id === dayId);
  const home = today.length ? null : beds.find((c) => c.id === run!.cardId) ?? beds[0] ?? null;
  const starred = new Set([...today, ...(home ? [home] : [])].map((c) => c.id));

  const here = new Set([...stops, ...(home ? [home] : [])].map(placeOf));
  // One pin a place: a place on two other days would fade twice over.
  const others = new Map<string, string>();
  for (const c of cards) if (planned(c) && c.day_id !== dayId && !here.has(placeOf(c)) && !others.has(placeOf(c))) others.set(placeOf(c), c.id);
  const first = new Set(others.values());

  const role = (c: Card): DayRole => {
    if (numbers.has(c.id)) return "stop";
    if (home && c.id === home.id) return "home";
    if (first.has(c.id)) return "other";
    if (planned(c)) return "hidden";
    return here.has(placeOf(c)) || others.has(placeOf(c)) ? "hidden" : "saved";
  };

  const near = new Set(onTheTrip(cards).map((c) => c.id));
  const kept = stops.filter((c) => near.has(c.id));
  const out = (kept.length ? kept : stops).filter((c) => !starred.has(c.id)).map(at);
  const bed = [...today, ...(home ? [home] : [])].map(at);
  const frame = out.length === 0 ? bed : bed.length && Math.min(...out.map((p) => km(p, bed[0]))) <= NEAR_BED_KM ? [...out, bed[0]] : out;
  return { dayId, numbers, starred, role, frame };
}

/** What a pile of pins says it holds: "4 · 5", and "1 – 3" for a run of three or more. */
export function pileLabel(numbers: number[]): string {
  const n = [...numbers].sort((a, b) => a - b);
  const run = n.every((v, k) => k === 0 || v === n[k - 1] + 1);
  return n.length > 2 && run ? `${n[0]} – ${n[n.length - 1]}` : n.join(" · ");
}

export interface Box { left: number; top: number; right: number; bottom: number; width: number; height: number }

/**
 * Room to leave when a day is framed, so its stops land beside or above the
 * open calendar, clear of the search and the buttons. Never more than the map
 * has: Mapbox gives up on a frame whose padding does not fit.
 */
export function dayPadding(map: Box, calendar: Box | null): { top: number; bottom: number; left: number; right: number } {
  const wide = map.width > map.height;
  const pad = {
    top: wide && map.height < 500 ? 70 : 84,
    bottom: 110,
    left: 45,
    right: 66,
  };
  if (wide && map.height < 500) pad.bottom = 60;
  if (calendar && calendar.height > 0) {
    if (wide) pad.left = calendar.right - map.left + 30;
    else pad.bottom = map.bottom - calendar.top + 14;
  }
  const fit = (a: "left" | "top", b: "right" | "bottom", size: number) => {
    const over = pad[a] + pad[b] - (size - 60);
    if (over > 0) { const k = Math.max(0, size - 60) / (pad[a] + pad[b]); pad[a] *= k; pad[b] *= k; }
  };
  fit("left", "right", map.width);
  fit("top", "bottom", map.height);
  return pad;
}
