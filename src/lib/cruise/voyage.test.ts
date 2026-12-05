import { describe, it, expect } from "vitest";
import { cruiseRole, morningOf, placeLabels, routeArrows, routeView, shipName, voyageOf } from "./voyage";

// His dad's Silver Spirit cruise as it is in Roam (5 Dec 2026), trimmed to what the cards read.
const pl = (title: string, sub_type: string, lat: number, lng: number) => ({ title, sub_type, type: sub_type === "port" || sub_type === "transit" || sub_type === "flight_arrival" ? "logistics" : "activity", lat, lng });
const dates = ["2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07", "2027-01-08", "2027-01-09", "2027-01-10", "2027-01-11", "2027-01-12", "2027-01-13", "2027-01-14", "2027-01-15"];
const days = dates.map((date) => ({ id: "d" + date.slice(8), date }));
const card = (id: string, day: string, start: string | null, end: string | null, place: ReturnType<typeof pl>, details: Record<string, unknown> = {}) =>
  ({ id, day_id: "d" + day, start_time: start, end_time: end, place, details }) as never;
const TERMINAL = pl("Bridgetown cruise terminal", "transit", 13.1008, -59.6281);
const board = card("board", "04", "18:30:00", null, TERMINAL, { title: "Board Silver Spirit", cruise_line: "Silversea", confirmation: "703929-26", sails_at: "23:00" });
const off = card("off", "15", "07:00:00", null, TERMINAL, { title: "Disembark Silver Spirit" });
const port = (id: string, day: string, title: string, lat: number, lng: number, a = "08:00:00", b = "18:00:00") => card(id, day, a, b, pl(title, "port", lat, lng));
const cards = [
  board, off,
  port("p5", "05", "Castries", 14.01, -60.99, "09:00:00", "19:00:00"), port("p6", "06", "Fort-de-France", 14.6, -61.07), port("p7", "07", "Saint John's", 17.12, -61.85),
  port("p9", "09", "Oranjestad", 12.52, -70.03, "08:00:00", "19:00:00"), port("p10", "10", "Willemstad", 12.1, -68.93, "08:00:00", "22:00:00"), port("p11", "11", "Kralendijk", 12.15, -68.27),
  port("p13", "13", "Canouan", 12.71, -61.33), port("p14", "14", "Port Elizabeth", 13.0, -61.24),
  card("tour", "15", "08:00:00", "11:00:00", pl("Farewell Barbados (Tour & Airport Transfer)", "guided", 13.09, -59.61)),
  card("fly", "15", "16:00:00", "20:50:00", pl("Toronto Pearson International Airport", "flight_arrival", 43.68, -79.63), { origin_airport: "BGI", arriving_at: "YYZ", flight_number: "AC1467", departure_time: "16:00", arrival_time: "20:50" }),
  card("town", "15", null, null, pl("Bridgetown", "self_directed", 13.09, -59.61)),
];

describe("which card is the cruise's boarding or getting-off card", () => {
  it("reads the title, never a port of call", () => {
    expect(cruiseRole(board)).toBe("board");
    expect(cruiseRole(off)).toBe("disembark");
    expect(cruiseRole(cards[2])).toBeNull();
    expect(cruiseRole(card("x", "05", null, null, pl("Boardwalk Café", "restaurant", 0, 0)))).toBeNull();
    expect(shipName(board)).toBe("Silver Spirit");
  });
});

describe("the voyage at a glance (boarding card)", () => {
  const v = voyageOf(board, days, cards);
  it("board, sails, all aboard marked usual, nights, ports and sea days", () => {
    expect(v).toMatchObject({ ship: "Silver Spirit", line: "Silversea", confirmation: "703929-26", boardDate: "2027-01-04", boardTime: "18:30", sails: "23:00", allAboard: "22:30", allAboardUsual: true, offDate: "2027-01-15", offTime: "07:00", nights: 11, ports: 8, seaDays: 2, roundTrip: true });
  });
  it("one strip square per day, in port or at sea", () => {
    expect(v.days.map((d) => `${d.date.slice(8)}${d.kind[0]}`)).toEqual(["04b", "05p", "06p", "07p", "08s", "09p", "10p", "11p", "12s", "13p", "14p", "15o"]);
    expect(v.days[1].name).toBe("Castries");
  });
  it("the route starts and ends at Bridgetown and calls at every port in order", () => {
    expect(v.stops.map((s) => s.name)).toEqual(["Bridgetown", "Castries", "Fort-de-France", "Saint John's", "Oranjestad", "Willemstad", "Kralendijk", "Canouan", "Port Elizabeth", "Bridgetown"]);
  });
  it("no ship time is invented: without sails_at there is no all aboard", () => {
    const b2 = card("b2", "04", "18:30:00", null, TERMINAL, { title: "Board Silver Spirit" });
    expect(voyageOf(b2, days, [b2, off])).toMatchObject({ sails: null, allAboard: null });
  });
});

describe("the getting-off morning", () => {
  it("bags, docks, off (usually), the tour, then the flight with the spare time", () => {
    const m = morningOf(off, days, cards);
    expect(m.map((x) => [x.kind, x.time, x.title])).toEqual([
      ["night", null, "Bags outside your suite"],
      ["ship", "07:00", "Ship docks"],
      ["plan", null, "Off the ship"],
      ["plan", "08:00", "Farewell Barbados (Tour & Airport Transfer)"],
      ["flight", "16:00", "Flight AC1467 to YYZ"],
    ]);
    expect(m[2].sub).toBe("Leave with your 8:00 AM tour"); // not "off by [set time]" over an 8:00 tour
    expect(m[3].sub).toBe("Until 11:00 AM"); // one clock style on the card, never "Until 13:30"
    expect(m[4].spare).toBe("5 h spare before it leaves");
  });
  it("a time he set for getting off replaces the usual one", () => {
    const set = { ...(off as object), details: { title: "Disembark Silver Spirit", off_by: "08:30" } } as never;
    expect(morningOf(set, days, cards)[2]).toMatchObject({ time: "08:30", sub: null });
  });
});

describe("the little route map", () => {
  it("fits every stop inside the map's box, on a real Mercator map", () => {
    const v = voyageOf(board, days, cards);
    const view = routeView(v.stops, 335, 170)!;
    for (const p of view.pts) { expect(p.x).toBeGreaterThanOrEqual(20); expect(p.x).toBeLessThanOrEqual(315); expect(p.y).toBeGreaterThanOrEqual(20); expect(p.y).toBeLessThanOrEqual(150); }
    // Bridgetown (13.1N, 59.6W) sits east of Oranjestad (12.5N, 70.0W) and the zoom fits the Caribbean.
    const at = (n: string) => view.pts.find((p) => p.name === n)!;
    expect(at("Bridgetown").x).toBeGreaterThan(at("Oranjestad").x);
    expect(view.zoom).toBeGreaterThan(3); expect(view.zoom).toBeLessThan(6);
  });
  it("puts labels clear of each other and of the route's line", () => {
    const pts = [{ x: 20, y: 50, name: "A" }, { x: 120, y: 50, name: "B" }];
    // A's first choice (right of its dot) lies across the line to B: it goes elsewhere.
    const l = placeLabels(pts, 200, 100, 6, 12, pts)[0]!;
    expect(l.anchor === "start" && l.y === 54).toBe(false);
    const v = voyageOf(board, days, cards);
    const view = routeView(v.stops, 335, 170)!;
    expect(placeLabels(view.pts.slice(0, -1), 335, 170, 6, 12, view.pts).filter(Boolean).length).toBeGreaterThanOrEqual(7);
  });
});

describe("arrows on the route, the way the ship sails", () => {
  it("one per leg long enough, at its middle, pointing from one stop to the next", () => {
    expect(routeArrows([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 105, y: 100 }])).toEqual([{ x: 50, y: 0, deg: 0 }, { x: 100, y: 50, deg: 90 }]);
  });
});
