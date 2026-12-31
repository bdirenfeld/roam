import { describe, expect, it } from "vitest";
import { PEOPLE_SORT, TRIPS_SORT, ariaSort, arrow, nextSort, sortBy } from "./sortRows";
import { buildModel } from "./model";
import { madeUp, person, snap, trip } from "@/components/admin/fixture";

const T = "2026-12-24";
const m = buildModel(snap([
  { ...person({ id: "a", name: "Cy", email: "cy@example.com", active: ["2026-12-01"] }), lives: { city: "Toronto", region: "Ontario", country: "Canada", address: "", passport: "" } },
  { ...person({ id: "b", name: "ana", email: null, active: [T] }), lives: { city: "Austin", region: "Texas", country: "United States", address: "", passport: "" } },
  person({ id: "c", name: "Bo", email: "bo@example.com", active: ["2026-12-10"] }),
], [trip({ id: "t1", owner: "a", title: "Rome", start: "2027-06-01", end: "2027-06-08", party: 2 }), trip({ id: "t2", owner: "c", title: "athens", start: "2027-03-01", end: "2027-03-05", party: 5 }), trip({ id: "t3", owner: "b", title: "Kyoto", start: null, end: null, party: null })]), T, []);
const names = (rows: { label: string }[]) => rows.map((p) => p.label);
const titles = (rows: { name: string }[]) => rows.map((t) => t.name);

describe("sorting the admin's tables by a column (31 Dec 2026)", () => {
  it("with no column chosen the list keeps its own order", () => {
    expect(sortBy(m.people, PEOPLE_SORT, null, T)).toBe(m.people);
  });

  it("a name sorts A to Z whatever its capitals, and flips", () => {
    expect(names(sortBy(m.people, PEOPLE_SORT, { col: 0, dir: "up" }, T))).toEqual(["ana", "Bo", "Cy"]);
    expect(names(sortBy(m.people, PEOPLE_SORT, { col: 0, dir: "down" }, T))).toEqual(["Cy", "Bo", "ana"]);
  });

  it("a row with nothing in the column goes last, both ways", () => {
    expect(names(sortBy(m.people, PEOPLE_SORT, { col: 1, dir: "up" }, T)).pop()).toBe("ana");
    expect(names(sortBy(m.people, PEOPLE_SORT, { col: 1, dir: "down" }, T)).pop()).toBe("ana");
    expect(names(sortBy(m.people, PEOPLE_SORT, { col: 5, dir: "up" }, T))).toEqual(["ana", "Cy", "Bo"]);
    expect(titles(sortBy(m.trips, TRIPS_SORT, { col: 1, dir: "down" }, T)).pop()).toBe("Kyoto");
  });

  it("last active sorts by the day, newest first on the first click", () => {
    expect(nextSort(null, 4, PEOPLE_SORT)).toEqual({ col: 4, dir: "down" });
    expect(names(sortBy(m.people, PEOPLE_SORT, { col: 4, dir: "down" }, T))).toEqual(["ana", "Bo", "Cy"]);
  });

  it("trips sort by date, by how many travel (a number, not text) and by name", () => {
    expect(titles(sortBy(m.trips, TRIPS_SORT, { col: 1, dir: "up" }, T))).toEqual(["athens", "Rome", "Kyoto"]);
    expect(titles(sortBy(m.trips, TRIPS_SORT, { col: 3, dir: "down" }, T))).toEqual(["athens", "Rome", "Kyoto"]);
    expect(titles(sortBy(m.trips, TRIPS_SORT, { col: 0, dir: "up" }, T))).toEqual(["athens", "Kyoto", "Rome"]);
  });

  it("a second click on the same heading flips it; another heading starts its own way", () => {
    const one = nextSort(null, 0, PEOPLE_SORT), two = nextSort(one, 0, PEOPLE_SORT);
    expect([one, two, nextSort(two, 2, PEOPLE_SORT)]).toEqual([{ col: 0, dir: "up" }, { col: 0, dir: "down" }, { col: 2, dir: "up" }]);
    expect([ariaSort(one, 0), ariaSort(two, 0), ariaSort(one, 1), arrow(one, 0), arrow(two, 0), arrow(one, 1)]).toEqual(["ascending", "descending", "none", " \u2191", " \u2193", ""]);
  });

  it("every column of both tables sorts 600 made-up people and their trips without losing a row", () => {
    const big = buildModel(madeUp(600, T), T, []);
    PEOPLE_SORT.forEach((_, col) => (["up", "down"] as const).forEach((dir) => expect(new Set(sortBy(big.people, PEOPLE_SORT, { col, dir }, T)).size).toBe(big.people.length)));
    TRIPS_SORT.forEach((_, col) => (["up", "down"] as const).forEach((dir) => expect(new Set(sortBy(big.trips, TRIPS_SORT, { col, dir }, T)).size).toBe(big.trips.length)));
    const stages = sortBy(big.people, PEOPLE_SORT, { col: 2, dir: "up" }, T).map((p) => PEOPLE_SORT[2].get(p, T) as number);
    expect(stages).toEqual([...stages].sort((a, b) => a - b));
  });

  it("has a rule for each column the tables draw", () => {
    expect([PEOPLE_SORT.length, TRIPS_SORT.length]).toEqual([8, 6]);
  });
});
