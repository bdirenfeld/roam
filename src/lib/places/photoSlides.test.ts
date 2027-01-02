import { describe, expect, it } from "vitest";
import { askFor, photoSlides } from "./photoSlides";

describe("a gallery before every photo is bought (1 Jan 2027)", () => {
  it("the cover is in, two more wait: three slides, and nothing is asked for the cover", () => {
    const a = { urls: ["a"], tried: 1, total: 3 };
    expect(photoSlides(a)).toEqual(["a", null, null]);
    expect(askFor(a, 0)).toBeNull();
    expect(askFor(a, 1)).toBe(2);
    expect(askFor(a, 2)).toBe(3);
    expect(askFor(a, 3)).toBeNull();
  });
  it("a place with one photo is one slide, and a swipe asks for nothing", () => {
    const a = { urls: ["a"], tried: 1, total: 1 };
    expect(photoSlides(a)).toEqual(["a"]);
    expect(askFor(a, 1)).toBeNull();
  });
  it("a photo Google refused is not a slide and is not asked for again", () => {
    // Two tried, one came back; the place has three.
    const a = { urls: ["a"], tried: 2, total: 3 };
    expect(photoSlides(a)).toEqual(["a", null]);
    expect(askFor(a, 1)).toBe(3);
  });
  it("never more than three, whatever Google says it has; an unknown total shows what is held", () => {
    expect(photoSlides({ urls: ["a"], tried: 1, total: 10 })).toEqual(["a", null, null]);
    expect(photoSlides({ urls: ["a", "b"], tried: 2, total: null })).toEqual(["a", "b"]);
    expect(photoSlides({ urls: [], tried: 0, total: 0 })).toEqual([]);
  });
});
