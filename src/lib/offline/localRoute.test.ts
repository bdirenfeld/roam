import { describe, it, expect } from "vitest";
import { localHref, pageMatches, screenOf } from "./localRoute";

/** Which screens open from the phone (20 Dec 2026, phone-first step 2). */
const days = [{ id: "d1", date: "2099-04-01" }, { id: "d2", date: "2099-04-02" }];
const here = (o: object = {}) => ({ origin: "https://roam.test", phone: true, journeys: true, trip: (id: string) => (id === "t" ? { days, hasCard: (c: string) => c === "a" } : undefined), drawable: () => true, ...o });

describe("opening a screen from the phone", () => {
  it("knows its own screens and no others", () => {
    expect(screenOf("/trips")).toEqual({ kind: "journeys" });
    expect(screenOf("/trips/t/days/d1")).toEqual({ kind: "day", tripId: "t", dayId: "d1" });
    expect(screenOf("/trips/t/map/")).toEqual({ kind: "map", tripId: "t" });
    for (const p of ["/", "/profile", "/trips/t", "/trips/new", "/trips/t/settings", "/trips/t/budget", "/journey/x"]) expect(screenOf(p), p).toBeNull();
  });
  it("a trip that is here opens here; one that is not asks the server", () => {
    expect(localHref("/trips/t/days/d2", here())).toBe("/trips/t/days/d2");
    expect(localHref("/trips/t/map?find=1", here())).toBe("/trips/t/map?find=1");
    expect(localHref("/trips/other/map", here())).toBeNull();
    expect(localHref("/trips/t/days/new-day", here())).toBeNull();
    expect(localHref("/trips/t/settings", here())).toBeNull();
    expect(localHref("https://elsewhere.test/trips", here())).toBeNull();
  });
  it("the front doors go where the server would send them", () => {
    expect(localHref("/", here())).toBe("/trips");
    expect(localHref("/trips/t", here())).toBe("/trips/t/days/d1");
    expect(localHref("/trips/t", here({ phone: false }))).toBe("/trips/t/plan");
    expect(localHref("/trips/t/days/d2?card=a", here({ phone: false }))).toBe("/trips/t/plan?card=a&day=d2");
    expect(localHref("/trips/t/days/d2?narrow=1", here({ phone: false }))).toBeNull();
    expect(localHref("/trips/t/plan", here())).toBeNull(); // a phone has no week
  });
  it("waits for the server when the list, the code or the stop asked for is not here yet", () => {
    expect(localHref("/trips", here({ journeys: false }))).toBeNull();
    expect(localHref("/trips/t/map", here({ drawable: (k: string) => k !== "map" }))).toBeNull();
    expect(localHref("/trips/t/map?pin=a", here())).toBe("/trips/t/map?pin=a");
    expect(localHref("/trips/t/map?pin=just-shared", here())).toBeNull();
  });
  it("Next draws the page it holds when that is the one asked for", () => {
    expect(pageMatches(["trips", "t", "days", "d1"], "/trips/t/days/d2")).toBe(true); // the day screen changes day itself
    expect(pageMatches(["trips", "t", "days", "d1"], "/trips/t/map")).toBe(false);
    expect(pageMatches(["trips", "u", "map"], "/trips/t/map")).toBe(false);
    expect(pageMatches(["trips"], "/trips")).toBe(true);
    expect(pageMatches(["world"], "/trips")).toBe(false);
    expect(pageMatches(["trips"], "/profile")).toBe(true);
  });
});
