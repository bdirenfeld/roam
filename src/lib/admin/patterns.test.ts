import { describe, expect, it } from "vitest";
import { cohorts, did, errorGroups, inCommon, timeIn, usage, weekOf } from "./patterns";

const ch = (at: string, action = "create", o: object = {}) => ({ trip: "t", action, source: "app", at, status: "in_itinerary", d1: "x", ...o });
const p = (o: object = {}) => ({ in: true, active: ["2026-12-01", "2026-12-09"], ai: false, errors: 0, source: "ig", trips: [{ planned: 3, saved: 1, worked: ["2026-12-01", "2026-12-09"] }], joined: "2026-12-01", paid: false, ...o }) as never;

describe("did", () => {
  it("adds up one person's sittings, and says when they last changed anything", () => {
    const d = did([ch("2026-12-01T10:00:00Z"), ch("2026-12-01T10:06:00Z", "remove"), ch("2026-12-03T10:00:00Z", "create", { source: "mcp" }), ch("2026-12-03T10:01:00Z", "create", { status: "interested", d1: null, source: "mcp" })]);
    expect(d).toEqual({ sittings: 2, minutes: 7, added: 2, saved: 1, moved: 0, changed: 0, removed: 1, by_their_ai: 1, last_change: "2026-12-03T10:01:00.000Z" });
    expect(did([])).toMatchObject({ sittings: 0, last_change: null });
  });
});

describe("inCommon", () => {
  it("counts how many share each thing, and nothing about activity when it couldn't be read", () => {
    const quiet = did([]), busy = did([ch("2026-12-01T10:00:00Z")]), saver = did([ch("2026-12-01T10:00:00Z", "create", { status: "interested", d1: null })]);
    const c = inCommon([{ p: p(), did: busy }, { p: p({ in: false, active: [], trips: [], source: undefined }), did: quiet }, { p: p({ ai: true, errors: 2 }), did: saver }]);
    expect(c).toEqual({ people: 3, never_signed_in: 1, used_roam_one_day_or_less: 1, no_trip: 1, connected_an_ai: 1, hit_an_error_in_30_days: 1, changed_nothing_in_60_days: 1, added_a_stop: 1, only_saved_places: 1, removed_more_than_they_added: 0, came_from: { ig: 2, "not recorded": 1 } });
    expect(inCommon([{ p: p(), did: null }])).toMatchObject({ changed_nothing_in_60_days: 0, added_a_stop: 0 });
  });
});

describe("cohorts", () => {
  it("weeks start on Monday", () => {
    expect([weekOf("2026-12-29"), weekOf("2026-12-28"), weekOf("2026-12-27")]).toEqual(["2026-12-28", "2026-12-28", "2026-12-21"]);
  });
  it("each week's sign-ups and how far they got, newest first; a week too new has no came-back number", () => {
    const c = cohorts([
      p({ joined: "2026-12-01" }), p({ joined: "2026-12-02", in: false, active: [], trips: [] }), p({ joined: "2026-12-04", paid: true, active: ["2026-12-04"], trips: [{ planned: 0, saved: 0, worked: [] }] }),
      p({ joined: "2026-12-28", active: ["2026-12-28"] }), p({ joined: "2026-06-01" }),
    ], "2026-12-29", 6);
    expect(c).toEqual([
      { week_of: "2026-12-28", signed_up: 1, signed_in: 1, made_a_trip: 1, planned_something: 1, planned_on_two_days: 1, came_back_a_week_later: null, paid: 0 },
      { week_of: "2026-11-30", signed_up: 3, signed_in: 2, made_a_trip: 2, planned_something: 1, planned_on_two_days: 1, came_back_a_week_later: 1, paid: 1 },
    ]);
  });
});

describe("errorGroups", () => {
  it("one error under different numbers is one group; the one that hit most people comes first", () => {
    const e = (user: string, at: string, message: string, screen = "/trips/…/map") => ({ user, at, message, screen });
    const g = errorGroups([e("a", "2026-12-01", "ChunkLoadError: Loading chunk 12 failed."), e("b", "2026-12-03", "ChunkLoadError: Loading chunk 4821 failed.", "/trips"), e("a", "2026-12-02", "ChunkLoadError: Loading chunk 7 failed."), e("a", "2026-12-04", "TypeError: x is undefined\n at y"), e("a", "2026-12-05", "TypeError: x is undefined\n at z")]);
    expect(g.map((x) => [x.error, x.times, x.people, x.first, x.last])).toEqual([["ChunkLoadError: Loading chunk 12 failed.", 3, 2, "2026-12-01", "2026-12-03"], ["TypeError: x is undefined\n at y", 2, 1, "2026-12-04", "2026-12-05"]]);
    expect(g[0].screens).toEqual([{ screen: "/trips/…/map", times: 2 }, { screen: "/trips", times: 1 }]);
    expect(errorGroups([])).toEqual([]);
  });
});

describe("visits", () => {
  const v = (user: string, from: string, mins: number, screens: Record<string, number> = {}) => ({ user, from, to: new Date(Date.parse(from) + mins * 60000).toISOString(), screens });
  it("timeIn adds up one person's visits", () => {
    expect(timeIn([v("a", "2026-12-29T10:00:00Z", 12), v("a", "2026-12-29T15:00:00Z", 3)])).toEqual({ visits: 2, minutes: 15, longest_minutes: 12 });
    expect(timeIn([])).toEqual({ visits: 0, minutes: 0, longest_minutes: 0 });
  });
  it("usage says how long visits are and which screens people open", () => {
    const u = usage([v("a", "2026-12-29T10:00:00Z", 12, { day: 3, map: 1 }), v("a", "2026-12-29T15:00:00Z", 0, { day: 1 }), v("b", "2026-12-29T16:00:00Z", 4, { map: 2 })]);
    expect(u).toMatchObject({ visits: 3, people: 2, minutes: 16, typical_visit_minutes: 4, visits_under_a_minute: 1, visits_per_person: 1.5 });
    expect(u.screens).toEqual([{ screen: "day", visits_that_opened_it: 2, people_who_opened_it: 1, times_opened: 4 }, { screen: "map", visits_that_opened_it: 2, people_who_opened_it: 2, times_opened: 3 }]);
  });
});
