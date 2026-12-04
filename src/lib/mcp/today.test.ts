import { describe, it, expect } from "vitest";
import { addDays, clip, dayOut, pickTrip, type TodayCard, type TodayDay } from "./today";

// Google's hours shape. Day 0 = Sunday; 2027-07-01 is a Thursday.
const p = (d: number) => ({ open: { day: d, time: "0900" }, close: { day: d, time: "1700" } });
const SHUT_THURSDAYS = { periods: [0, 1, 2, 3, 5, 6].map(p) };

let n = 0;
const card = (dayId: string | null, start: string | null, title: string, extra: Partial<TodayCard> = {}): TodayCard => ({
  id: `c${++n}`, day_id: dayId, status: "in_itinerary", start_time: start, end_time: null, position: 0, confirmed: null, details: {},
  place: { title, type: "attraction", sub_type: "museum", address: null },
  ...extra,
});

const THU: TodayDay = { id: "d1", date: "2027-07-01", day_number: 3, theme: "Museums" };
const FRI: TodayDay = { id: "d2", date: "2027-07-02", day_number: 4, theme: null };

describe("get_today's day", () => {
  it("lists the plan in the day screen's order with what the AI needs to say", () => {
    const out = dayOut("today", THU, [
      card("d1", "13:00:00", "Lunch"),
      card("d1", "10:00:00", "Uffizi", { confirmed: true, details: { confirmation: "UF-123" }, place: { title: "Uffizi", type: "attraction", sub_type: "museum", address: "Piazzale degli Uffizi" } }),
      card("d1", null, "Saved only", { status: "interested" }),
      card("d2", "09:00:00", "Not today"),
    ], [], "2027-07-09", { high_c: 31, low_c: 19, rain_chance: 10 });
    expect(out).toEqual({
      date: "2027-07-01", day: 3, title: "Museums", weather: { high_c: 31, low_c: 19, rain_chance: 10 },
      plan: [
        expect.objectContaining({ time: "10:00", title: "Uffizi", address: "Piazzale degli Uffizi", booked: true, confirmation: "UF-123" }),
        expect.objectContaining({ time: "13:00", title: "Lunch", booked: false }),
      ],
      heads_up: [],
    });
  });

  it("says what is worth saying: closed that day, a flight, checking out and in, rain, the last day", () => {
    const stay = card("d0", "15:00:00", "Villa Rosa", { details: { check_out: "2027-07-01" }, place: { title: "Villa Rosa", type: "logistics", sub_type: "hotel", address: null } });
    const out = dayOut("tomorrow", THU, [
      card("d1", "11:00:00", "Bargello", { place: { title: "Bargello", type: "attraction", sub_type: "museum", address: null, hours: SHUT_THURSDAYS } }),
      card("d1", "18:00:00", "Flight", {
        end_time: "21:10:00",
        details: { departure_time: "18:00", origin_airport: "FLR", arriving_at: "LHR", airline: "BA", flight_number: "BA603" },
        place: { title: "London Heathrow", type: "logistics", sub_type: "flight_arrival", address: null },
      }),
      card("d1", "16:00:00", "Hotel Savoy", { details: { check_out: "2027-07-03" }, place: { title: "Hotel Savoy", type: "logistics", sub_type: "hotel", address: null } }),
    ], [stay], "2027-07-01", { high_c: 22, low_c: 15, rain_chance: 70 });
    expect(out!.heads_up).toEqual([
      "BA BA603 FLR → LHR, departs 18:00 tomorrow.",
      "Check out of Villa Rosa tomorrow.",
      "Check in to Hotel Savoy tomorrow from 16:00.",
      "Bargello (11:00): Google's hours say Closed on Thursday. Hours can change with the season; check before you go.",
      "Rain likely tomorrow (70%).",
      "Tomorrow is the last day of the trip.",
    ]);
    // The flight reads at its landing time in the plan, as on the day screen.
    expect(out!.plan.find((x) => x.title === "London Heathrow")?.time).toBe("21:10");
  });

  it("is null for a day the trip doesn't have", () => {
    expect(dayOut("tomorrow", null, [], [], "2027-07-09", null)).toBeNull();
    expect(dayOut("today", FRI, [], [], "2027-07-09", null)!.plan).toEqual([]);
  });
});

describe("pickTrip", () => {
  const trips = [
    { id: "past", start_date: "2027-01-01", end_date: "2027-01-10" },
    { id: "now", start_date: "2027-06-28", end_date: "2027-07-09" },
    { id: "later", start_date: "2027-09-01", end_date: "2027-09-05" },
    { id: "soon", start_date: "2027-08-01", end_date: "2027-08-05" },
  ];
  it("takes the trip that is on, else the next to start, else nothing", () => {
    expect(pickTrip(trips, "2027-07-01")).toEqual({ trip: trips[1], underway: true });
    expect(pickTrip(trips, "2027-07-20")).toEqual({ trip: trips[3], underway: false });
    expect(pickTrip(trips, "2027-12-01")).toBeNull();
  });
  it("addDays crosses months", () => {
    expect(addDays("2027-06-30", 1)).toBe("2027-07-01");
  });
});

describe("clip", () => {
  it("keeps short notes, cuts long ones at a sentence, else at a word, never mid-word", () => {
    expect(clip("Short note.", 400)).toBe("Short note.");
    expect(clip("Two-day summit. Attendance is mandatory for all sessions and the badge pickup.", 26)).toBe("Two-day summit.");
    expect(clip("Bring passports for the Colosseum entry and water", 30)).toBe("Bring passports for the…");
  });
});
