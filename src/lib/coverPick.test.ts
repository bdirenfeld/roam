import { describe, it, expect } from "vitest";
import { pickCover } from "./coverPick";

const r = (alt: string, url: string) => ({ alt_description: alt, urls: { regular: url } });

describe("pickCover: a journey's cover shows the place (20 Dec 2026)", () => {
  it("skips the Palm Springs DeLorean shoot for the desert", () => {
    expect(pickCover([
      r("woman sitting on the gray vehicle", "delorean"),
      r("Palm Springs is a desert resort city in Riverside County, California", "city"),
    ])).toBe("city");
  });
  it("skips rooms and people, keeps landscapes", () => {
    expect(pickCover([r("a room with a lot of books on the shelves", "a"), r("man riding on quad bike on road", "b"), r("brown mountain during daytime", "c")])).toBe("c");
  });
  it("a man-made word inside another word is not a person (Germany, Manhattan)", () => {
    expect(pickCover([r("Manhattan skyline at dusk", "nyc")])).toBe("nyc");
  });
  it("falls back to the first when every result is off-place, and to null with none", () => {
    expect(pickCover([r("woman on a beach", "x"), r("couple at dinner", "y")])).toBe("x");
    expect(pickCover([])).toBeNull();
    expect(pickCover(undefined)).toBeNull();
  });
});
