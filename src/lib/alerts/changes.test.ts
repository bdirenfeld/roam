import { describe, it, expect } from "vitest";
import { inRange, isNews, newsOf, nextState, placesOf, sourceFor, type State } from "./changes";
import type { Advisory } from "./feeds";

const T = "2026-12-24", a = (level: number, regional = 0, raising = false, source: "ca" | "us" = "ca"): Advisory => ({ source, country: "MX", level, regional, raising, link: "https://travel.gc.ca/destinations/mexico" });
const from = (...x: Advisory[]) => x.reduce<State | undefined>((s, n, i) => nextState(s, n, `2026-12-${20 + i}`), undefined)!;
const said = (s: State) => newsOf(s).map((n) => `${n.on} ${n.before} → ${n.after}`);

describe("what counts as news", () => {
  it("the first look is only written down, however bad", () => { expect(newsOf(from(a(4, 1, true)))).toEqual([]); });
  it("a level going up is, once, and staying there isn't again", () => {
    const up = ["2026-12-21 Exercise normal security precautions → Avoid non-essential travel"];
    expect(said(from(a(1), a(3)))).toEqual(up);
    expect(said(from(a(1), a(3), a(3)))).toEqual(up);
  });
  it("a level coming down takes it back, and brings no regional news with it", () => {
    expect(said(from(a(1), a(3), a(2)))).toEqual([]);
    expect(said(from(a(4), a(2, 1)))).toEqual([]);
  });
  it("a regional advisory added or raised is; edited or removed isn't", () => {
    expect(said(from(a(2), a(2, 1)))).toEqual(["2026-12-21 No regional advisory → Regional advisory"]);
    expect(said(from(a(2, 1), a(2, 1, true), a(2, 1, true)))).toEqual(["2026-12-21 Regional advisory → Regional advisory raised"]);
    expect(said(from(a(2, 1), a(2, 1)))).toEqual([]);
    expect(said(from(a(2), a(2, 1), a(2)))).toEqual([]);
    expect(said(from(a(2, 3, false, "us"), a(2, 4, false, "us")))).toEqual(["2026-12-21 Reconsider Travel in some areas → Do Not Travel in some areas"]);
  });
  it("each rise has its own key", () => { expect(newsOf(from(a(1), a(2)))[0].key).not.toBe(newsOf(from(a(1), a(1), a(2)))[0].key); });
});
describe("whose news", () => {
  it("Americans by passport, then home; everyone else Canada", () => {
    const s = (passport: string, country: string) => sourceFor({ passport, country });
    expect([s("United States", "Canada"), s("", "United States"), s("Canada", "United States"), s("", ""), s("United Kingdom", "")]).toEqual(["us", "us", "ca", "ca", "ca"]);
  });
  it("every country on the trip but their own", () => {
    expect(placesOf("Rome, Italy", ["1 Rue X, Paris, France", null, "Toronto, ON M5V, Canada"], "CA").sort()).toEqual(["FR", "IT"]);
    expect(placesOf("Atlanta, Georgia", ["1 Peach St, Atlanta, GA 30303, USA"], "CA")).toEqual(["US"]);
    expect(placesOf("Tbilisi, Georgia", ["1 X St, Tbilisi, Georgia"], "CA")).toEqual(["GE"]);
    expect(placesOf("Tuscany", [], "CA")).toEqual([]);
  });
  it("under way or leaving within 90 days, and planned before it happened", () => {
    expect([["2026-12-01", "2026-12-24"], ["2027-03-24", "2027-04-01"], ["2027-03-25", "2027-04-01"], ["2026-12-01", "2026-12-23"]].map(([start, end]) => inRange({ start, end }, T))).toEqual([true, true, false, false]);
    const n = newsOf(from(a(1), a(3)))[0];
    expect([isNews(n, "2026-12-01", T), isNews(n, "2026-12-22", T), isNews(n, "2026-12-01", "2027-04-01")]).toEqual([true, false, false]);
  });
});
