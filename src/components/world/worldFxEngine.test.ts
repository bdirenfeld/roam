import { describe, it, expect, beforeAll } from "vitest";
import { createWorldFx, worldFxLength, WORLD_FX_KINDS } from "./worldFxEngine";

// The world map's animations are all canvas calls, so they are drawn here onto a stand-in context
// that counts what it is asked to paint (the weather engine's test, components/fx/engine.test.ts).
// What this proves: every kind draws at every moment of its run without throwing, upright and
// sideways, lands on the pin it was given, and is gone at the end. How it looks is the phone check.

beforeAll(() => {
  (globalThis as unknown as { Path2D: unknown }).Path2D = class {};
});

function fakeCanvas() {
  let painted = 0;
  const at: [number, number][] = [];
  const gradient = { addColorStop() {} };
  const paints = new Set(["fill", "stroke", "fillRect", "fillText"]);
  const store: Record<string, unknown> = {};
  const ctx: Record<string, unknown> = new Proxy(store, {
    get(s: Record<string, unknown>, prop: string) {
      if (prop in s) return s[prop];
      if (prop.startsWith("create")) return () => gradient;
      if (prop === "measureText") return (t: string) => ({ width: t.length * 7 });
      if (prop === "translate") return (x: number, y: number) => { at.push([x, y]); };
      return () => { if (paints.has(prop)) painted++; };
    },
    set(s: Record<string, unknown>, prop: string, value) { s[prop] = value; return true; },
  });
  const cv = { width: 0, height: 0, getContext: () => ctx } as unknown as HTMLCanvasElement;
  return { cv, painted: () => painted, reset: () => { painted = 0; at.length = 0; }, at };
}

const PORTRAIT = { width: 375, height: 812, dpr: 2 };
const SIDEWAYS = { width: 812, height: 375, dpr: 2 };
const stage = (w: number, h: number) => ({
  P: [w * 0.6, h * 0.55], home: [w * 0.45, h * 0.4], globe: { cx: w / 2, cy: h / 2, r: Math.min(w, h) * 0.56 },
  pts: [[w * 0.3, h * 0.4, 2012], [w * 0.5, h * 0.45, 2016], [w * 0.62, h * 0.6, 2024, true]],
  eq: [[0, h * 0.62], [w / 2, h * 0.66], [w, h * 0.62]], arc: [[0, h * 0.3], [w, h * 0.3]],
  text: "Iceland is on your map", name: "Iceland", n: 4, km: 10400, year: 2026, years: ["2019", "2026"],
  people: [["IS", "#E07A5F"], ["SA", "#1D9E75"]], prev: ["Europe"], coords: "64.1° N", dates: "14–21 Mar",
});

describe("the world map's one-time animations", () => {
  for (const size of [PORTRAIT, SIDEWAYS]) {
    const label = size.width > size.height ? "sideways" : "upright";
    for (const kind of WORLD_FX_KINDS) {
      it(`${kind} (${label}): draws through its whole run and is gone at the end`, () => {
        const { cv, painted, reset } = fakeCanvas();
        const fx = createWorldFx(cv, size);
        const st = stage(size.width, size.height);
        const len = worldFxLength(kind, st);
        expect(len).toBeGreaterThan(3);
        for (let t = 0.3; t < len - 0.05; t += 0.1) {
          reset();
          expect(fx.still(kind, st, t), `${kind} at ${t.toFixed(1)}s`).toBe(true);
          expect(painted(), `${kind} at ${t.toFixed(1)}s`).toBeGreaterThan(0);
        }
        reset();
        expect(fx.still(kind, st, len + 0.01)).toBe(false);
        expect(painted()).toBe(0);
      });
    }
  }

  it("the landing pin is drawn where the stage says, in the short side's 375 units", () => {
    const { cv, at, reset } = fakeCanvas();
    const fx = createWorldFx(cv, SIDEWAYS);
    reset();
    fx.still("firstPin", { P: [600, 300], text: "x" }, 3.6);
    // Sideways the short side is 375 px, so a unit is a pixel: the pin's tip is at (600, 300).
    expect(at.some(([x, y]) => Math.abs(x - 600) < 0.01 && Math.abs(y - 300) < 0.01)).toBe(true);
  });

  it("draws nothing for a kind it does not know", () => {
    const { cv, painted } = fakeCanvas();
    expect(createWorldFx(cv, PORTRAIT).still("island", stage(375, 812), 2)).toBe(false);
    expect(painted()).toBe(0);
  });
});
