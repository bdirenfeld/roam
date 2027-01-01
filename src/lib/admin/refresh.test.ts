// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { PULL_PX, STALE_MS, atTop, isStale, pulled, stampText } from "./refresh";

describe("keeping the admin current", () => {
  it("reads again on coming back only when the screen is old", () => {
    expect(isStale(1000, 1000 + STALE_MS - 1)).toBe(false);
    expect(isStale(1000, 1000 + STALE_MS)).toBe(true);
    expect(isStale(null, 9e12)).toBe(false);
  });

  it("takes a long pull down as a refresh, and nothing else", () => {
    expect(pulled(0, PULL_PX)).toBe(true);
    expect(pulled(10, 120)).toBe(true);
    expect(pulled(0, PULL_PX - 1)).toBe(false);
    expect(pulled(80, 100)).toBe(false);
    expect(pulled(0, -200)).toBe(false);
  });

  it("says when it was last read, on a twelve-hour clock", () => {
    const at = (h: number, m: number) => new Date(2027, 0, 1, h, m).getTime();
    expect(stampText(at(14, 14))).toBe("Updated 2:14 pm");
    expect(stampText(at(0, 5))).toBe("Updated 12:05 am");
    expect(stampText(at(12, 0))).toBe("Updated 12:00 pm");
    expect(stampText(at(9, 30))).toBe("Updated 9:30 am");
  });

  it("is a pull only when nothing above the finger is scrolled down", () => {
    const root = document.createElement("div"), list = document.createElement("div"), row = document.createElement("div");
    root.append(list); list.append(row);
    expect(atTop(row, root, 0)).toBe(true);
    expect(atTop(row, root, 40)).toBe(false);
    list.scrollTop = 12;
    expect(atTop(row, root, 0)).toBe(false);
  });
});
