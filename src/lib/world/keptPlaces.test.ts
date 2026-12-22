import { describe, expect, it } from "vitest";
import { keepPlaces, keptPlaces } from "./keptPlaces";

describe("keptPlaces: what the world map last showed against a page fetched ahead", () => {
  it("wins over a page fetched before it, or while it was saving", () => {
    keepPlaces("u1", [{ id: "w" }] as never, [], 100_000);
    expect(keptPlaces("u1", 60_000)?.wishlist).toHaveLength(1);
    expect(keptPlaces("u1", 101_000)?.wishlist).toHaveLength(1);
  });
  it("gives way to a later page, and to another person", () => {
    keepPlaces("u1", [], [], 100_000);
    expect(keptPlaces("u1", 110_000)).toBeNull();
    expect(keptPlaces("u2", 60_000)).toBeNull();
  });
});
