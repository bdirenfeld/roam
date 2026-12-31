import { describe, expect, it } from "vitest";
import { AI_LINK, AI_LINK_FULL, PICK_AI, aiName, aiWord, nextSeen, showNudge, statusFrom, stepFor, type TokenRow } from "./ai";

const NOW = Date.parse("2026-12-30T12:00:00Z");
const row = (kind: string, client: string, expires: string, created: string): TokenRow => ({ kind, client_id: client, expires_at: expires, created_at: created });

describe("the link people copy", () => {
  it("is Roam's own address, shown without https", () => {
    expect(AI_LINK).toBe("planwithroam.com/api/mcp");
    expect(AI_LINK_FULL).toBe("https://planwithroam.com/api/mcp");
  });
});

describe("which AI it is", () => {
  // The two names in mcp_clients on 30 Dec 2026, plus what Claude and ChatGPT send.
  it("reads the name the AI registered with", () => {
    expect(aiName("Muse")).toBe("Muse");
    expect(aiName("Muse (typed Client ID)")).toBe("Muse");
    expect(aiName("Claude")).toBe("Claude");
    expect(aiName("ChatGPT")).toBe("ChatGPT");
    expect(aiName("Gemini CLI")).toBe("Gemini");
  });
  it("does not guess at a name it does not know", () => {
    expect(aiName(null)).toBeNull();
    expect(aiName("")).toBeNull();
    expect(aiName("My test client")).toBeNull();
    expect(aiWord(null)).toBe("your AI");
    expect(aiWord("Claude")).toBe("Claude");
  });
});

describe("whether an AI is connected", () => {
  it("nobody has connected: not connected, never was", () => {
    expect(statusFrom([], {}, NOW)).toEqual({ connected: false, ever: false, name: null });
  });
  it("a token that still works means connected, named after the newest working one", () => {
    const rows = [
      row("refresh", "a", "2027-03-01T00:00:00Z", "2026-12-01T00:00:00Z"),
      row("access", "b", "2026-12-31T00:00:00Z", "2026-12-30T08:00:00Z"),
    ];
    expect(statusFrom(rows, { a: "Muse", b: "Claude" }, NOW)).toEqual({ connected: true, ever: true, name: "Claude" });
  });
  it("every token run out: not connected, but it once was", () => {
    const rows = [row("access", "a", "2026-12-01T00:00:00Z", "2026-11-30T00:00:00Z"), row("refresh", "a", "2026-12-29T00:00:00Z", "2026-09-30T00:00:00Z")];
    expect(statusFrom(rows, { a: "Muse" }, NOW)).toEqual({ connected: false, ever: true, name: null });
  });
  it("an old token of one AI does not name a newer working one", () => {
    const rows = [row("refresh", "old", "2026-12-01T00:00:00Z", "2026-12-29T00:00:00Z"), row("refresh", "new", "2027-02-01T00:00:00Z", "2026-12-02T00:00:00Z")];
    expect(statusFrom(rows, { old: "Claude", new: "Muse" }, NOW).name).toBe("Muse");
  });
});

describe("the Connect your AI nudge", () => {
  const never = { connected: false, ever: false, name: null };
  it("shows the first three times, then goes", () => {
    expect([1, 2, 3, 4, 9].map((n) => showNudge(never, n))).toEqual([true, true, true, false, false]);
  });
  it("never shows before we know, once connected, or after a connection was lost", () => {
    expect(showNudge(null, 1)).toBe(false);
    expect(showNudge({ connected: true, ever: true, name: "Claude" }, 1)).toBe(false);
    expect(showNudge({ connected: false, ever: true, name: null }, 1)).toBe(false);
  });
  it("counts an opening once", () => {
    expect(nextSeen(0, false)).toBe(1);
    expect(nextSeen(2, false)).toBe(3);
    expect(nextSeen(2, true)).toBe(2);
    expect(nextSeen(0, true)).toBe(1);
    expect(nextSeen(NaN, false)).toBe(1);
  });
});

describe("the steps for the AI that was picked (31 Dec 2026)", () => {
  it("the box offers four plain choices, each with its own place to add the link", () => {
    expect(PICK_AI).toEqual(["Claude", "ChatGPT", "Muse", "Another AI"]);
    for (const name of PICK_AI) expect(stepFor(name).where.length).toBeGreaterThan(10);
  });
  it("names the AI in the step, and says 'your AI' for another one or none", () => {
    expect(stepFor("Claude")).toEqual({ who: "Claude", where: "Connectors, Add, Add custom connector." });
    expect(stepFor("Muse").where).toContain("Client ID, type: roam");
    expect(stepFor("Another AI").who).toBe("your AI");
    expect(stepFor(null).who).toBe("your AI");
    expect(stepFor("Nonsense").who).toBe("your AI");
  });
});
