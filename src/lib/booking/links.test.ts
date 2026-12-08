import { describe, it, expect } from "vitest";
import journeys from "./fixtures/journeys.json";
import { checklistRows, type CheckInput } from "./checklist";
import { searchUrl } from "./kayak";
import { toursRow } from "./viator";
import { applyOverrides, bookingLinks, criteriaOut, LinkInputError, linkMode } from "./links";

// Tuscany as it is in the live database on 8 Dec 2026 (trip fa33c1cc…): placeholder flights and van,
// the villa marked Booked, the cut "Land at Pisa" card, a Canadian home at YYZ, ages 43 40 70 70 10 8 5.
const days = ["2027-08-24", "2027-08-25", "2027-08-26", "2027-08-27", "2027-08-28", "2027-08-29", "2027-08-30", "2027-08-31", "2027-09-01", "2027-09-02", "2027-09-03", "2027-09-04", "2027-09-05"].map((date, i) => ({ id: `d${i}`, date }));
const PSA = "Piazzale Corradino D'Ascanio, 1, 56121 Pisa PI, Italy";
const card = (id: string, day: number, start: string, end: string | null, sub: string, title: string, address: string, details: Record<string, unknown>, extra: { confirmed?: boolean; status?: string } = {}) =>
  ({ id, day_id: `d${day}`, place_id: "p-" + id, status: extra.status ?? "in_itinerary", confirmed: extra.confirmed ?? false, start_time: start, end_time: end, details, place: { sub_type: sub, title, address } });
const tuscany: CheckInput = {
  trip: { destination: "Tuscany, Italy", start_date: "2027-08-24", end_date: "2027-09-05", party_size: 7, party_ages: [43, 40, 70, 70, 10, 8, 5], booking_checklist: { stays: "booked" } },
  home: { airport: "YYZ", country: "Canada", passport: "Canada" },
  days,
  cards: [
    card("out", 0, "19:00:00", "11:30:00", "flight_arrival", "YYZ Terminal 1", "YYZ Terminal 1, Mississauga, ON L4W 1S9, Canada", { arriving_at: "PSA", origin_airport: "YYZ" }),
    card("land", 1, "11:30:00", "12:30:00", "flight_arrival", "Pisa International Airport", PSA, { arriving_at: "PSA", origin_airport: "YYZ" }, { status: "cut" }),
    card("van", 1, "12:30:00", null, "car_rental", "Pisa Airport car rental", PSA, { title: "Pick up rental van", drop_off: "2027-09-05" }),
    card("villa", 1, "15:00:00", null, "hotel", "Villa Zambaldi", "Via Fonda, 403, 55100 Lucca LU, Italy", { check_out: "2027-09-05" }, { confirmed: true }),
    card("drive", 12, "10:00:00", "10:45:00", "flight_arrival", "Pisa International Airport", PSA, { title: "Villa Zambaldi → Pisa Airport", mode: "drive" }),
    card("back", 12, "10:45:00", null, "car_rental", "Pisa Airport car rental", PSA, { title: "Return the rental van", drop_off: "2027-09-05" }),
    card("home", 12, "13:45:00", "21:30:00", "flight_arrival", "Pisa International Airport", PSA, { title: "Fly home to Toronto", arriving_at: "YYZ", origin_airport: "PSA" }),
  ],
  birthdates: [],
  airports: null,
};

describe("get_booking_links for Tuscany (the acceptance test, 8 Dec 2026)", () => {
  const out = bookingLinks(checklistRows(tuscany), toursRow(tuscany));

  it("flights: YYZ → PSA, 24 Aug to 5 Sep, four adults and children 10, 8 and 5, on Canada's Kayak", () => {
    expect(out.flights).toMatchObject({ provider: "kayak", mode: "production", status: "open" });
    expect(out.flights!.url).toBe("https://www.ca.kayak.com/flights/YYZ-PSA/2027-08-24/2027-09-05/4adults/children-10-8-5?sort=bestflight_a");
    expect(out.flights!.criteria).toMatchObject({ from: "YYZ", to: ["PSA"], depart_date: "2027-08-24", return_date: "2027-09-05", travellers: 7, adults: 4, child_ages: [10, 8, 5] });
  });

  it("car: Pisa airport on 25 Aug (the day the red-eye lands, two hours after 11:30) to 5 Sep, seven seats", () => {
    expect(out.cars!.url).toBe("https://www.ca.kayak.com/cars/PSA/2027-08-25-14h/2027-09-05-10h?sort=rank_a&fs=carcapacity=pas_7_X");
    expect(out.cars!.criteria).toMatchObject({ pickup: "PSA", pickup_date: "2027-08-25", pickup_time: "14:00", dropoff: "PSA", dropoff_date: "2027-09-05", dropoff_time: "10:00", seats: 7, seat_filter: "7 to 9 seats", two_cars_needed: false, automatic_only: false });
    expect(out.cars).toMatchObject({ provider: "kayak", mode: "production", status: "open" });
  });

  it("hotels: the villa is booked, so the link is there but the status says booked", () => {
    expect(out.hotels).toMatchObject({ provider: "kayak", mode: "production", status: "booked" });
    expect(out.hotels!.url).toMatch(/^https:\/\/www\.ca\.kayak\.com\/hotels\/[^/]+\/2027-08-2\d\/2027-09-05\/4adults\/3children-10-8-5\/2rooms$/);
    expect(out.hotels!.criteria).toMatchObject({ adults: 4, child_ages: [10, 8, 5], rooms: 2 });
  });

  it("tours: Viator's real search for the destination, Roam's partner tag kept", () => {
    expect(out.tours).toMatchObject({ provider: "viator", mode: "production", criteria: { place: "Tuscany" } });
    expect(out.tours!.url).toContain("pid=P00335507");
  });

  it("no prices anywhere: links and criteria only", () => {
    expect(JSON.stringify(out)).not.toMatch(/price|amount|total|"cost"/i);
  });
});

describe("the Bookings screen and the connector open the same search", () => {
  const all = journeys as unknown as (CheckInput & { title: string })[];
  for (const j of [...all, { ...tuscany, title: "Tuscany today" }]) {
    it(`${j.title}: every row's url is its search url when open, and searchUrl of its criteria`, () => {
      for (const r of checklistRows({ ...j, cards: j.cards ?? [], days: j.days ?? [], birthdates: j.birthdates ?? [], airports: j.airports ?? ["PSA"] })) {
        expect(r.search.url).toBe(searchUrl(r.search.criteria, r.search.site));
        if (r.state === "open") expect(r.url).toBe(r.search.url); else expect(r.url).toBeNull();
        expect(applyOverrides(r.search, {}).url).toBe(r.search.url);
        expect(linkMode(r.search.url)).toBe("production");
      }
    });
  }
});

describe("overrides change only their part of the search", () => {
  const rows = checklistRows(tuscany);
  it("flights from Hamilton to Florence and Pisa on other dates", () => {
    const f = bookingLinks(rows, null, { from: "yhm", to: "FLR,PSA", depart_date: "2027-08-20", return_date: "2027-09-01" }).flights!;
    expect(f.url).toBe("https://www.ca.kayak.com/flights/YHM-FLR,PSA/2027-08-20/2027-09-01/4adults/children-10-8-5?sort=bestflight_a");
  });
  it("a car from Florence's town centre for five seats", () => {
    const c = bookingLinks(rows, null, { pickup: "Firenze", pickup_date: "2027-08-26", dropoff_date: "2027-09-04", min_seats: 5 }).cars!;
    expect(c.url).toBe("https://www.ca.kayak.com/cars/Florence/2027-08-26-14h/2027-09-04-10h?sort=rank_a&fs=carcapacity=pas_5_6");
    expect(c.criteria).toMatchObject({ pickup: "Florence", seats: 5 });
  });
  it("car overrides leave flights alone, and the reverse", () => {
    const base = bookingLinks(rows, null);
    const o = bookingLinks(rows, null, { min_seats: 9, depart_date: "2027-08-23" });
    expect(o.hotels!.url).toBe(base.hotels!.url);
    expect(o.flights!.url).not.toBe(base.flights!.url);
    expect(o.cars!.url).toBe(base.cars!.url); // 7 and 9 seats are both Kayak's 7+ filter
  });
  it("refuses a town as an airport, a bad date and silly seats", () => {
    expect(() => bookingLinks(rows, null, { from: "Toronto" })).toThrow(LinkInputError);
    expect(() => bookingLinks(rows, null, { depart_date: "24/08/2027" })).toThrow(LinkInputError);
    expect(() => bookingLinks(rows, null, { min_seats: 0 })).toThrow(LinkInputError);
  });
});

describe("linkMode reads what the link really is", () => {
  it("KAYAK's test clickouts are sandbox; the public sites and Viator are production", () => {
    expect(linkMode("https://sandbox-clickout.kayak.com/r/abc")).toBe("sandbox");
    expect(linkMode("https://www.ca.kayak.com/flights/YYZ-PSA/2027-08-24/2027-09-05/2adults")).toBe("production");
    expect(linkMode("https://www.kayak.co.uk/cars/LHR/2027-01-01-14h/2027-01-03-10h")).toBe("production");
    expect(linkMode("https://www.viator.com/searchResults/all?text=Rome")).toBe("production");
    expect(linkMode("https://evil.example/kayak.com")).toBe("sandbox");
    expect(linkMode("not a url")).toBe("sandbox");
  });
  it("criteriaOut spells a stay's place back in plain words", () => {
    expect(criteriaOut({ kind: "stays", place: "Lucca", checkIn: "2027-08-25", checkOut: "2027-09-05", party: { adults: 2, children: [] } })).toMatchObject({ place: "Lucca", rooms: 1 });
  });
});
