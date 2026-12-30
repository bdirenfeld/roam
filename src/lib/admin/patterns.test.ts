import { describe, expect, it } from "vitest";
import { cohorts, did, inCommon, weekOf } from "./patterns";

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
