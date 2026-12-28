import { describe, it, expect } from "vitest";
import { person, snap, trip } from "@/components/admin/fixture";
import { buildModel } from "./model";
import { attrsFor, choicesFor, pickedOn, tripShows, type TripPicks } from "./tripFilter";

const TODAY = "2026-12-24";
const all = buildModel(snap([person()], [
  trip({ id: "rome", place: "Rome, Italy", start: "2027-01-07", end: "2027-01-09", days: 3, filled: 3, party: 1, flight: true, stay: false }),
  trip({ id: "ship", place: "Bridgetown, Barbados", start: "2027-03-26", end: "2027-03-30", days: 5, filled: 2, party: 2, flight: false, stay: false, ship: true }),
  trip({ id: "late", place: "Oslo, Norway", start: "2027-03-27", end: "2027-03-30", days: 4, filled: 0, party: 6, flight: false, stay: true }),
  trip({ id: "over", place: "Rome, Italy", start: "2026-11-01", end: "2026-11-03", days: 3, filled: 0, party: null, flight: false, stay: false }),
]), TODAY, []).trips;
const ids = (list: string, p: TripPicks) => all.filter((t) => tripShows(t, list, p, TODAY)).map((t) => t.id).sort();

describe("the filters on Trips", () => {
  it("narrow by each one, and by several together", () => {
    expect(ids("Upcoming", { Leaves: "Next 2 weeks" })).toEqual(["rome"]);
    expect(ids("Upcoming", { Leaves: "Next 3 months" })).toEqual(["rome", "ship"]);
    expect(ids("Upcoming", { Leaves: "Later" })).toEqual(["late"]);
    expect(ids("Upcoming", { Missing: "Flights" })).toEqual(["late", "ship"]);
    expect(ids("Upcoming", { "Days planned": "Some" })).toEqual(["ship"]);
    expect(ids("Upcoming", { Travellers: "4 or more" })).toEqual(["late"]);
    expect(ids("All", { Country: "Italy" })).toEqual(["over", "rome"]);
    expect(ids("All", { Country: "Italy", "Days planned": "None" })).toEqual(["over"]);
  });
  it("a cruise has its place to stay, and a trip that's over is missing nothing", () => {
    expect(ids("All", { Missing: "Place to stay" })).toEqual(["rome"]);
    expect(ids("All", { Missing: "Flights" })).toEqual(["late", "ship"]);
  });
  it("one that means nothing on a list is not offered there, not counted, and hides nothing", () => {
    expect(attrsFor("Past")).toEqual(["Country", "Days planned", "Travellers"]);
    const p = { Leaves: "Later", Missing: "Flights", Country: "Italy" };
    expect([pickedOn("Past", p), pickedOn("Upcoming", p)]).toEqual([1, 3]);
    expect(ids("Past", p)).toEqual(["over"]);
  });
  it("offers only what is on the list, and keeps a choice already made", () => {
    const of = (list: string, p: TripPicks = {}) => Object.fromEntries(choicesFor(all, list, p, TODAY).map((c) => [c.a, c.of]));
    expect(of("Past")).toEqual({ Country: ["Italy"], "Days planned": ["None"] });
    expect(of("Upcoming").Travellers).toEqual(["1", "2", "4 or more"]);
    expect(of("Past", { Country: "Norway" }).Country).toEqual(["Italy", "Norway"]);
  });
});
