import { describe, expect, it } from "vitest";
import { readPlace, tabMove, withPlace, type Place } from "./place";

const place: Place = { tab: "People", list: "Plan", trips: "Upcoming", some: { name: "Stuck at Plan", ids: ["a", "b"], step: "Plan" }, over: { p: "a" }, back: true, from: "Dashboard", depth: 1 };

describe("the admin's place in the browser's history", () => {
  it("comes back out as it went in, beside what was already kept there", () => {
    const state = withPlace({ __NA: true, tree: ["x"] }, place);
    expect(state.__NA).toBe(true);
    expect(state.tree).toEqual(["x"]);
    expect(readPlace(state)).toEqual(place);
  });

  it("reads nothing from an entry that holds no place, or a broken one", () => {
    expect(readPlace(null)).toBeNull();
    expect(readPlace({ __NA: true })).toBeNull();
    expect(readPlace({ roamAdmin: "list" })).toBeNull();
    expect(readPlace({ roamAdmin: { tab: "Nowhere", list: "Everyone", trips: "Upcoming" } })).toBeNull();
    expect(readPlace({ roamAdmin: { tab: "Trips", list: 4, trips: "Upcoming" } })).toBeNull();
  });

  it("drops the parts it can't trust and keeps the rest", () => {
    const p = readPlace({ roamAdmin: { tab: "Trips", list: "Everyone", trips: "Past", some: { name: 3 }, over: {}, back: "yes", from: "Elsewhere", depth: -2 } });
    expect(p).toEqual({ tab: "Trips", list: "Everyone", trips: "Past", some: null, over: null, back: false, from: null, depth: 0 });
  });
});

describe("a tap on a tab", () => {
  it("does nothing new on the tab already showing", () => expect(tabMove("People", "Dashboard", "People")).toBe("stay"));
  it("goes back when it is the tab underneath, so two tabs never pile up", () => expect(tabMove("People", "Dashboard", "Dashboard")).toBe("back"));
  it("is a new step otherwise", () => {
    expect(tabMove("People", "Dashboard", "Trips")).toBe("push");
    expect(tabMove("Dashboard", null, "Money")).toBe("push");
  });
});
