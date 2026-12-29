import { describe, expect, it } from "vitest";
import { swipeTo } from "./swipeNav";

const TABS = ["Dashboard", "People", "Trips", "Messages", "Money"];
const row = (on: string) => ["Needs help", "Upcoming", "Past", "All"].map((k) => ({ k, on: k === on }));

describe("swiping between the admin's menus", () => {
  it("moves along the second row first", () => {
    expect(swipeTo(1, "Trips", TABS, row("Upcoming"))).toEqual({ list: "Past" });
    expect(swipeTo(-1, "Trips", TABS, row("Upcoming"))).toEqual({ list: "Needs help" });
  });
  it("at an end of the row, carries on to the next tab", () => {
    expect(swipeTo(1, "Trips", TABS, row("All"))).toEqual({ tab: "Messages" });
    expect(swipeTo(-1, "Trips", TABS, row("Needs help"))).toEqual({ tab: "People" });
  });
  it("a screen with no second row goes straight to the next tab", () => {
    expect(swipeTo(1, "Dashboard", TABS, [])).toEqual({ tab: "People" });
    expect(swipeTo(-1, "Money", TABS, [])).toEqual({ tab: "Messages" });
  });
  it("stops at the first and last tab", () => {
    expect(swipeTo(-1, "Dashboard", TABS, [])).toBeNull();
    expect(swipeTo(1, "Money", TABS, [])).toBeNull();
  });
  it("a row with nothing showing counts as no row", () => {
    expect(swipeTo(1, "People", TABS, row("Somewhere else"))).toEqual({ tab: "Trips" });
  });
});
