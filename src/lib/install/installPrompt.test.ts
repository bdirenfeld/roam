import { describe, it, expect } from "vitest";
import { isTripScreen, readState, shouldAsk, iosSafari, LATER_DAYS } from "./installPrompt";

const NOW = Date.parse("2026-11-29T12:00:00Z");
const ask = (path: string, state = {}, standalone = false) => shouldAsk({ path, standalone, state, now: NOW });

describe("when Roam asks to go on the home screen (29 Nov 2026)", () => {
  it("on a trip, a day of it or its plan; not the trip list, a new trip, the map or settings", () => {
    for (const p of ["/trips/abc", "/trips/abc/", "/trips/abc/plan", "/trips/abc/days/d1"]) expect(isTripScreen(p)).toBe(true);
    for (const p of ["/trips", "/trips/new", "/trips/abc/map", "/trips/abc/settings", "/trips/abc/estimate", "/", "/journey/tok", "/profile"]) expect(isTripScreen(p)).toBe(false);
  });
  it("the first landing on a trip asks", () => {
    expect(ask("/trips/abc/days/d1")).toBe(true);
  });
  it("never when Roam is already on the home screen, or after Yes", () => {
    expect(ask("/trips/abc", {}, true)).toBe(false);
    expect(ask("/trips/abc", { done: true })).toBe(false);
  });
  it("Later waits 30 days, then asks again", () => {
    expect(ask("/trips/abc", { later: NOW - 2 * 86400000 })).toBe(false);
    expect(ask("/trips/abc", { later: NOW - (LATER_DAYS - 1) * 86400000 })).toBe(false);
    expect(ask("/trips/abc", { later: NOW - (LATER_DAYS + 1) * 86400000 })).toBe(true);
  });
  it("a broken or old stored value reads as nothing stored", () => {
    expect(readState("{oops")).toEqual({});
    expect(readState(null)).toEqual({});
    expect(readState('{"later":5}')).toEqual({ later: 5 });
  });
  it("iPhone Safari gets the steps; Chrome on iPhone doesn't", () => {
    expect(iosSafari("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1")).toBe(true);
    expect(iosSafari("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1")).toBe(false);
    expect(iosSafari("Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36")).toBe(false);
  });
});
