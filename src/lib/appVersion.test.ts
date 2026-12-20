import { describe, it, expect } from "vitest";
import { isOutdated } from "./appVersion";

describe("isOutdated: an open app moves onto a newer deploy (20 Dec 2026)", () => {
  it("a different live build means this one is old", () => {
    expect(isOutdated("08bd2d7aaaaa", "5124f13bbbbb")).toBe(true);
  });
  it("the same build is current", () => {
    expect(isOutdated("5124f13bbbbb", "5124f13bbbbb")).toBe(false);
  });
  it("never reloads on a guess: no build known on either side", () => {
    expect(isOutdated("", "5124f13bbbbb")).toBe(false);
    expect(isOutdated("5124f13bbbbb", null)).toBe(false);
    expect(isOutdated(undefined, undefined)).toBe(false);
  });
});
