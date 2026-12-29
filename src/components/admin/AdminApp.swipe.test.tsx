// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import AdminApp from "./AdminApp";
import { madeUp } from "./fixture";

const T = "2026-12-24", snapshot = madeUp(60, T), NONE: string[] = [];
beforeEach(() => {
  sessionStorage.clear(); localStorage.clear();
  window.matchMedia = ((q: string) => ({ matches: window.innerWidth >= Number(/(\d+)px/.exec(q)?.[1] ?? 0), addEventListener() {}, removeEventListener() {} })) as never;
  window.scrollTo = (() => {}) as never;
  vi.stubGlobal("fetch", async () => new Response("{}"));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const show = (width: number) => { Object.defineProperty(window, "innerWidth", { value: width, configurable: true }); render(<AdminApp snapshot={snapshot} today={T} leaveOut={NONE} waiting={0} />); };
const tab = () => document.querySelector("header nav button[aria-pressed=true]")!.textContent!.replace(/\d+$/, "");
const list = () => document.querySelector(".tabs button[aria-pressed=true]")?.textContent?.replace(/[\d,]+$/, "") ?? null;
const swipe = (dx: number, dy = 0, on: Element = document.querySelector(".adm")!) => {
  fireEvent.touchStart(on, { touches: [{ clientX: 200, clientY: 300 }] });
  fireEvent.touchEnd(on, { changedTouches: [{ clientX: 200 + dx, clientY: 300 + dy }] });
};

describe("swiping between menus on a phone", () => {
  it("a swipe left goes on to the next tab, a swipe right comes back, and the ends stop", () => {
    show(375);
    expect(tab()).toBe("Dashboard");
    swipe(120);
    expect(tab()).toBe("Dashboard");
    swipe(-120); expect(tab()).toBe("People");
    for (let i = 0; i < 12 && tab() === "People"; i++) swipe(120);
    expect(tab()).toBe("Dashboard");
  });
  it("on Trips it moves along the row of lists first, then on to Messages", () => {
    show(375);
    fireEvent.click(screen.getByRole("button", { name: "Trips" }));
    const first = list();
    expect(first).not.toBeNull();
    swipe(-120);
    expect(tab()).toBe("Trips");
    expect(list()).not.toBe(first);
    for (let i = 0; i < 12 && tab() === "Trips"; i++) swipe(-120);
    expect(tab()).toBe("Messages");
  });
  it("scrolling up and down, or a short drag, changes nothing", () => {
    show(375);
    swipe(-120, 200); swipe(-30);
    expect(tab()).toBe("Dashboard");
  });
  it("a swipe that starts in the search box is left alone", () => {
    show(375);
    fireEvent.click(screen.getByRole("button", { name: "Trips" }));
    const was = list();
    swipe(-120, 0, screen.getByRole("searchbox"));
    expect(list()).toBe(was);
  });
  it("does nothing on a computer", () => {
    show(1500);
    swipe(-120);
    expect(tab()).toBe("Dashboard");
  });
});
