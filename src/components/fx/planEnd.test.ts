import { describe, it, expect } from "vitest";
import { createPlanEnd, PLAN_END_LENGTH, PLAN_END_HOLD } from "./planEnd";
import { PLAN_END_KINDS, planEndWords } from "@/lib/planEnd/words";

// Drawn onto a stand-in context that counts what it paints and keeps the
// text it writes. What this proves: each of the six draws at every moment on
// a phone and a computer, with a short trip and a long-named one, and writes
// the trip's own words, never the mock's. How it looks: /dev/fx?kind=planend&planend=<kind>.

function fakeCanvas() {
  let painted = 0;
  const texts: string[] = [];
  const gradient = { addColorStop() {} };
  const paints = new Set(["fill", "stroke", "fillRect", "drawImage"]);
  const store: Record<string, unknown> = {
    measureText: (s: string) => ({ width: String(s).length * 8 }),
    fillText: (s: string) => { painted++; texts.push(String(s)); },
    strokeText: (s: string) => { painted++; texts.push(String(s)); },
  };
  const ctx = new Proxy(store, {
    get(st: Record<string, unknown>, prop: string) {
      if (prop in st) return st[prop];
      if (prop.startsWith("create")) return () => gradient;
      return () => { if (paints.has(prop)) painted++; };
    },
    set(st: Record<string, unknown>, prop: string, value) { st[prop] = value; return true; },
  });
  const cv = { width: 0, height: 0, getContext: () => ctx } as unknown as HTMLCanvasElement;
  return { cv, texts, painted: () => painted, reset: () => { painted = 0; texts.length = 0; } };
}

const italy = planEndWords({ title: "Italy 2027", start_date: "2027-07-25", end_date: "2027-08-09" }, ["Valle d'Itria", "Salento"]);
const long = planEndWords({ title: "Southeast Asia family adventure", start_date: "2027-12-20", end_date: "2028-01-14" }, ["Ho Chi Minh City", "Siem Reap", "Bangkok"]);
const bare = planEndWords({ title: "Weekend", start_date: "2027-03-06", end_date: "2027-03-07" }, []);
const SCREENS = { phone: { width: 390, height: 844, dpr: 3 }, computer: { width: 1440, height: 900, dpr: 1 } };

describe("the Plan my trip endings", () => {
  it("holds the finished ending, the trip's name on it, for at least 3.5 seconds", () => {
    expect(PLAN_END_HOLD).toBeGreaterThanOrEqual(3.5);
  });

  for (const kind of PLAN_END_KINDS) {
    for (const [screen, size] of Object.entries(SCREENS)) {
      it(`${kind} on a ${screen}: draws through its run with any trip`, () => {
        for (const w of [italy, long, bare]) {
          const { cv, painted, reset } = fakeCanvas();
          const fx = createPlanEnd(cv, size);
          for (let t = 0.05; t < PLAN_END_LENGTH - 0.05; t += 0.1) {
            reset();
            fx.still(kind, w, t);
            expect(painted(), `${kind} ${w.title} at ${t.toFixed(2)}s`).toBeGreaterThan(0);
          }
        }
      });
    }

    it(`${kind}: says the trip's name and never the mock's`, () => {
      const { cv, texts } = fakeCanvas();
      const fx = createPlanEnd(cv, SCREENS.phone);
      const seen = new Set<string>();
      for (let t = 0.1; t < 4; t += 0.1) { fx.still(kind, long, t); texts.forEach((s) => seen.add(s)); }
      const all = Array.from(seen).join("|");
      expect(all).not.toMatch(/ITALY|VALLE|SALENTO|PLANNED/);
      // The board spells the name one tile at a time, the neon sign one letter at a time.
      if (kind === "board") expect(all).toMatch(/S\|?O|U/);
      else if (kind === "neon") { fx.still(kind, long, 3.5); expect(texts.join("")).toContain("SOUTHEASTASIA"); }
      else expect(all).toContain("SOUTHEAST ASIA");
    });
  }

  it("draws nothing for a kind it does not know", () => {
    const { cv, painted } = fakeCanvas();
    createPlanEnd(cv, SCREENS.phone).still("poster", italy, 2);
    expect(painted()).toBe(0);
  });
});
