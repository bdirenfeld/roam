import { describe, expect, it } from "vitest";
import { fake, fakeDb } from "@/components/admin/fakeDb";
import { loadActivity, loadChangesFor, loadDetail, loadErrors, loadVisits, screenPath } from "./activityLoad";

const NOW = Date.parse("2026-12-29T22:00:00Z"), ME = "u1", at = (d: number) => new Date(NOW - d * 86400000).toISOString();
const act = (actor: string, trip: string, d: number, o: object = {}) => ({ actor_id: actor, trip_id: trip, entity: "card", action: "create", source: "app", created_at: at(d), status: "in_itinerary", d0: null, d1: "x", t0: null, t1: null, ...o });
const tables = () => ({
  trip_activity: [act(ME, "t1", 1), act(ME, "t9", 2), act(ME, "t1", 90), act(ME, "t1", 1, { entity: "day" }), act("u2", "t1", 1)],
  trips: [{ id: "t1", user_id: ME, title: "Italy", created_at: at(3) }, { id: "t0", user_id: ME, title: "Old", created_at: at(200) }, { id: "t9", user_id: "u2", title: "Lisbon", created_at: at(300) }],
  users: [{ id: ME, name: "Me", created_at: at(3) }, { id: "u2", name: " Noah Rossi ", created_at: at(400) }],
  documents: [{ user_id: ME, trip_id: "t1", document_type: "hotel", created_at: at(1) }],
  trip_invites: [{ invited_by: ME, trip_id: "t1", created_at: at(1) }, { invited_by: "u2", trip_id: "t9", created_at: at(1) }],
  purchases: [{ user_id: ME, plan: "year", created_at: at(2) }],
  app_opens: [{ user_id: ME, last_at: at(1) }, { user_id: ME, last_at: null }, { user_id: "u2", last_at: at(1) }],
  signup_sources: [{ user_id: ME, source: "ig" }],
  app_visits: [{ user_id: ME, started_at: at(1), last_at: at(1), screens: { day: 2 } }, { user_id: "u2", started_at: at(1), last_at: at(1), screens: null }, { user_id: ME, started_at: at(90), last_at: at(90), screens: {} }],
  client_errors: [{ user_id: ME, at: at(1), kind: "error", message: "Boom", path: "/trips/11111111-1111-4111-8111-111111111111/days/22222222-2222-4222-8222-222222222222?card=1" }, { user_id: "u2", at: at(2), kind: null, message: null, path: "/journey/SECRETtoken123" }, { user_id: ME, at: at(40), kind: "error", message: "Old", path: null }],
  places: [{ id: "p1", title: "Pitons hike" }],
});
const db = (t = tables(), broken: string[] = []) => fakeDb(fake({ tables: t, broken })) as never;

describe("loadActivity", () => {
  it("reads one person's own stop changes of the last sixty days, and nobody else's", async () => {
    const r = await loadActivity(db(), ME, NOW);
    expect(r.changes.map((c) => [c.trip, c.at])).toEqual([["t1", at(1)], ["t9", at(2)]]);
  });
  it("names every trip, and whose it is when it isn't theirs", async () => {
    const r = await loadActivity(db(), ME, NOW);
    expect(r.trips).toEqual({ t1: { title: "Italy", owner: null }, t0: { title: "Old", owner: null }, t9: { title: "Lisbon", owner: "Noah Rossi" } });
  });
  it("adds trips made, uploads, invitations, payments, opens and signing up, all theirs and recent", async () => {
    const r = await loadActivity(db(), ME, NOW);
    expect(r.made).toEqual([{ trip: "t1", at: at(3) }]);
    expect(r.uploads).toEqual([{ trip: "t1", kind: "hotel", at: at(1) }]);
    expect(r.shares).toEqual([{ trip: "t1", at: at(1) }]);
    expect(r.buys).toEqual([{ plan: "year", at: at(2) }]);
    expect(r.opens).toEqual([{ at: at(1) }]);
    expect(r.joined?.at).toBe(at(3));
  });
  it("a part that can't be read is empty, and the rest still comes", async () => {
    const r = await loadActivity(db(tables(), ["documents", "trip_activity"]), ME, NOW);
    expect([r.changes, r.uploads]).toEqual([[], []]);
    expect(r.buys).toHaveLength(1);
  });
});

describe("loadChangesFor", () => {
  it("gives each person their own changes, an empty list for someone with none, and null when it can't be read", async () => {
    const m = await loadChangesFor(db(), [ME, "u2", "u3"], NOW);
    expect([m!.get(ME)!.length, m!.get("u2")!.length, m!.get("u3")]).toEqual([2, 1, []]);
    expect((await loadChangesFor(db(), [], NOW))!.size).toBe(0);
    expect(await loadChangesFor(db(tables(), ["trip_activity"]), [ME], NOW)).toBeNull();
  });
});

describe("visits, details and errors", () => {
  it("loadActivity brings their recent visits; loadVisits brings some people's or everyone's", async () => {
    expect((await loadActivity(db(), ME, NOW)).visits).toEqual([{ from: at(1), to: at(1), screens: { day: 2 } }]);
    expect((await loadVisits(db(), [ME], 60, NOW))!.map((v) => v.user)).toEqual([ME]);
    expect((await loadVisits(db(), null, 60, NOW))!.map((v) => [v.user, v.screens])).toEqual([[ME, { day: 2 }], ["u2", {}]]);
    expect(await loadVisits(db(), [], 60, NOW)).toEqual([]);
    expect(await loadVisits(db(tables(), ["app_visits"]), null, 60, NOW)).toBeNull();
  });
  it("loadDetail names each stop of one sitting, theirs or their AI's, never both", async () => {
    const t = tables();
    t.trip_activity = [
      act(ME, "t1", 1, { place: "p1", title: null }), act(ME, "t1", 1, { source: "mcp", title: "By the AI" }), act(ME, "t1", 1, { action: "remove", place: null, place0: "p1" }),
      act(ME, "t1", 1, { title: "Dinner at the villa", place: "p1" }), act(ME, "t9", 1, { title: "Other trip" }), act("u2", "t1", 1, { title: "Someone else" }), act(ME, "t1", 5, { title: "Another day" }),
    ];
    const mine = await loadDetail(db(t), ME, "t1", at(1), at(1), false);
    expect(mine!.map((r) => [r.action, r.name])).toEqual([["create", "Pitons hike"], ["remove", "Pitons hike"], ["create", "Dinner at the villa"]]);
    expect((await loadDetail(db(t), ME, "t1", at(1), at(1), true))!.map((r) => r.name)).toEqual(["By the AI"]);
    expect(await loadDetail(db(t, ["trip_activity"]), ME, "t1", at(1), at(1), false)).toBeNull();
  });
  it("loadErrors gives the last thirty days, with ids and share links taken out of the address", async () => {
    expect(await loadErrors(db(), ME, 30, NOW)).toEqual([{ user: ME, at: at(1), kind: "error", message: "Boom", screen: "/trips/…/days/…" }]);
    expect((await loadErrors(db(), null, 30, NOW))!.map((e) => [e.user, e.message, e.screen])).toEqual([[ME, "Boom", "/trips/…/days/…"], ["u2", "", "/journey/…"]]);
    expect(await loadErrors(db(tables(), ["client_errors"]), ME, 30, NOW)).toBeNull();
    expect(screenPath(null)).toBe("not recorded");
  });
});
