import { describe, it, expect } from "vitest";
import { whereToStayHref } from "./search";

describe("Where to stay, by the journey menu's own path", () => {
  it("the phone's Map screen, or the computer's Plan", () => {
    expect(whereToStayHref("fa33c1cc", false)).toBe("/trips/fa33c1cc/map?stays=1");
    expect(whereToStayHref("fa33c1cc", true)).toBe("/trips/fa33c1cc/plan?stays=1");
  });
});
