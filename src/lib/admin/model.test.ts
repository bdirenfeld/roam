import { describe, it, expect } from "vitest";
import { buildModel, change, inList, matches, nextStep, numbers, phaseOf, planStuck, stageOf, stateOf, stripeCut, STOPS, tripInList, awayIn, countryOf } from "./model";
import { madeUp, person, snap, trip } from "@/components/admin/fixture";
import { SAMPLE_TITLE } from "@/lib/sampleTrip/itinerary";

const T = "2026-12-24";
const one = (p = person(), trips = [trip()], o = {}) => buildModel(snap([p], trips, o), T, []).people[0];

describe("who is stuck at planning (Brennan's rule, 24 Dec 2026)", () => {
  it("one day of planning, then two quiet weeks", () => {
    expect(planStuck(trip({ worked: ["2026-12-10"] }), T)).toBe(true);
    expect(planStuck(trip({ worked: ["2026-12-11"] }), T)).toBe(false);
  });
  it("never someone who came back for a second day and leaves later: that was him, on Japan and Tuscany", () => {
    expect(planStuck(trip({ worked: ["2026-05-01", "2026-06-06"], start: "2028-04-01", end: "2028-04-15" }), T)).toBe(false);
  });
  it("leaving within six weeks with fewer than half the days planned, however busy they were", () => {
    expect(planStuck(trip({ filled: 3, worked: ["2026-12-01", "2026-12-16"], start: "2027-02-04", end: "2027-02-08" }), T)).toBe(true);
    // 29 Dec 2026: a cruise six days off with 10 of 12 days planned is ready, not stuck.
    expect(planStuck(trip({ days: 12, filled: 10, worked: ["2026-12-01", "2026-12-16"], start: "2026-12-30", end: "2027-01-10" }), T)).toBe(false);
    expect(planStuck(trip({ days: 12, filled: 6, worked: ["2026-12-01", "2026-12-16"], start: "2026-12-30", end: "2027-01-10" }), T)).toBe(false);
    expect(planStuck(trip({ days: 12, filled: 5, worked: ["2026-12-01", "2026-12-16"], start: "2026-12-30", end: "2027-01-10" }), T)).toBe(true);
    // Worked on within the last week: still planning, not stuck (29 Dec 2026).
    expect(planStuck(trip({ days: 12, filled: 5, worked: ["2026-12-01", "2026-12-18"], start: "2026-12-30", end: "2027-01-10" }), T)).toBe(false);
    expect(planStuck(trip({ days: 12, filled: 5, worked: ["2026-12-01", "2026-12-17"], start: "2026-12-30", end: "2027-01-10" }), T)).toBe(true);
    expect(planStuck(trip({ worked: ["2026-12-01", "2026-12-16"], start: "2027-02-05", end: "2027-02-08" }), T)).toBe(false);
  });
  it("never when every day is filled, while away, or afterwards", () => {
    expect(planStuck(trip({ filled: 8, worked: ["2026-10-01"] }), T)).toBe(false);
    expect(planStuck(trip({ start: "2026-12-20", end: "2026-12-28", worked: ["2026-10-01"] }), T)).toBe(false);
    expect(planStuck(trip({ start: "2026-11-20", end: "2026-11-28", worked: ["2026-10-01"] }), T)).toBe(false);
  });
});

describe("where each person is", () => {
  it("one place each, in the order they use Roam", () => {
    expect(one(person({ in: false }), []).why).toBe("Sign in");
    expect(one(person(), []).why).toBe("First trip");
    expect(one(person(), [trip({ planned: 0, saved: 0, filled: 0, worked: [] })]).why).toBe("First trip");
    expect(one(person(), [trip({ worked: ["2026-11-01"] })]).why).toBe("Plan");
    expect(one(person(), [trip({ worked: ["2026-11-01", "2026-11-02"] })]).why).toBe("Doing well");
  });
  it("away is never stuck, even with a later trip half planned", () => {
    const p = one(person(), [trip({ id: "a", start: "2026-12-20", end: "2026-12-28" }), trip({ id: "b", start: "2027-01-10", end: "2027-01-12" })]);
    expect([p.why, stateOf(p).text]).toEqual(["Doing well", "On the trip"]);
  });
  it("home for a month before anyone asks where next", () => {
    const home = (end: string) => one(person(), [trip({ start: "2026-11-01", end })]);
    expect([home("2026-11-25").why, stateOf(home("2026-11-25")).text]).toEqual(["Doing well", "Just back"]);
    expect(home("2026-11-24").why).toBe("Next trip");
  });
  it("asking where next says the trip's dates, never that they went (24 Dec 2026)", () => {
    const p = one(person(), [trip({ title: "Italy", start: "2026-10-01", end: "2026-10-09" })]);
    for (const w of ["A", "B"] as const) {
      const said = nextStep(p, T, w)!.message;
      expect(said).toContain("your Italy trip in Roam was 1–9 Oct.");
      expect(said).not.toMatch(/you were|ago|after Italy|back from/);
    }
    expect(nextStep(p, T, "A")!.message).toMatch(/Where to next\? https:\/\/planwithroam\.com\/trips\/new$/);
  });
  it("the example trip isn't a trip they made, and an archived one is let go", () => {
    const p = one(person(), [trip({ title: SAMPLE_TITLE })]);
    expect([p.why, p.trips.length, stateOf(p).text]).toEqual(["First trip", 0, "Only the sample trip"]);
    expect(one(person(), [trip({ archived: true, worked: ["2026-11-01"] })]).why).toBe("Doing well");
  });
  it("a guest with no trip of their own isn't stuck", () => {
    const m = buildModel(snap([person(), person({ id: "p2" })], [trip()], { guests: [{ user: "p2", trip: "t1" }] }), T, []);
    expect(stateOf(m.byId.get("p2")!)).toEqual({ text: "Guest on Italy", act: false });
  });
  it("odd accounts are Suspicious until Brennan says otherwise", () => {
    expect(one(person({ name: "fuckai" })).why).toBe("Suspicious");
    expect(one(person({ email: "a@mailinator.com" })).why).toBe("Suspicious");
    expect(one(person({ name: "fuckai", flag: "cleared" })).why).not.toBe("Suspicious");
    expect(one(person({ flag: "flagged" })).suspicion).toBe("Flagged by you");
    expect(stateOf(one(person({ blocked: "2026-12-24T00:00:00Z" })))).toEqual({ text: "Blocked", act: false });
  });
  it("Not now lasts only while they are at that step", () => {
    expect(one(person({ skipped: "First trip" }), []).skip).toBe(true);
    expect(one(person({ skipped: "Sign in" }), []).skip).toBe(false);
  });
  it("leaves Brennan's own account and trips out", () => {
    const m = buildModel(snap([person(), person({ id: "me" })], [trip(), trip({ id: "t2", owner: "me" })], { sales: [{ user: "me", plan: "trip", amount: 2995, currency: "cad", on: T }] }), T, ["me"]);
    expect([m.people.length, m.trips.length, m.sales.length]).toEqual([1, 1, 0]);
  });
});

describe("the message", () => {
  it("uses their name, trip and a link that opens the right screen", () => {
    const s = nextStep(one(person(), [trip({ worked: ["2026-11-01"] })]), T, "A")!;
    expect(s.message).toBe("Hi Olivia, 5 months to Italy, and 4 of your 8 days are still open. Plan my trip can fill them in: https://planwithroam.com/trips/t1/map?plan=1");
    expect(s.because).toBe("Added 11 things to Italy, last active 1 Nov. They leave in 5 months.");
  });
  it("reads right for one empty day, no name and no dates", () => {
    const s = nextStep(one(person({ name: "roam-roan" }), [trip({ filled: 7, worked: ["2026-11-01"], start: null, end: null })]), T, "A")!;
    expect(s.message).toContain("Hi there, 1 of your 8 days is still open. Plan my trip can fill it in:");
  });
  it("has a second wording that reads right at each step", () => {
    const say = (o: Parameters<typeof person>[0], ts: Parameters<typeof trip>[0][]) => nextStep(one(person(o), ts.map((t) => trip(t))), T, "B")!.message.replace(/: https.*/, "");
    const w = { worked: ["2026-11-01"] };
    expect(say({}, [w])).toBe("Hi Olivia, 4 of your 8 days are planned and it's 5 months to Italy. Plan my trip can fill in the rest");
    expect(say({}, [{ ...w, filled: 7, start: null, end: null }])).toBe("Hi Olivia, 7 of your 8 days are planned. Plan my trip can fill in the last one");
    expect(say({}, [{ ...w, filled: 0 }])).toBe("Hi Olivia, none of your 8 days are planned yet and it's 5 months to Italy. Plan my trip can fill in the days");
    expect(say({}, [])).toBe("Hi Olivia, do you have a trip coming up? Put in the place and dates, and Plan my trip can fill in the days");
    expect(say({ in: false }, [])).toContain("your Roam account is ready and you haven't been in yet. Sign in here");
  });
  it("never says anything odd to anyone, in either wording, over 1,000 people", () => {
    const m = buildModel(madeUp(1000, T), T, []);
    let said = 0;
    for (const p of m.people) for (const w of ["A", "B"] as const) {
      const s = nextStep(p, T, w);
      expect(!!s, p.why).toBe((STOPS as readonly string[]).includes(p.why));
      if (!s) continue;
      said++;
      expect(s.message + s.because + s.do + stateOf(p).text).not.toMatch(/undefined|null|NaN|\b0 of|-\d+ (day|month)|in in |  /);
      expect(p.trips.some((t) => t.phase === "Away now" && !t.archived)).toBe(false);
    }
    expect(said).toBeGreaterThan(200);
  });
});

describe("the numbers", () => {
  const m = buildModel(madeUp(1000, T), T, []);
  it("add up however they are cut", () => {
    for (const per of ["2026-12", "2026", "2026-10-05..2026-11-09"]) {
      const all = numbers(m, per, "Everyone"), pay = numbers(m, per, "Paying"), free = numbers(m, per, "Free");
      expect(pay.joined.length + free.joined.length).toBe(all.joined.length);
      expect(pay.used.length + free.used.length).toBe(all.used.length);
      expect([pay.revenue, free.revenue]).toEqual([all.revenue, 0]);
      expect(all.back.length).toBeLessThanOrEqual(all.placed.length);
      expect(numbers(m, per, "New sign-ups").used.every((p) => matches(p, "New sign-ups", per))).toBe(true);
    }
  });
  it("came back means a second day of planning", () => {
    const b = buildModel(snap([person({ id: "a" }), person({ id: "b" })], [trip({ owner: "a", worked: ["2026-10-01"] }), trip({ id: "t2", owner: "b", worked: ["2026-10-01", "2026-10-05"] })]), T, []);
    expect(numbers(b, "2026-10", "Everyone").back.map((p) => p.id)).toEqual(["b"]);
  });
  it("costs are the bills plus Stripe's cut", () => {
    const c = buildModel(snap([person()], [], { costs: [{ month: "2026-11-01", what: "Hosting", amount: 3000, currency: "cad" }], sales: [{ user: "p1", plan: "trip", amount: 2995, currency: "cad", on: "2026-11-03" }] }), T, []);
    expect(numbers(c, "2026-11", "Everyone").costs).toBe(3000 + stripeCut(2995));
    expect(numbers(c, "2026-12", "Everyone").costs).toBe(0);
    expect(stripeCut(2995)).toBe(117);
  });
  it("says up or down, and nothing when there is nothing to compare", () => {
    expect(change(6, 4)).toEqual({ text: "▲ 50% on", good: true });
    expect(change(6, 4, true)?.good).toBe(false);
    expect(change(4, 4)?.text).toBe("Same as");
    expect(change(4, 0)).toBeNull();
  });
});

describe("the lists", () => {
  it("know the country", () => {
    expect([countryOf("Rome, Lazio, Italy"), countryOf("Iceland"), countryOf(" , "), countryOf(null)]).toEqual(["Italy", "Iceland", "", ""]);
  });
  it("put every trip in one phase and every person in one step", () => {
    const m = buildModel(madeUp(300, T), T, []);
    for (const t of m.trips) expect(["Away now", "Upcoming", "Past", "No dates", "Archived"].filter((l) => tripInList(t, l, T))).toHaveLength(1);
    for (const p of m.people) expect(["Sign in", "First trip", "Plan", "Next trip", "Suspicious", "Guests", "Doing well"].filter((l) => inList(p, l, T))).toHaveLength(1);
    expect(phaseOf({ start: null, end: null }, T)).toBe("No dates");
    expect(awayIn({ start: "2026-12-25", end: null, phase: "Upcoming" }, T)).toBe("tomorrow");
  });
});

describe("why someone has never been in (28 Dec 2026)", () => {
  it("made an account and hasn't clicked the email's link: Email not confirmed", () => {
    expect(stateOf(one(person({ in: false, confirmed: false }), [])).text).toBe("Email not confirmed");
  });
  it("the reason under the name says the same, wherever it shows", () => {
    expect(nextStep(one(person({ in: false, confirmed: false }), []), T)!.because).toBe("Signed up, email not confirmed.");
    expect(nextStep(one(person({ in: false, confirmed: true }), []), T)!.because).toBe("Signed up but never signed in.");
  });
  it("confirmed, or not known: Never signed in", () => {
    expect(stateOf(one(person({ in: false, confirmed: true }), [])).text).toBe("Never signed in");
    expect(stateOf(one(person({ in: false }), [])).text).toBe("Never signed in");
  });
});

// One column, one question (Brennan, 28 Dec 2026): the stage says where they are in the loop and nothing else.
describe("a person's stage", () => {
  const past = { start: "2026-06-01", end: "2026-06-08" };
  it("always one of five, in the order they use Roam", () => {
    expect(stageOf(one(person({ in: false }), []))).toBe("Sign in");
    expect(stageOf(one(person(), []))).toBe("First trip");
    expect(stageOf(one(person(), [trip({ planned: 0, saved: 0, filled: 0, worked: [] })]))).toBe("First trip");
    expect(stageOf(one(person(), [trip({ days: 8, filled: 4 })]))).toBe("Plan");
    expect(stageOf(one(person(), [trip({ days: 8, filled: 8 })]))).toBe("Travel");
    expect(stageOf(one(person(), [trip({ start: "2026-12-20", end: "2026-12-28" })]))).toBe("Travel");
    expect(stageOf(one(person(), [trip(past)]))).toBe("Next trip");
  });
  it("goes round: a new trip after one that ended is Plan again", () => {
    expect(stageOf(one(person(), [trip({ id: "a", ...past }), trip({ id: "b", days: 5, filled: 1 })]))).toBe("Plan");
  });
  it("a trip with no dates yet is still being planned", () => {
    expect(stageOf(one(person(), [trip({ start: null, end: null, days: 0, filled: 0 })]))).toBe("Plan");
  });
  it("being stuck or not doesn't change it: busy yesterday or quiet for weeks, a half-planned trip is Plan", () => {
    expect(stageOf(one(person(), [trip({ worked: ["2026-11-01"] })]))).toBe("Plan");
    expect(stageOf(one(person(), [trip({ worked: ["2026-11-01", "2026-12-23"] })]))).toBe("Plan");
  });
  it("neither does a flag, nor an archived trip", () => {
    expect(stageOf(one(person({ flagged: true } as never), [trip({ days: 8, filled: 8 })]))).toBe("Travel");
    expect(stageOf(one(person(), [trip({ archived: true })]))).toBe("First trip");
  });
});
