import { describe, it, expect } from "vitest";
import { sharePeople, peopleSummary, faceColour, faceLetter, FOLD_AT } from "./people";

// Settings' people (9 Dec 2026): each person once, and a long list folds.
const isha = { userId: "u1", name: "Isha S", email: "isha@example.com" };

describe("sharePeople", () => {
  it("lists a joined guest once by name, even though their invite is also on file", () => {
    const people = sharePeople([isha], [{ email: "ISHA@example.com", sentAt: "2026-11-20T12:00:00Z", acceptedAt: null }]);
    expect(people.map((p) => p.label)).toEqual(["Isha S"]);
    expect(people[0]).toMatchObject({ state: "Joined", joined: true, userId: "u1" });
  });

  it("adds someone emailed who hasn't joined, with the day it went", () => {
    const people = sharePeople([isha], [{ email: "mom@example.com", sentAt: "2026-12-03T12:00:00Z", acceptedAt: null }]);
    expect(people[1]).toMatchObject({ label: "mom@example.com", joined: false, userId: null });
    expect(people[1].state).toMatch(/^Sent Dec\.? 3$/);
  });

  it("an accepted invite is not listed twice", () => {
    expect(sharePeople([], [{ email: "a@b.co", sentAt: "2026-12-01T12:00:00Z", acceptedAt: "2026-12-02T12:00:00Z" }])).toEqual([]);
  });
});

describe("folding a long list", () => {
  it("folds from three guests up", () => {
    expect(FOLD_AT).toBe(3);
  });

  it("counts you in, and says how many are still waiting", () => {
    const guests = Array.from({ length: 10 }, (_, i) => ({ userId: `g${i}`, name: `Guest ${i}`, email: null }));
    const invites = Array.from({ length: 5 }, (_, i) => ({ email: `p${i}@x.co`, sentAt: "2026-12-03T12:00:00Z", acceptedAt: null }));
    expect(peopleSummary(sharePeople(guests, invites))).toEqual({ label: "16 people", waiting: "5 waiting" });
  });

  it("says nothing about waiting when everyone joined", () => {
    expect(peopleSummary(sharePeople([isha, { userId: "u2", name: "Sai", email: null }, { userId: "u3", name: "Mia", email: null }], [])).waiting).toBeNull();
  });
});

describe("faces", () => {
  it("keeps one colour per person and a capital letter", () => {
    expect(faceColour("u1")).toBe(faceColour("u1"));
    expect(faceLetter("isha s")).toBe("I");
    expect(faceLetter("  ")).toBe("?");
  });
});
