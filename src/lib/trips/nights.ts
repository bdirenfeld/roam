/**
 * Where everyone sleeps, night by night, and the flight dates that decide it
 * (13 Dec 2026, a demo red-eye: YYZ → LHR leaving Sat 13 Mar in the evening and
 * landing Sun 14 Mar in the morning, hotel from the 14th). The connector gave the
 * flight as "18:30–06:30" with no dates, the trip started on the 13th with no
 * stay that night, and nothing said why. The traveller asked why the hotel
 * wasn't the 13th.
 *
 * - flightTimes: both ends of a flight with their own date, time and clock,
 *   "Departs Sat Mar 13, 6:30pm YYZ → Arrives Sun Mar 14, 6:30am LHR (+1 day)".
 *   Worked out from what every flight card already holds (lib/flights/pass), so
 *   cards saved before this read the same way with nothing rewritten.
 * - flightDateCheck: add_flight / update_card refuse an arrival date the clocks
 *   contradict, and an overnight flight whose times cannot be placed on a day.
 * - nightCheck: each night of the trip is a stay, the ship, or a night in
 *   transit (a flight in the air that night); anything else is a gap. Plus two
 *   stays on one night, and a hotel paid for on a night spent on a plane.
 *
 * Pure: the connector and the day view both read it.
 */
import { flightPass, isPassFlight } from "@/lib/flights/pass";
import { airportCode, airportZone, flightLength } from "@/lib/flights/airportZones";
import { stayRuns, writtenCheckOut, isHotel, addDays, type StayCard, type StayRun } from "@/lib/stays/stayRuns";
import { cruiseDayIds } from "@/lib/plan/cruiseDays";

export interface NightCard {
  id: string;
  /** The date of the day the card is on; null for a card on the map. */
  date: string | null;
  start_time: string | null;
  end_time: string | null;
  place_id?: string | null;
  status?: string | null;
  details?: Record<string, unknown> | null;
  place?: { title?: string | null; sub_type?: string | null } | null;
}

export interface FlightTimes {
  card_id: string;
  from: string;
  to: string;
  depart_date: string;
  depart_time: string;
  depart_tz: string | null;
  arrive_date: string;
  arrive_time: string;
  arrive_tz: string | null;
  /** Calendar days between leaving and landing, each on its own airport's clock. */
  days_later: number;
  label: string;
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 86_400_000);
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MO = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Sat Mar 13". */
export function dayLabel(iso: string): string {
  const d = new Date(iso + "T12:00:00Z");
  return `${WD[d.getUTCDay()]} ${MO[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

/** "18:30" → "6:30pm". */
export function clockLabel(t: string): string {
  const m = toMin(t), h = Math.floor(m / 60), mm = m % 60;
  return `${h % 12 || 12}:${String(mm).padStart(2, "0")}${h < 12 ? "am" : "pm"}`;
}

/** Both ends of a flight card on the day it sits on, or null for a card that is not a flight with two airports and two times. */
export function flightTimes(card: NightCard): FlightTimes | null {
  if (!card.date || !isPassFlight(card.details, card.place?.sub_type)) return null;
  const v = flightPass({ details: card.details, start_time: card.start_time, end_time: card.end_time, place: card.place ? { sub_type: card.place.sub_type ?? null } : null }, card.date);
  if (!v.departs || !v.arrives || !v.departDate || !v.arriveDate) return null;
  const from = v.from.code ?? v.from.raw, to = v.to.code ?? v.to.raw;
  // An arrival date saved with the card wins only where the clocks can't say (an airport Roam has no zone for).
  const saved = (card.details as { arrival_date?: unknown } | null)?.arrival_date;
  const arriveDate = !airportZone(v.from.code) || !airportZone(v.to.code) ? (typeof saved === "string" && ISO.test(saved) && saved >= v.departDate ? saved : v.arriveDate) : v.arriveDate;
  const later = daysBetween(v.departDate, arriveDate);
  const dep = v.departs.slice(0, 5), arr = v.arrives.slice(0, 5);
  return {
    card_id: card.id, from, to,
    depart_date: v.departDate, depart_time: dep, depart_tz: airportZone(v.from.code),
    arrive_date: arriveDate, arrive_time: arr, arrive_tz: airportZone(v.to.code),
    days_later: later,
    label: `Departs ${dayLabel(v.departDate)}, ${clockLabel(dep)} ${from} → Arrives ${dayLabel(arriveDate)}, ${clockLabel(arr)} ${to}${later > 0 ? ` (+${later} day${later > 1 ? "s" : ""})` : ""}`,
  };
}

/**
 * What add_flight and update_card check before saving a flight. `error` refuses
 * the write; `arrive_date` is what to store. Where both airports' clocks are
 * known the landing date is worked out, so a given arrive_date or overnight that
 * disagrees is an error. Where one isn't, a landing time earlier than the takeoff
 * needs arrive_date or overnight: true to say it is the next day.
 */
export function flightDateCheck(a: { date: string; from: string; to: string; depart: string; arrive: string; arrive_date?: string | null; overnight?: boolean | null }): { arrive_date: string; days_later: number; error?: string; note?: string } {
  const fc = airportCode(a.from) ?? a.from.toUpperCase(), tc = airportCode(a.to) ?? a.to.toUpperCase();
  const len = flightLength(fc, tc, a.date, toMin(a.depart), toMin(a.arrive));
  const said = a.arrive_date && ISO.test(a.arrive_date) ? a.arrive_date : null;
  const where = `${fc} ${clockLabel(a.depart)} → ${tc} ${clockLabel(a.arrive)}`;
  if (said && said < a.date) return { arrive_date: a.date, days_later: 0, error: `arrive_date ${said} is before the departure date ${a.date}.` };
  if (len) {
    const later = daysBetween(a.date, len.landsOn);
    if (said && said !== len.landsOn) return { arrive_date: len.landsOn, days_later: later, error: `arrive_date ${said} doesn't fit: ${where} leaving ${dayLabel(a.date)} lands ${dayLabel(len.landsOn)} by the airports' own clocks. Check the times, or give the date it lands.` };
    if (a.overnight === true && later === 0) return { arrive_date: len.landsOn, days_later: 0, error: `overnight is set, but ${where} leaving ${dayLabel(a.date)} lands the same day. Check the times.` };
    return { arrive_date: len.landsOn, days_later: later, ...(later > 0 && !said && a.overnight !== true ? { note: `Lands ${dayLabel(len.landsOn)} (+${later} day${later > 1 ? "s" : ""}): the night of ${dayLabel(a.date)} is a night in transit.` } : {}) };
  }
  // No clock for one of the airports: the dates have to come from the caller.
  if (said) return { arrive_date: said, days_later: daysBetween(a.date, said) };
  const crosses = toMin(a.arrive) <= toMin(a.depart);
  if (crosses && a.overnight !== true) return { arrive_date: addDays(a.date, 1), days_later: 1, error: `${where} lands before it leaves, so it lands on a later day. Give arrive_date (the date it lands, YYYY-MM-DD), or overnight: true if it lands the next day.` };
  if (crosses) return { arrive_date: addDays(a.date, 1), days_later: 1 };
  if (a.overnight === true) return { arrive_date: addDays(a.date, 1), days_later: 1, error: `overnight is set, but ${where} lands after it leaves. Give arrive_date if it lands on a later day.` };
  return { arrive_date: a.date, days_later: 0 };
}

export type Night =
  | { date: string; kind: "stay"; stay: string }
  | { date: string; kind: "cruise" }
  | { date: string; kind: "transit"; label: "Night in transit"; flight: string; card_id: string; lands: string }
  | { date: string; kind: "none" };

/** Nights as ranges: "the night of Sat Mar 13", "the nights of Sat Mar 13 to Mon Mar 15 (3 nights)". */
function nightsPhrase(dates: string[]): string {
  return dates.length === 1 ? `the night of ${dayLabel(dates[0])}` : `the nights of ${dayLabel(dates[0])} to ${dayLabel(dates[dates.length - 1])} (${dates.length} nights)`;
}

/**
 * Every night of the trip, from the first day to the night before the last.
 * `days` with an optional theme (a day named "Day at sea" is on the ship).
 */
export function nightCheck(trip: { start_date: string; end_date: string }, days: { date: string; theme?: string | null }[], cards: NightCard[]): { nights: Night[]; flights: FlightTimes[]; warnings: string[] } {
  const placed = cards.filter((c) => c.date);
  const stayDays = days.map((d) => ({ date: d.date, cards: placed.filter((c) => c.date === d.date) as StayCard[] }));
  const runs: StayRun[] = stayRuns(stayDays, trip.end_date);
  const ship = cruiseDayIds(days.map((d) => ({ id: d.date, date: d.date, theme: d.theme ?? null })), placed.map((c) => ({ day_id: c.date, details: c.details ?? {}, place: c.place ?? null })) as unknown as Parameters<typeof cruiseDayIds>[1]);
  const shipDates = Array.from(ship).sort();
  const flights = placed.map(flightTimes).filter((f): f is FlightTimes => !!f);

  const nights: Night[] = [];
  const warnings: string[] = [];
  const clash: string[] = [];
  for (let d = trip.start_date; d < trip.end_date; d = addDays(d, 1)) {
    const stay = runs.find((r) => r.checkIn <= d && d < r.checkOut);
    const air = flights.find((f) => f.depart_date <= d && d < f.arrive_date);
    const onShip = ship.has(d) && d < shipDates[shipDates.length - 1];
    if (stay && air) clash.push(`${stay.title} is booked for the night of ${dayLabel(d)}, but the ${air.from} → ${air.to} flight is in the air that night (${air.label}). Check in on ${dayLabel(air.arrive_date)} instead, unless they really keep the room.`);
    if (stay) nights.push({ date: d, kind: "stay", stay: stay.title });
    else if (onShip) nights.push({ date: d, kind: "cruise" });
    else if (air) nights.push({ date: d, kind: "transit", label: "Night in transit", flight: air.label, card_id: air.card_id, lands: `${air.to} ${dayLabel(air.arrive_date)}, ${clockLabel(air.arrive_time)}` });
    else nights.push({ date: d, kind: "none" });
  }

  const empty = nights.filter((n) => n.kind === "none").map((n) => n.date);
  if (empty.length && !runs.length && !shipDates.length) {
    warnings.push(`No stays on this trip yet: ${nightsPhrase(empty)} ${empty.length === 1 ? "has" : "have"} nowhere to sleep. Add a stay for each night (add_stay), or the flight if they spend a night in the air.`);
  } else if (empty.length) {
    // Consecutive nights read as one range.
    const ranges: string[][] = [];
    for (const d of empty) { const last = ranges[ranges.length - 1]; if (last && addDays(last[last.length - 1], 1) === d) last.push(d); else ranges.push([d]); }
    for (const r of ranges) {
      // The trip starts before anyone leaves: the first flight goes the morning after the gap.
      const leaves = r[0] === trip.start_date ? flights.find((f) => f.depart_date === addDays(r[r.length - 1], 1)) : undefined;
      const first = r[0] === trip.start_date ? " (the trip's first night)" : "";
      warnings.push(`No stay for ${nightsPhrase(r)}${first}: add a stay, or the flight if they are in the air that night${leaves ? `, or start the trip on ${dayLabel(leaves.depart_date)}, the day the ${leaves.from} → ${leaves.to} flight leaves` : ""}.`);
    }
  }
  warnings.push(...clash);

  // Two stays on one night: the check-out written on the card, against the next stay's check-in.
  const hotels = placed.filter((c) => isHotel(c as StayCard)).sort((p, q) => p.date!.localeCompare(q.date!));
  for (let i = 0; i < hotels.length; i++) {
    const a = hotels[i], out = writtenCheckOut(a.details, a.date!);
    if (!out) continue;
    for (const b of hotels.slice(i + 1)) {
      if (b.place_id === a.place_id || b.date! >= out) continue;
      warnings.push(`Two stays on the night of ${dayLabel(b.date!)}: ${a.place?.title ?? "a stay"} (to ${dayLabel(out)}) and ${b.place?.title ?? "a stay"} (from ${dayLabel(b.date!)}). Change one's dates (update_card check_out_date).`);
    }
  }
  // A flight that lands after the trip's last day, or leaves before its first.
  for (const f of flights) {
    if (f.arrive_date > trip.end_date && f.depart_date < trip.end_date) warnings.push(`The ${f.from} → ${f.to} flight lands ${dayLabel(f.arrive_date)}, after the trip's last day (${dayLabel(trip.end_date)}).`);
  }
  return { nights, flights, warnings };
}
