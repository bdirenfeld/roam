import { describe, it, expect } from "vitest";
import { clock, judge, openTill } from "./judge";
import type { Hit, Period } from "./hits";
import type { Ask } from "./ask";

const p = (day: number, a: number, b: number): Period => ({ open: { day, hour: a, minute: 0 }, close: { day: b > 24 ? (day + 1) % 7 : day, hour: b % 24, minute: b >= 24 ? 0 : 30 } });
const evenings = [0, 1, 2, 3, 4, 5, 6].map((d) => p(d, 19, 22));
const hit = (name: string, over: Partial<Hit> = {}): Hit => ({ placeId: name, name, kind: "Restaurant", primary: "restaurant", types: ["restaurant"], lat: 0, lng: 0, address: "", rating: 4.5, reviews: 200, blurb: null, hours: null, periods: evenings, website: null, maps: null, facts: {}, ...over });
const ask = (over: Partial<Ask> = {}): Ask => ({ text: "x", facts: [], date: null, hour: null, strict: false, near: null, nearMe: false, stay: null, events: false, ideas: false, dayTrip: false, ...over });
const opts = { kids: false, day: "2027-08-24", away: () => "2 km", q: "restaurant" };

describe("open then?", () => {
  it("says until when, past midnight and round the week's end too", () => {
    expect(openTill(evenings, 2, 19.5)).toBe("10:30 PM");
    expect(openTill(evenings, 2, 15)).toBe(false);
    expect(openTill([p(6, 20, 26)], 0, 1)).toBe("2 AM");
    expect(openTill([p(5, 12, 24)].map((x) => ({ ...x, close: { day: 6, hour: 0, minute: 0 } })), 5, 23)).toBe("midnight");
    expect(openTill([{ open: { day: 0, hour: 0, minute: 0 } }], 3, 4)).toBe("all day");
    expect(openTill(null, 3, 4)).toBeNull();
    expect(openTill([p(2, 9, 12)], 3, null)).toBe(false);
  });
  it("tells the time plainly", () => { expect([clock(720), clock(0), clock(1350), clock(1530)]).toEqual(["12 PM", "midnight", "10:30 PM", "1:30 AM"]); });
});

describe("does it answer the question?", () => {
  it("says what it costs, when Google knows", () => {
    expect(judge([hit("A", { price: 3 }), hit("B")], ask(), opts).rows.map((r) => r.sub)).toEqual(["★ 4.5 · $$$ · 2 km", "★ 4.5 · 2 km"]);
  });
  it("leads with what fits and says what does not", () => {
    const { head, rows } = judge([hit("No word"), hit("Terrace", { facts: { outdoorSeating: true } }), hit("Inside", { facts: { outdoorSeating: false } })], ask({ facts: ["outdoorSeating"] }), opts);
    expect(head).toBeNull();
    expect(rows.map((r) => [r.hit.name, r.why, r.miss])).toEqual([["Terrace", "Outdoor tables", ""], ["No word", "Restaurant", "outdoor tables not listed"], ["Inside", "Restaurant", "no outdoor tables"]]);
  });
  it("owns up when nothing has it all", () => {
    const { head, rows } = judge([hit("Menu", { facts: { menuForChildren: true } }), hit("Late", { periods: [0, 1, 2, 3, 4, 5, 6].map((d) => p(d, 19, 26)) })], ask({ facts: ["menuForChildren"], hour: 23.25, strict: true }), opts);
    expect(head).toBe("Nothing fits all of it. These come closest:");
    expect(rows.map((r) => `${r.why} | ${r.miss}`)).toEqual(["Kids’ menu | closed by then", "Open till 2 AM | kids’ menu not listed"]);
    // Not a park that never shuts.
    const park = hit("Park", { primary: "park", types: ["park"], kind: "Park", periods: [{ open: { day: 0, hour: 0, minute: 0 } }] });
    expect(judge([park, hit("Menu")], ask({ facts: ["menuForChildren"], hour: 23.25, strict: true }), opts).rows.map((r) => r.hit.name)).toEqual(["Menu"]);
  });
  it("a shop people rate 2.0 does not come first", () => {
    expect(judge([hit("Bad", { rating: 2 }), hit("Good")], ask(), opts).rows.map((r) => r.hit.name)).toEqual(["Good", "Bad"]);
  });
  it("puts near before far when Google does not", () => {
    const km: Record<string, number> = { Far: 12, Near: 2 };
    expect(judge([hit("Far"), hit("Near")], ask(), { ...opts, far: (h) => km[h.name] }).rows.map((r) => r.hit.name)).toEqual(["Near", "Far"]);
  });
  it("leaves out places shut that day, unless little else is open", () => {
    const shut = hit("Shut", { periods: evenings.filter((x) => x.open.day !== 2) });
    const tue = ask({ date: "2027-08-31", hour: 19.5 });
    const names = (h: Hit[]) => judge(h, tue, opts).rows.map((r) => r.hit.name);
    expect(names([shut, hit("A"), hit("B"), hit("C")])).toEqual(["A", "B", "C"]);
    expect(names([shut, hit("A")])).toEqual(["A", "Shut"]);
    expect(judge([hit("A")], tue, opts).rows[0].why).toBe("Open Tue till 10:30 PM");
  });
  it("with children along, a kids' menu goes first, and only for food", () => {
    const { rows } = judge([hit("Plain"), hit("Kids", { facts: { menuForChildren: true } }), hit("Third"), hit("Museum", { primary: "museum", types: ["museum"], kind: "Museum", facts: { goodForChildren: true } })], ask(), { ...opts, kids: true });
    expect(rows.map((r) => `${r.hit.name}: ${r.why}`)).toEqual(["Kids: Kids’ menu", "Plain: Restaurant", "Third: Restaurant", "Museum: Museum"]);
    // Nor does the café in a list of supermarkets come first for having one.
    const shop = (n: string) => hit(n, { primary: "supermarket", types: ["supermarket"], kind: "Supermarket" });
    expect(judge([shop("Coop"), shop("Lidl"), hit("Autogrill", { facts: { menuForChildren: true } })], ask(), { ...opts, kids: true, q: "supermarket" }).rows[0].hit.name).toBe("Coop");
  });
  it("no pet shop on a rainy day, but one when you ask for it", () => {
    const pet = hit("Aquarium", { primary: "pet_store", types: ["pet_store"], kind: "Pet store" });
    expect(judge([pet, hit("Zoo")], ask(), { ...opts, q: "indoor activities for kids" }).rows.map((r) => r.hit.name)).toEqual(["Zoo"]);
    expect(judge([pet], ask(), { ...opts, q: "pet shop" }).rows).toHaveLength(1);
  });
});
