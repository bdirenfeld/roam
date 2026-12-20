import { describe, it, expect } from "vitest";
import { takeCreateFlag, createTap } from "./createOnce";

const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };

describe("Plan it for me's ?create=<tap> plans once per tap (19 Dec 2026)", () => {
  it("plans the first time", () => {
    expect(takeCreateFlag("t1", "?create=a1", mem())).toBe(true);
  });
  it("not again when Undo's refresh or Back brings the same address back", () => {
    const s = mem();
    takeCreateFlag("t1", "?create=a1", s);
    expect(takeCreateFlag("t1", "?create=a1", s)).toBe(false);
  });
  it("a new tap on the same journey after Undo plans again", () => {
    const s = mem();
    takeCreateFlag("t1", "?create=a1", s);
    expect(takeCreateFlag("t1", "?create=a2", s)).toBe(true);
  });
  it("no flag never plans; each tap gets its own value", () => {
    expect(takeCreateFlag("t3", "", mem())).toBe(false);
    expect(createTap()).toMatch(/^[0-9a-z]+$/);
  });
});
