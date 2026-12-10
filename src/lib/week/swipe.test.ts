import { describe, it, expect } from "vitest";
import { wheelPage, arrowKeyPage, turnPage, swipeStart, SWIPE_PX, GESTURE_GAP_MS, type SwipeState, type WheelIn } from "./swipe";

/** Feed a stream of sideways deltas, 16 ms apart, and count the pages turned. */
function run(deltas: number[], opts: Partial<WheelIn> = {}, start = 0, state: SwipeState = swipeStart) {
  let s = state; const steps: number[] = []; const consumed: boolean[] = [];
  deltas.forEach((dx, i) => {
    const out = wheelPage(s, { dx, dy: 0, t: start + i * 16, canScrollLeft: false, canScrollRight: false, ...opts });
    s = out.state; if (out.step) steps.push(out.step); consumed.push(out.consume);
  });
  return { s, steps, consumed };
}

describe("wheelPage", () => {
  it("one swipe right turns one week forward, even with a long momentum tail", () => {
    const tail = [20, 25, 30, 30, 25, 20, 15, 12, 10, 8, 6, 5, 4, 3, 2, 2, 1, 1, 1, 1];
    expect(run(tail).steps).toEqual([1]);
  });

  it("a swipe left turns back", () => {
    expect(run([-30, -30, -30]).steps).toEqual([-1]);
  });

  it("a small nudge under the threshold does nothing", () => {
    expect(run([10, 10, 10]).steps).toEqual([]);
    expect(10 * 3).toBeLessThan(SWIPE_PX);
  });

  it("a second swipe after a quiet gap turns again", () => {
    const first = run([30, 30, 30]);
    const second = run([30, 30, 30], {}, 3 * 16 + GESTURE_GAP_MS + 50, first.s);
    expect([...first.steps, ...second.steps]).toEqual([1, 1]);
  });

  it("scrolling the hours up and down is never a page turn", () => {
    let s = swipeStart; const steps: number[] = [];
    for (let i = 0; i < 20; i++) {
      const o = wheelPage(s, { dx: 8, dy: 40, t: i * 16, canScrollLeft: false, canScrollRight: false });
      s = o.state; if (o.step) steps.push(o.step);
      expect(o.consume).toBe(false);
    }
    expect(steps).toEqual([]);
  });

  it("a grid wider than the window scrolls sideways first, and the browser keeps the event", () => {
    const r = run([30, 30, 30, 30], { canScrollRight: true });
    expect(r.steps).toEqual([]);
    expect(r.consumed.every((c) => !c)).toBe(true);
  });

  it("at the grid's edge the same swipe turns the page and is kept from the browser's Back", () => {
    const r = run([30, 30, 30], { canScrollLeft: true });
    expect(r.steps).toEqual([1]);
    expect(r.consumed.every(Boolean)).toBe(true);
  });
});

describe("arrowKeyPage", () => {
  const k = { alt: false, ctrl: false, meta: false, shift: false, busy: false };
  it("bare left and right arrows page", () => {
    expect(arrowKeyPage({ ...k, key: "ArrowLeft" })).toBe(-1);
    expect(arrowKeyPage({ ...k, key: "ArrowRight" })).toBe(1);
  });
  it("leaves typing, the map, and shortcuts alone", () => {
    expect(arrowKeyPage({ ...k, key: "ArrowRight", busy: true })).toBe(0);
    expect(arrowKeyPage({ ...k, key: "ArrowRight", meta: true })).toBe(0);
    expect(arrowKeyPage({ ...k, key: "ArrowLeft", alt: true })).toBe(0);
    expect(arrowKeyPage({ ...k, key: "ArrowLeft", shift: true })).toBe(0);
    expect(arrowKeyPage({ ...k, key: "ArrowUp" })).toBe(0);
  });
});

describe("turnPage", () => {
  it("stays inside the journey", () => {
    expect(turnPage(0, -1, 2)).toBe(0);
    expect(turnPage(0, 1, 2)).toBe(1);
    expect(turnPage(1, 1, 2)).toBe(1);
  });
});
