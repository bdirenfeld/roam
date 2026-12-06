import { describe, it, expect } from "vitest";
import { createFx, fxLength } from "./engine";
import { DAILY_FX_KINDS } from "@/lib/dailyFx/pick";

// The engine is all canvas calls, so it is drawn here onto a stand-in context
// that counts what it is asked to paint. What this proves: every kind the
// rules can pick has a drawing, draws at every moment of its run without
// throwing, and is gone by the end. What it cannot prove is how it looks:
// that is /dev/fx.

function fakeCanvas() {
  let painted = 0;
  const gradient = { addColorStop() {} };
  const paints = new Set(["fill", "stroke", "fillRect", "fillText", "drawImage"]);
  const ctx: Record<string, unknown> = new Proxy({}, {
    get(store: Record<string, unknown>, prop: string) {
      if (prop in store) return store[prop];
      if (prop.startsWith("create")) return () => gradient;
      return () => { if (paints.has(prop)) painted++; };
    },
    set(store: Record<string, unknown>, prop: string, value) { store[prop] = value; return true; },
  });
  const cv = { width: 0, height: 0, getContext: () => ctx } as unknown as HTMLCanvasElement;
  return { cv, painted: () => painted, reset: () => { painted = 0; } };
}

const SIZE = { width: 375, height: 812, dpr: 2 };

describe("the once-a-day animations", () => {
  it("sizes the canvas to the screen", () => {
    const { cv } = fakeCanvas();
    createFx(cv, { width: 390, height: 844, dpr: 3 });
    // Capped at two device pixels per point: a sharper canvas only costs frames.
    expect([cv.width, cv.height]).toEqual([780, 1688]);
  });

  for (const kind of DAILY_FX_KINDS) {
    it(`${kind}: draws through its whole run and is gone at the end`, () => {
      const { cv, painted, reset } = fakeCanvas();
      const fx = createFx(cv, SIZE);
      const len = fxLength(kind);
      for (let t = 0.1; t < len - 0.05; t += 0.1) {
        reset();
        fx.still(kind, t);
        expect(painted(), `${kind} at ${t.toFixed(1)}s`).toBeGreaterThan(0);
      }
      reset();
      fx.still(kind, len + 0.01);
      expect(painted()).toBe(0);
    });
  }

  it("draws nothing for a kind it does not know", () => {
    const { cv, painted } = fakeCanvas();
    createFx(cv, SIZE).still("halloween", 2);
    expect(painted()).toBe(0);
  });
});
