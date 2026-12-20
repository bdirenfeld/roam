import { describe, it, expect } from "vitest";
import { takeCreateFlag } from "./createOnce";

const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };

describe("Plan it for me's ?create=1 plans once per journey (19 Dec 2026)", () => {
  it("plans the first time", () => {
    expect(takeCreateFlag("t1", "?create=1", mem())).toBe(true);
  });
  it("not again when Undo's refresh or Back brings the address back", () => {
    const s = mem();
    takeCreateFlag("t1", "?create=1", s);
    expect(takeCreateFlag("t1", "?create=1", s)).toBe(false);
  });
  it("another journey still plans; no flag never plans", () => {
    const s = mem();
    takeCreateFlag("t1", "?create=1", s);
    expect(takeCreateFlag("t2", "?create=1", s)).toBe(true);
    expect(takeCreateFlag("t3", "", s)).toBe(false);
  });
});
