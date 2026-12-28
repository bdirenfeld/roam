import { describe, it, expect } from "vitest";
import { MIN_COL, colsKey, readSaved, share, trade } from "./colWidths";

describe("dragging the line between two columns", () => {
  it("moves width from one to the other and keeps the pair's total", () => {
    expect(trade(200, 300, 40)).toEqual([240, 260]);
    expect(trade(200, 300, -40)).toEqual([160, 340]);
  });
  it("neither column goes under the minimum, however far the drag", () => {
    expect(trade(200, 300, 900)).toEqual([500 - MIN_COL, MIN_COL]);
    expect(trade(200, 300, -900)).toEqual([MIN_COL, 500 - MIN_COL]);
  });
  it("two columns too narrow for the minimum split evenly at worst; nothing to trade does nothing", () => {
    expect(trade(40, 40, 100)).toEqual([40, 40]);
    expect(trade(0, 0, 50)).toEqual([0, 0]);
    expect(trade(100, 100, NaN)).toEqual([100, 100]);
  });
  it("a width is kept as a share of the table", () => {
    expect(share(250, 1000)).toBe(25);
    expect(share(333, 1000)).toBe(33.3);
    expect(share(100, 0)).toBe(0);
  });
});

describe("what the browser kept", () => {
  it("reads column number to share", () => {
    expect(readSaved('{"0":30,"1":12.5}')).toEqual({ 0: 30, 1: 12.5 });
  });
  it("drops anything that isn't a sane share, and survives rubbish", () => {
    expect(readSaved('{"0":0,"1":100,"2":"20","x":10,"-1":10,"3":15}')).toEqual({ 3: 15 });
    expect(readSaved("not json")).toEqual({});
    expect(readSaved("[1,2]")).toEqual({});
    expect(readSaved(null)).toEqual({});
  });
  it("each table keeps its own, and so does the narrower window with fewer columns", () => {
    expect(new Set([colsKey("people", true), colsKey("people", false), colsKey("trips", true)]).size).toBe(3);
  });
});
