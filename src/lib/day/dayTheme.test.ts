import { describe, expect, it } from "vitest";
import { dayTone, parseDayTheme } from "./dayTheme";

describe("day theme", () => {
  it("is navy unless white was chosen", () => {
    expect(parseDayTheme("white")).toBe("white");
    for (const v of ["navy", null, undefined, "", "dark", 3]) expect(parseDayTheme(v)).toBe("navy");
  });

  it("navy: white open date on navy, no line; white: navy open date on white, a fine line", () => {
    const n = dayTone("navy"), w = dayTone("white");
    expect([n.bg, n.ink, n.line]).toEqual(["#1A1A2E", "#FFFFFF", null]);
    expect([w.bg, w.ink, w.line]).toEqual(["#FFFFFF", "#1A1A2E", "#E6E7EB"]);
    expect(n.today).not.toBe(w.today);
  });
});
