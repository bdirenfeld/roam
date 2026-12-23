// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { dressPin, pileUp, type Numbered } from "./dayLook";

const pin = () => { const el = document.createElement("div"); el.appendChild(document.createElement("div")); return el; };
const item = (id: string, number: number, x: number, starred = false): Numbered => { const p = pin(); dressPin(p, { role: "stop", number, starred }); return { id, number, starred, pin: p, x, y: 0 }; };
const label = (i: Numbered) => i.pin.querySelector("[data-day-number]")!.textContent;

describe("a pin on the picked day", () => {
  it("takes a number and a star, and gives both back when every day shows again", () => {
    const p = pin();
    dressPin(p, { role: "stop", number: 3, starred: true });
    expect([p.querySelector("[data-day-number]")?.textContent, !!p.querySelector("[data-day-star]"), p.style.zIndex]).toEqual(["3", true, "1"]);
    dressPin(p, { role: "stop", number: 1 }); // moved to the front of the day: renumbered, not doubled
    expect(p.querySelectorAll("[data-day-number]")).toHaveLength(1);
    expect([p.querySelector("[data-day-number]")?.textContent, p.querySelector("[data-day-star]")]).toEqual(["1", null]);
    dressPin(p, { role: null });
    expect([p.children.length, p.style.zIndex]).toEqual([1, ""]);
  });
});

describe("pins on top of each other", () => {
  it("become the first, named for all of them, and come apart again", () => {
    const [a, b, c] = [item("a", 2, 0), item("b", 3, 20), item("c", 4, 40)], far = item("d", 1, 300);
    expect(Array.from(pileUp([c, a, far, b]))).toEqual([["a", ["a", "b", "c"]]]);
    expect([label(a), label(far)]).toEqual(["2 – 4", "1"]);
    expect([a, b, c, far].map((i) => i.pin.style.visibility)).toEqual(["", "hidden", "hidden", ""]);
    expect(pileUp([a, { ...b, x: 100 }, { ...c, x: 200 }, far]).size).toBe(0);
    expect([a, b, c].map((i) => [label(i), i.pin.style.visibility])).toEqual([["2", ""], ["3", ""], ["4", ""]]);
  });
  it("the starred bed never disappears into a pile; in and out of it the same day is one pin", () => {
    const stop = item("s", 2, 0), bedIn = item("h1", 3, 4, true), bedOut = item("h2", 6, 4, true);
    pileUp([stop, bedIn, bedOut]);
    expect([stop, bedIn, bedOut].map((i) => i.pin.style.visibility)).toEqual(["", "", "hidden"]);
    expect(label(bedIn)).toBe("3 · 6");
  });
});
