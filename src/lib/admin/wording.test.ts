import { randomUUID } from "node:crypto";
import { describe, it, expect } from "vitest";
import { SECOND_WORDING_ON, readWording, saveWithWording, wordingFor } from "./wording";
import { STOPS } from "./model";

describe("which wording a person gets", () => {
  it("is always the same one, and about half each at every step", () => {
    const ids = Array.from({ length: 4000 }, () => randomUUID());
    for (const step of STOPS) {
      const a = ids.filter((id) => wordingFor(id, step, true) === "A").length;
      expect(a).toBeGreaterThan(1800); expect(a).toBeLessThan(2200);
    }
    expect(ids.every((id) => wordingFor(id, "Plan", true) === wordingFor(id, "Plan", true))).toBe(true);
    // Not the same half at every step.
    expect(ids.filter((id) => wordingFor(id, "Plan", true) === wordingFor(id, "Next trip", true)).length).toBeLessThan(2300);
  });
  it("is A for everyone until the second wording is approved and switched on", () => {
    expect(SECOND_WORDING_ON).toBe(false);
    for (const step of STOPS) expect(Array.from({ length: 200 }, () => wordingFor(randomUUID(), step)).every((w) => w === "A")).toBe(true);
  });
  it("only a wording we know is kept", () => expect(["A", "B", "Own", "C", null, 1].map(readWording)).toEqual(["A", "B", "Own", null, null, null]));
});

describe("saving it", () => {
  const run = async (codes: (string | null)[]) => { const saved: object[][] = []; const r = await saveWithWording([{ id: 1, wording: "A" }], async (rows) => { saved.push(rows); const code = codes.shift(); return { error: code ? { code } : null }; }); return { saved, error: r.error }; };
  it("falls back to the row without it only when the column isn't there yet", async () => {
    expect(await run([null])).toEqual({ saved: [[{ id: 1, wording: "A" }]], error: null });
    expect(await run(["PGRST204", null])).toEqual({ saved: [[{ id: 1, wording: "A" }], [{ id: 1 }]], error: null });
    expect(await run(["23505"])).toEqual({ saved: [[{ id: 1, wording: "A" }]], error: { code: "23505" } });
  });
});
