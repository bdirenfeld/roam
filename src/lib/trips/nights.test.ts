import { describe, it, expect } from "vitest";
import { flightTimes, flightDateCheck, nightCheck, dayLabel, clockLabel, type NightCard } from "./nights";

// The demo that prompted this (13 Dec 2026): YYZ → LHR leaving Sat 13 Mar 2027 at 6:30pm,
// landing Sun 14 Mar at 6:30am London time; the hotel from the 14th.
const redEye: NightCard = {
  id: "f1", date: "2027-03-13", start_time: "18:30:00", end_time: "06:30:00", place_id: "p-lhr", status: "in_itinerary",
  details: { origin_airport: "YYZ", arriving_at: "LHR", departure_time: "18:30", arrival_time: "06:30", departure_date: "2027-03-13", arrival_date: "2027-03-14" },
  place: { title: "Heathrow Airport", sub_type: "flight_arrival" },
};
const hotel = (id: string, date: string, out: string, title = "The Hoxton"): NightCard => ({
  id, date, start_time: "15:00:00", end_time: null, place_id: `p-${title}`, status: "in_itinerary", details: { check_out: out }, place: { title, sub_type: "hotel" },
});
const trip = { start_date: "2027-03-13", end_date: "2027-03-17" };
const days = ["2027-03-13", "2027-03-14", "2027-03-15", "2027-03-16", "2027-03-17"].map((date) => ({ date }));

describe("flightTimes: both ends of a flight, each with its date and clock", () => {
  it("reads the red-eye as leaving Saturday and landing Sunday, +1 day", () => {
    const f = flightTimes(redEye)!;
    expect(f).toMatchObject({ depart_date: "2027-03-13", depart_time: "18:30", depart_tz: "America/Toronto", arrive_date: "2027-03-14", arrive_time: "06:30", arrive_tz: "Europe/London", days_later: 1 });
    expect(f.label).toBe("Departs Sat Mar 13, 6:30pm YYZ → Arrives Sun Mar 14, 6:30am LHR (+1 day)");
  });
  it("without its dates the same card reads as kept on the day it lands (Rome AC890, entered by hand)", () => {
    const old = { ...(redEye.details as Record<string, unknown>) };
    delete old.departure_date; delete old.arrival_date;
    const f = flightTimes({ ...redEye, details: old })!;
    expect(f).toMatchObject({ depart_date: "2027-03-12", arrive_date: "2027-03-13" });
  });
  it("a flight home across the date line lands the same calendar day it leaves", () => {
    // Japan 2028 (30 Nov 2026, the connector): HND 4:50pm → YYZ 3:55pm, the same Saturday.
    const f = flightTimes({ ...redEye, date: "2028-04-15", start_time: "16:50:00", end_time: "15:55:00", details: { origin_airport: "HND", arriving_at: "YYZ", departure_time: "16:50", departure_date: "2028-04-15" } })!;
    expect(f).toMatchObject({ depart_date: "2028-04-15", arrive_date: "2028-04-15", days_later: 0 });
  });
  it("a same-day flight has no +1", () => {
    const f = flightTimes({ ...redEye, start_time: "08:15:00", end_time: "14:25:00", details: { origin_airport: "YYZ", arriving_at: "BGI", departure_time: "08:15" } })!;
    expect(f.days_later).toBe(0);
    expect(f.label).toBe("Departs Sat Mar 13, 8:15am YYZ → Arrives Sat Mar 13, 2:25pm BGI");
  });
  it("a card saved before today (no dates stored) still gets the next day", () => {
    // Japan, 30 Nov 2026: 1:00 PM Toronto → 4:35 PM Tokyo lands the next day though 4:35 is after 1:00.
    const f = flightTimes({ ...redEye, date: "2026-12-20", start_time: "13:00:00", end_time: "16:35:00", details: { origin_airport: "YYZ", arriving_at: "HND", departure_time: "13:00" } })!;
    expect(f.arrive_date).toBe("2026-12-21");
    expect(f.label).toContain("(+1 day)");
  });
  it("is null for a card that is not a two-airport flight", () => {
    expect(flightTimes(hotel("h", "2027-03-14", "2027-03-17"))).toBeNull();
    expect(flightTimes({ ...redEye, date: null })).toBeNull();
  });
});

describe("flightDateCheck: add_flight and update_card", () => {
  const base = { date: "2027-03-13", from: "YYZ", to: "LHR", depart: "18:30", arrive: "06:30" };
  it("works out the landing date and says it is a night in transit", () => {
    const r = flightDateCheck(base);
    expect(r).toMatchObject({ arrive_date: "2027-03-14", days_later: 1 });
    expect(r.error).toBeUndefined();
    expect(r.note).toMatch(/night of Sat Mar 13 is a night in transit/);
  });
  it("needs no note when the caller already said overnight or the date", () => {
    expect(flightDateCheck({ ...base, overnight: true }).note).toBeUndefined();
    expect(flightDateCheck({ ...base, arrive_date: "2027-03-14" }).note).toBeUndefined();
  });
  it("refuses an arrival date the clocks contradict", () => {
    expect(flightDateCheck({ ...base, arrive_date: "2027-03-13" }).error).toMatch(/lands Sun Mar 14/);
    expect(flightDateCheck({ ...base, arrive_date: "2027-03-12" }).error).toMatch(/before the departure date/);
  });
  it("refuses overnight on a flight that lands the same day", () => {
    expect(flightDateCheck({ ...base, to: "BGI", depart: "08:15", arrive: "14:25", overnight: true }).error).toMatch(/lands the same day/);
  });
  it("an airport with no known clock: times that cross midnight need the date", () => {
    const odd = { date: "2027-03-13", from: "ZZZ", to: "QQQ", depart: "22:00", arrive: "05:00" };
    expect(flightDateCheck(odd).error).toMatch(/Give arrive_date/);
    expect(flightDateCheck({ ...odd, overnight: true })).toMatchObject({ arrive_date: "2027-03-14", days_later: 1 });
    expect(flightDateCheck({ ...odd, arrive_date: "2027-03-15" })).toMatchObject({ arrive_date: "2027-03-15", days_later: 2 });
    expect(flightDateCheck({ ...odd, depart: "09:00", arrive: "11:00" })).toMatchObject({ arrive_date: "2027-03-13", days_later: 0 });
  });
});

describe("nightCheck: every night is a stay, the ship, or a night in transit", () => {
  it("the red-eye's first night is a night in transit, not a gap", () => {
    const r = nightCheck(trip, days, [redEye, hotel("h", "2027-03-14", "2027-03-17")]);
    expect(r.nights[0]).toMatchObject({ date: "2027-03-13", kind: "transit", label: "Night in transit", lands: "LHR Sun Mar 14, 6:30am" });
    expect(r.nights.slice(1).every((n) => n.kind === "stay")).toBe(true);
    expect(r.warnings).toEqual([]);
  });
  it("the same trip without the flight warns about the first night", () => {
    const r = nightCheck(trip, days, [hotel("h", "2027-03-14", "2027-03-17")]);
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings[0]).toMatch(/^No stay for the night of Sat Mar 13 \(the trip's first night\)/);
  });
  it("a trip that starts the day before a same-day flight suggests starting it on the flight's day", () => {
    const morning = { ...redEye, date: "2027-03-14", start_time: "08:00:00", end_time: "10:00:00", details: { origin_airport: "YYZ", arriving_at: "YUL", departure_time: "08:00" } };
    const r = nightCheck(trip, days, [morning, hotel("h", "2027-03-14", "2027-03-17")]);
    expect(r.warnings[0]).toMatch(/start the trip on Sun Mar 14, the day the YYZ → YUL flight leaves/);
  });
  it("a hotel booked on a night spent on the plane is a mismatch", () => {
    const r = nightCheck(trip, days, [redEye, hotel("h", "2027-03-13", "2027-03-17")]);
    expect(r.warnings.some((w) => /The Hoxton is booked for the night of Sat Mar 13, but the YYZ → LHR flight is in the air/.test(w))).toBe(true);
  });
  it("gaps in the middle read as one range, and two stays on a night are named", () => {
    const r = nightCheck({ start_date: "2027-03-13", end_date: "2027-03-20" }, [...days, { date: "2027-03-18" }, { date: "2027-03-19" }, { date: "2027-03-20" }], [
      redEye, hotel("a", "2027-03-14", "2027-03-16", "The Hoxton"), hotel("b", "2027-03-18", "2027-03-20", "Claridge's"), hotel("c", "2027-03-19", "2027-03-20", "The Ned"),
    ]);
    expect(r.warnings).toContain("No stay for the nights of Tue Mar 16 to Wed Mar 17 (2 nights): add a stay, or the flight if they are in the air that night.");
    expect(r.warnings.some((w) => w.startsWith("Two stays on the night of Fri Mar 19: Claridge's"))).toBe(true);
  });
  it("a trip with no stays at all says so once", () => {
    const r = nightCheck(trip, days, []);
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings[0]).toMatch(/^No stays on this trip yet: the nights of Sat Mar 13 to Tue Mar 16 \(4 nights\)/);
  });
  it("nights on a cruise are not gaps", () => {
    const ship = (id: string, date: string, title: string): NightCard => ({ id, date, start_time: "17:00:00", end_time: null, details: { title }, place: { title: "Port of Southampton", sub_type: "port" } });
    const r = nightCheck({ start_date: "2027-03-14", end_date: "2027-03-17" }, days.slice(1), [ship("b", "2027-03-14", "Board Silver Spirit"), ship("x", "2027-03-17", "Disembark Silver Spirit")]);
    expect(r.nights.every((n) => n.kind === "cruise")).toBe(true);
    expect(r.warnings).toEqual([]);
  });
});

describe("labels", () => {
  it("speak the way the request reads", () => {
    expect(dayLabel("2027-03-13")).toBe("Sat Mar 13");
    expect(clockLabel("00:05")).toBe("12:05am");
    expect(clockLabel("12:00")).toBe("12:00pm");
  });
});
