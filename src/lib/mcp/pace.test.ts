import { describe, it, expect } from "vitest";
import { paceCheck, type PaceCard } from "./pace";

const days = [
  { id: "d1", date: "2027-10-03", day_number: 1 },
  { id: "d2", date: "2027-10-04", day_number: 2 },
  { id: "d3", date: "2027-10-05", day_number: 3 },
  { id: "d4", date: "2027-10-06", day_number: 4, theme: "Day at sea" },
];
const act = (day: string, s: string, e: string | null, type = "activity"): PaceCard => ({ day_id: day, start_time: s, end_time: e, details: {}, place: { type, sub_type: type === "food" ? "restaurant" : "self_directed" } });

describe("pace check: empty half-days and light days (12 Dec 2026)", () => {
  it("flags the empty afternoon on a full morning, and a day with only dinner as light", () => {
    const flags = paceCheck(days, [
      act("d1", "09:00:00", "12:00:00"), act("d1", "10:00:00", "11:30:00"),
      act("d2", "19:00:00", "21:00:00", "food"),
      act("d3", "09:30:00", "12:00:00"), act("d3", "13:30:00", "16:00:00"), act("d3", "16:30:00", "18:00:00"),
    ]);
    expect(flags.map((f) => [f.date, f.empty_half_days, f.light])).toEqual([
      ["2027-10-03", ["afternoon"], false],
      ["2027-10-04", ["morning", "afternoon"], true],
    ]);
    expect(flags[1].note).toBe("nothing planned in the morning or the afternoon; nothing to do");
  });
  it("leaves a travel day and a sea day alone, and ignores the stay's check-in", () => {
    const flight: PaceCard = { day_id: "d1", start_time: "08:00:00", end_time: "15:00:00", details: { origin_airport: "YYZ" }, place: { type: "logistics", sub_type: "flight_arrival" } };
    const stay: PaceCard = { day_id: "d2", start_time: "15:00:00", end_time: null, details: { check_out: "2027-10-06" }, place: { type: "logistics", sub_type: "hotel" } };
    const flags = paceCheck(days, [flight, stay, act("d3", "09:00:00", "17:00:00"), act("d3", "10:00:00", "11:00:00")]);
    expect(flags.map((f) => f.date)).toEqual(["2027-10-04"]);
  });
  it("an event card counts as something to do, and untimed cards are named", () => {
    const ev: PaceCard = { day_id: "d2", start_time: "09:00:00", end_time: "17:00:00", details: { event: { tickets: "booked" } }, place: { type: "activity", sub_type: "event" } };
    const flags = paceCheck(days.slice(0, 2), [act("d1", "09:00:00", "17:00:00"), act("d1", "13:00:00", "14:00:00"), ev, { day_id: "d2", start_time: null, end_time: null, details: {}, place: { type: "food", sub_type: "restaurant" } }]);
    expect(flags).toEqual([]);
    const lone = paceCheck(days.slice(0, 1), [{ day_id: "d1", start_time: null, end_time: null, details: {}, place: { type: "activity", sub_type: "self_directed" } }]);
    expect(lone[0]).toMatchObject({ light: true, untimed: 1, empty_half_days: ["morning", "afternoon"] });
  });
});
