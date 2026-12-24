import { describe, it, expect } from "vitest";
import { addTracking, cameBack, didIt, resultsFor } from "./results";
import { buildModel, type SnapMessage } from "./model";
import { person, snap } from "@/components/admin/fixture";

const T = "2026-12-24", FROM = "2026-12-01T15:00:00Z";
const msg = (o: Partial<SnapMessage> = {}): SnapMessage => ({ id: "m1", user: "p1", trip: null, step: "Plan", channel: "app", body: "Hi", status: "sent", on: "2026-12-01", read: true, wording: "A", from: FROM, back: null, did: null, ...o });

describe("what counts", () => {
  it("is within 14 days of reaching them, and after it", () => {
    const on = (back: string | null, from: string | null = FROM) => cameBack(msg({ back, from }));
    expect([on("2026-12-01T18:00:00Z"), on("2026-12-15T14:59:00Z"), on("2026-12-15T15:01:00Z"), on("2026-12-01T14:00:00Z"), on(null), on("2026-12-02T00:00:00Z", null)]).toEqual([true, true, false, false, false, false]);
    expect(didIt(msg({ did: "2026-12-02T00:00:00Z" }))).toBe(true);
  });
});

describe("the counts", () => {
  it("one line per wording and way of sending, with only messages that went", () => {
    const messages = [
      msg({ id: "a", back: "2026-12-02T00:00:00Z", did: "2026-12-02T00:00:00Z" }), msg({ id: "b", read: false, from: null, on: "2026-12-05", body: "Newest" }),
      msg({ id: "c", wording: "B", back: "2026-12-30T00:00:00Z" }), msg({ id: "d", channel: "email", read: false, wording: null }),
      msg({ id: "e", status: "failed" }), msg({ id: "f", step: "Next trip" }), msg({ id: "g", user: "me" }),
    ];
    const m = buildModel(snap([person(), person({ id: "me" })], [], { messages }), T, ["me"]);
    expect(resultsFor(m, "Plan")).toEqual([
      { wording: "A", channel: "app", sent: 2, seen: 1, back: 1, did: 1, body: "Newest" },
      { wording: "B", channel: "app", sent: 1, seen: 1, back: 0, did: 0, body: "Hi" },
      { wording: "Unknown", channel: "email", sent: 1, seen: null, back: 0, did: 0, body: "Hi" },
    ]);
  });
});

describe("putting it on the snapshot", () => {
  const s = snap([person()], [], { messages: [{ id: "m1", user: "p1", trip: null, step: "Plan", channel: "app", body: "Hi", status: "sent", on: T, read: true }] });
  it("changes nothing before the migration", () => { expect(addTracking(s, null)).toBe(s); expect(buildModel(s, T, []).tracked).toBe(false); });
  it("adds the source and what happened", () => {
    const m = buildModel(addTracking(s, { messages: { m1: { wording: "B", from: FROM, back: null, did: null } }, sources: { p1: "tiktok" } }), T, []);
    expect([m.tracked, m.people[0].source, m.people[0].messages[0].wording]).toEqual([true, "tiktok", "B"]);
  });
});
