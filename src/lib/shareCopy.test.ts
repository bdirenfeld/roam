import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { revokeWarning, revokeToast, inviteLines, shortRange } from "./shareCopy";

// 20 Dec 2026, mocked with Brennan: who invited you, to what, and what the trip holds;
// each line only when the trip has it (a brand-new trip says so instead).
describe("the invite email", () => {
  it("says who invited you, by first name, and to which trip", () => {
    const c = inviteLines("Brennan Direnfeld", "London Easter Weekend", "2027-03-26", "2027-03-28");
    expect(c.subject).toBe("Brennan invited you to London Easter Weekend");
    expect(c.lead).toBe("Brennan invited you to see a trip they’re planning.");
    expect(c.dates).toBe("Mar 26–28");
  });
  it("one stay and the plans, as on London", () => {
    const c = inviteLines("Brennan", "London Easter Weekend", null, null, {
      stays: [{ name: "Homewood Suites by Hilton London Ontario", town: "London" }],
      plans: ["The Factory", "London Children's Museum"],
    });
    expect(c.lines).toEqual(["Staying at Homewood Suites by Hilton London Ontario.", "Plans include The Factory and London Children's Museum."]);
  });
  it("several stays name the towns; plans stop at three", () => {
    const c = inviteLines("B", "Japan", null, null, {
      stays: [{ name: "MIMARU Ueno", town: "Tokyo" }, { name: "Hidatei", town: "Takayama" }, { name: "MIMARU Sanjo", town: "Kyoto" }],
      plans: ["DisneySea", "Ghibli Museum", "PokePark", "Universal Studios Japan"],
    });
    expect(c.lines).toEqual(["Staying in Tokyo, Takayama and Kyoto.", "Plans include DisneySea, Ghibli Museum and PokePark."]);
  });
  it("a stay with no plans yet says only where you stay", () => {
    expect(inviteLines("B", "T", null, null, { stays: [{ name: "Villa Zambaldi", town: "Lucca" }] }).lines).toEqual(["Staying at Villa Zambaldi in Lucca."]);
  });
  it("a brand-new trip says nothing is planned yet, instead of nothing", () => {
    expect(inviteLines("Brennan Direnfeld", "Lisbon", null, null, { destination: "Lisbon, Portugal" }).lines)
      .toEqual(["Lisbon, Portugal. Nothing planned yet.", "You’ll see the plan as Brennan adds to it."]);
    expect(inviteLines("B", "J").lines).toEqual(["Nothing planned yet.", "You’ll see the plan as B adds to it."]);
  });
  it("spans months", () => {
    expect(shortRange("2027-04-30", "2027-05-03")).toBe("Apr 30 – May 3");
  });
});

describe("revoke copy says what really happens", () => {
  it("with nobody joined, the link just stops", () => {
    expect(revokeWarning(0)).toBe("The link stops working.");
    expect(revokeToast(0)).toBe("Link turned off.");
  });

  it("never claims people who joined lose access", () => {
    for (const n of [1, 3]) {
      expect(revokeWarning(n)).not.toMatch(/everyone|nobody|loses access/i);
      expect(revokeToast(n)).not.toMatch(/nobody can/i);
    }
    // New York is shared with 3 people — the real case.
    expect(revokeWarning(3)).toBe("New people can't use the link. The 3 people who joined keep access.");
    expect(revokeWarning(1)).toBe("New people can't use the link. The 1 person who joined keeps access.");
    expect(revokeToast(1)).toBe("Link turned off. The 1 person who joined still has it. Tap a name to remove them.");
  });
});

// The invite log was empty for four days because its upsert named a conflict
// target (trip_id, email) that no unique index matches — the only one is on
// lower(email). Postgres refuses that with 42P10 and the route never read the
// error. Proven on the live DB 23 Sep 2026.
describe("the invite log can actually be written", () => {
  const route = readFileSync(
    path.resolve(__dirname, "./invites/send.ts"),
    "utf8",
  );
  it("does not upsert on a conflict target the table has no index for", () => {
    expect(route).not.toMatch(/onConflict:\s*"trip_id,email"/);
  });
  it("reads the write's error instead of discarding it", () => {
    const fn = route.slice(route.indexOf("async function recordInvite"));
    expect(fn).toMatch(/if \(error\) throw error/);
  });
});

describe("Settings keeps the guest list after a revoke", () => {
  const src = readFileSync(
    path.resolve(__dirname, "../components/trip/TripSettingsClient.tsx"),
    "utf8",
  );
  const revoke = src.slice(src.indexOf("const revokeLink"), src.indexOf("const dropGuest"));

  it("does not empty the guests when the link is revoked", () => {
    expect(revoke).not.toMatch(/setGuests\(\[\]\)/);
  });

  it("shows who joined even when there is no link", () => {
    // 9 Dec 2026: the people list stands on its own above the link row, never gated on a link.
    const at = src.indexOf("sharePeople.map((p)");
    expect(at).toBeGreaterThan(-1);
    expect(src.slice(at - 400, at)).not.toMatch(/sharePath\s*&&/);
  });
});
