import { describe, it, expect } from "vitest";
import { forApp, isStep, noteToShow, type NoteRow, type NoteTrip } from "./note";
import { buildModel, nextStep, ready, stateOf } from "./model";
import { madeUp, person, snap, trip as fxTrip } from "@/components/admin/fixture";

const ID = "11111111-1111-4111-8111-111111111111";
const trip = (o: Partial<NoteTrip> = {}): NoteTrip => ({ id: ID, start_date: "2027-01-04", end_date: "2027-01-15", created_at: "2026-11-01T12:00:00Z", ...o });
const row = (o: Partial<NoteRow> = {}): NoteRow => ({ id: "n", trip_id: ID, step: "Plan", body: "Hi Ana, 11 days to Tuscany, and 2 of your 12 days are still open.", button: "Plan my trip", link: `/trips/${ID}/map?plan=1`, created_at: "2026-12-24T15:00:00Z", ...o });

describe("the words and the button", () => {
  it("come apart cleanly for every message to 1,000 people", () => {
    const m = buildModel(madeUp(1000, "2026-12-24"), "2026-12-24", []);
    let n = 0;
    for (const p of m.people) {
      const s = nextStep(p, m.today);
      if (!s || !ready(p, m.today)) continue;
      const a = forApp(s.message); n++;
      expect(a.body).not.toMatch(/https?:|undefined|:\s*$|\s\./);
      expect(a.link).toMatch(/^\/trips\//);
      expect(["Plan my trip", "Plan a journey"]).toContain(a.button);
    }
    expect(n).toBeGreaterThan(300);
  });
  it("only link inside Roam", () => {
    expect(forApp("Look: https://evil.com/x")).toEqual({ body: "Look: https://evil.com/x", button: null, link: null });
    expect(forApp("Go: https://planwithroam.com.evil.com/trips").link).toBe("/trips");
    expect(forApp("Open it: https://planwithroam.com/trips/new.\nReply here.")).toEqual({ body: "Open it.\nReply here.", button: "Plan a journey", link: "/trips/new" });
  });
  it("know the steps", () => expect([isStep("Plan"), isStep("Note"), isStep("Reached")]).toEqual([true, true, false]));
});
describe("a guest on a trip under way", () => {
  it("is on the trip, and gets no nudge", () => {
    const s = snap([person(), person({ id: "p2", name: "Ana Kim" })], [fxTrip({ title: "Iceland", start: "2026-12-20", end: "2026-12-28" }), fxTrip({ id: "old", owner: "p2", start: "2026-06-01", end: "2026-06-08" })], { guests: [{ user: "p2", trip: "t1" }] });
    const ana = buildModel(s, "2026-12-24", []).byId.get("p2")!;
    expect([ana.now?.title, ana.why, stateOf(ana).text, ready(ana, "2026-12-24")]).toEqual(["Iceland", "Doing well", "On the trip", false]);
    expect(buildModel(s, "2026-12-29", []).byId.get("p2")!.why).toBe("Next trip");
  });
});
describe("what the person sees", () => {
  it("counts down from today, not from the day it was sent", () => {
    expect(noteToShow(row(), [trip()], false, "2026-12-24")!.body).toContain("11 days to Tuscany");
    expect(noteToShow(row(), [trip()], false, "2026-12-26")!.body).toContain("9 days to Tuscany");
    expect(noteToShow(row(), [trip()], false, "2027-01-03")!.body).toContain("1 day to Tuscany");
  });
  it("counts down in the second wording too", () => {
    const m = buildModel(snap([person()], [fxTrip({ id: ID, start: "2027-01-04", end: "2027-01-11", filled: 3, worked: ["2026-11-01"] })]), "2026-12-24", []);
    const { body } = forApp(nextStep(m.people[0], "2026-12-24", "B")!.message);
    expect(body).toContain("it's 11 days to Italy");
    expect(noteToShow(row({ body }), [trip()], false, "2026-12-26")!.body).toContain("it's 9 days to Italy");
  });
  it("is nothing while they are away, unless Brennan wrote it himself", () => {
    expect(noteToShow(row(), [trip()], false, "2027-01-04")).toBeNull();
    expect(noteToShow(row({ step: "Note", trip_id: null, link: null, body: "Carnival is tonight." }), [trip()], false, "2027-01-05")!.body).toBe("Carnival is tonight.");
  });
  it("is nothing once they have carried on, deleted the trip, or it is old", () => {
    expect(noteToShow(row(), [trip()], true, "2026-12-26")).toBeNull();
    expect(noteToShow(row(), [trip(), trip({ id: "x", start_date: null, end_date: null, created_at: "2026-12-25T12:00:00Z" })], false, "2026-12-26")).toBeNull();
    expect(noteToShow(row({ trip_id: null }), [], false, "2026-12-26")).toBeNull();
    expect(noteToShow(row({ step: "Next trip", link: "/trips/new" }), [trip({ start_date: "2026-10-01", end_date: "2026-10-09" })], false, "2027-01-08")).toBeNull();
  });
});
