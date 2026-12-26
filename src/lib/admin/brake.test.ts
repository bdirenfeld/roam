import { describe, it, expect } from "vitest";
import { madeUp } from "@/components/admin/fixture";
import { buildModel } from "./model";
import { BRAKE_SENT, brakeReason } from "./brake";

const TODAY = "2026-12-24";
/** `sent` emails this week, of which so many bounced and so many people pressed Stop. */
function week(sent: number, bounced: number, stopped: number, on = "2026-12-22") {
  const s = madeUp(300, TODAY), who = s.people.filter((p) => p.in).slice(0, sent);
  s.messages = who.map((p, i) => ({ id: `m${i}`, user: p.id, trip: null, step: "Plan", channel: "email", body: "x", status: "sent", on: `${on}T10:00:00Z`, read: false }));
  who.forEach((p, i) => { if (i < bounced) { p.bouncedOn = `${on}T12:00:00Z`; p.stoppedOn = p.bouncedOn; } else if (i < bounced + stopped) p.stoppedOn = `${on}T12:00:00Z`; });
  return buildModel(s, TODAY, []);
}

describe("the brake", () => {
  it("carries on when almost nobody says no", () => {
    expect(brakeReason(week(40, 2, 2))).toBeNull();
    expect(brakeReason(week(0, 0, 0))).toBeNull();
  });
  it("stops when more than one email in twenty bounced, and says how many", () => {
    expect(brakeReason(week(40, 3, 0))).toBe("3 of 40 emails bounced this week");
  });
  it("stops when more than one person in twenty pressed Stop emails", () => {
    expect(brakeReason(week(40, 0, 3))).toBe("3 of 40 people stopped emails this week");
  });
  it("isn't judged on a handful, or on last month", () => {
    expect(brakeReason(week(BRAKE_SENT - 1, 5, 5))).toBeNull();
    expect(brakeReason(week(40, 10, 10, "2026-11-20"))).toBeNull();
  });
});
