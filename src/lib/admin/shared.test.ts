import { describe, expect, it } from "vitest";
import { madeUp } from "@/components/admin/fixture";
import { buildModel, type Snapshot } from "./model";
import { sharedWith } from "./shared";

const T = "2026-12-24", base = madeUp(120, T), [A, B, C] = base.people.filter((p) => p.in && p.email);
const snap: Snapshot = { ...base,
  guests: [{ user: B.id, trip: "t-x" }, { user: C.id, trip: "t-x" }, { user: C.id, trip: "t-x" }, { user: A.id, trip: "t-other" }, { user: "gone", trip: "t-x" }],
  invites: [
    { id: "i1", trip: "t-x", email: "Friend@Example.com", by: A.id, at: "2026-12-01T00:00:00Z", joined: null },
    { id: "i2", trip: "t-x", email: "friend@example.com", by: A.id, at: "2026-12-02T00:00:00Z", joined: null },
    { id: "i3", trip: "t-x", email: B.email!.toUpperCase(), by: A.id, at: "2026-12-02T00:00:00Z", joined: null },
    { id: "i4", trip: "t-x", email: "came@example.com", by: A.id, at: "2026-12-02T00:00:00Z", joined: "2026-12-03T00:00:00Z" },
    { id: "i5", trip: "t-other", email: "elsewhere@example.com", by: A.id, at: "2026-12-02T00:00:00Z", joined: null },
  ] };
const m = buildModel(snap, T, []);

describe("who a trip is shared with", () => {
  it("lists each guest who joined once, by name, and only this trip's", () => {
    const r = sharedWith("t-x", m, snap);
    expect(r.joined.map((p) => p.id).sort()).toEqual([B.id, C.id].sort());
    expect(r.joined.map((p) => p.label)).toEqual(r.joined.map((p) => p.label).slice().sort((a, b) => a.localeCompare(b)));
  });
  it("lists an invited address once, and not someone who has joined", () => {
    expect(sharedWith("t-x", m, snap).invited).toEqual(["friend@example.com"]);
  });
  it("is empty for a trip nobody was asked to", () => {
    expect(sharedWith("t-none", m, snap)).toEqual({ joined: [], invited: [] });
    expect(sharedWith("t-x", m, { guests: [] })).toEqual({ joined: [], invited: [] });
  });
});
