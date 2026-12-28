// @vitest-environment jsdom
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { PeopleList } from "./People";
import { person, snap, trip } from "./fixture";
import { buildModel } from "@/lib/admin/model";
import { colsKey } from "@/lib/admin/colWidths";

// Column widths he can set, like Excel (28 Dec 2026). The browser here has no layout, so every heading is 200 wide in a table of 1,400.
describe("the People table's columns can be resized", () => {
  const m = buildModel(snap([person({ id: "a", name: "Ana" })], [trip({ owner: "a" })]), "2026-12-24", []);
  const show = () => render(<PeopleList m={m} rows={m.people} sel={null} wide pick={() => {}} />);
  const heads = () => screen.getAllByRole("columnheader");
  beforeEach(() => {
    window.localStorage.clear();
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const width = this.tagName === "TABLE" ? 1400 : 200;
      return { width, height: 40, top: 0, left: 0, right: width, bottom: 40, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
    });
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it("a line to drag after every heading but the last", () => {
    show();
    expect(heads()).toHaveLength(8);
    expect(screen.getAllByRole("separator")).toHaveLength(7);
  });

  it("moving a line widens its column, narrows the next, and is remembered", () => {
    show();
    fireEvent.keyDown(screen.getAllByRole("separator")[0], { key: "ArrowRight" });
    expect(heads()[0].style.width).toBe("15.43%"); // 216 of 1,400
    expect(heads()[1].style.width).toBe("13.14%"); // 184 of 1,400
    expect(heads()[2].style.width).toBe("");
    expect(JSON.parse(window.localStorage.getItem(colsKey("people", true))!)).toEqual({ 0: 15.43, 1: 13.14 });
  });

  it("the widths are there the next time the table opens", () => {
    window.localStorage.setItem(colsKey("people", true), JSON.stringify({ 2: 20, 3: 9 }));
    show();
    expect(heads()[2].style.width).toBe("20%");
    expect(heads()[3].style.width).toBe("9%");
  });

  it("a double-click on the line puts the two columns back", () => {
    window.localStorage.setItem(colsKey("people", true), JSON.stringify({ 0: 30, 1: 8, 4: 12 }));
    show();
    fireEvent.doubleClick(screen.getAllByRole("separator")[0]);
    expect(heads()[0].style.width).toBe("");
    expect(heads()[1].style.width).toBe("");
    expect(heads()[4].style.width).toBe("12%");
    expect(JSON.parse(window.localStorage.getItem(colsKey("people", true))!)).toEqual({ 4: 12 });
  });

  it("the phone's list has no lines to drag", () => {
    render(<PeopleList m={m} rows={m.people} sel={null} wide={false} pick={() => {}} />);
    expect(screen.queryAllByRole("separator")).toHaveLength(0);
  });
});
