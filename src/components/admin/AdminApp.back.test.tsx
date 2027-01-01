// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor, act } from "@testing-library/react";
import AdminApp from "./AdminApp";
import { madeUp } from "./fixture";
import { readPlace } from "@/lib/admin/place";

/**
 * 1 Jan 2027, from his phone: Back left the admin for the regular app from everywhere but one list, and the
 * numbers were only ever as fresh as the moment the admin was opened, with no way to pull the page down.
 */
const T = "2026-12-24", snapshot = madeUp(120, T), NONE: string[] = [];
let wideScreen = true, fresh: unknown = null, asked = 0;
beforeEach(() => {
  sessionStorage.clear(); wideScreen = true; fresh = null; asked = 0;
  window.history.pushState({}, "", "/admin");
  window.matchMedia = (() => ({ matches: wideScreen, addEventListener() {}, removeEventListener() {} })) as never;
  window.scrollTo = (() => {}) as never;
  vi.stubGlobal("fetch", async (url: string) => {
    if (String(url).startsWith("/api/admin/snapshot")) { asked++; return fresh ? new Response(JSON.stringify(fresh)) : new Response("{}", { status: 503 }); }
    return new Response(JSON.stringify({ days: [], saved: [] }));
  });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const show = () => render(<AdminApp snapshot={snapshot} today={T} leaveOut={NONE} waiting={2} />);
const tabOn = () => Array.from(document.querySelectorAll<HTMLElement>("header nav button[aria-pressed=true]")).map((b) => b.textContent);
const tap = (name: string) => fireEvent.click(Array.from(document.querySelectorAll<HTMLElement>("header nav button")).find((b) => b.textContent!.startsWith(name))!);
const goBack = () => act(() => { window.history.back(); });

describe("the phone's Back inside the admin", () => {
  it("returns to the tab he was on, one step at a time, and ends on the Dashboard", async () => {
    show();
    tap("People"); tap("Trips");
    expect(tabOn()).toEqual(["Trips"]);
    goBack();
    await waitFor(() => expect(tabOn()).toEqual(["People"]));
    goBack();
    await waitFor(() => expect(tabOn()).toEqual(["Dashboard"]));
    // Nothing of the admin's is left under the Dashboard: the next Back leaves.
    expect(readPlace(window.history.state)?.from).toBeNull();
  });

  it("Dashboard and a tab, back and forth, never pile up", async () => {
    show();
    const start = window.history.length;
    tap("People");
    const one = window.history.length;
    expect(one).toBe(start + 1);
    tap("Dashboard");
    await waitFor(() => expect(readPlace(window.history.state)?.tab).toBe("Dashboard"));
    expect(tabOn()).toEqual(["Dashboard"]);
    tap("People");
    expect(window.history.length).toBe(one);
    expect(tabOn()).toEqual(["People"]);
  });

  it("closes the person he opened and stays on the list", async () => {
    wideScreen = false;
    show();
    tap("People");
    fireEvent.click(document.querySelector<HTMLElement>(".mid .bx button.row")!);
    await waitFor(() => expect(screen.getByRole("dialog")).toBeTruthy());
    goBack();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(tabOn()).toEqual(["People"]);
  });

  it("the window's own Close steps the history back too, so the next Back is not a dead press", async () => {
    wideScreen = false;
    show();
    tap("People");
    fireEvent.click(document.querySelector<HTMLElement>(".mid .bx button.row")!);
    await waitFor(() => expect(screen.getByRole("dialog")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(readPlace(window.history.state)?.over).toBeNull());
    goBack();
    await waitFor(() => expect(tabOn()).toEqual(["Dashboard"]));
  }, 20000);

  it("opened again on a list (after looking at a trip), Back goes to the Dashboard before it leaves", async () => {
    sessionStorage.setItem("roam-admin-place", JSON.stringify({ tab: "Trips", trips: "Upcoming" }));
    show();
    await waitFor(() => expect(tabOn()).toEqual(["Trips"]));
    goBack();
    await waitFor(() => expect(tabOn()).toEqual(["Dashboard"]));
  });
});

describe("keeping the admin current", () => {
  it("says when it was last read, and a tap on that reads everything again", async () => {
    show();
    const up = await waitFor(() => screen.getByRole("button", { name: /^Updated \d+:\d\d [ap]m/ }));
    expect(screen.getByRole("link", { name: "Feedback · 2" })).toBeTruthy();
    fresh = { snapshot: madeUp(40, T), today: T, waiting: 5 };
    fireEvent.click(up);
    await waitFor(() => expect(screen.getByRole("link", { name: "Feedback · 5" })).toBeTruthy());
    expect(asked).toBe(1);
  });

  it("a read that fails says so and leaves the screen as it was", async () => {
    show();
    fireEvent.click(await waitFor(() => screen.getByRole("button", { name: /^Updated/ })));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Couldn't refresh. Try again."));
    expect(screen.getByRole("link", { name: "Feedback · 2" })).toBeTruthy();
  });

  it("reads again by itself on coming back to it, once what is on screen is old", async () => {
    show();
    await waitFor(() => screen.getByRole("button", { name: /^Updated/ }));
    fresh = { snapshot: madeUp(40, T), today: T, waiting: 7 };
    // Back at once: still fresh, nothing is asked.
    fireEvent(window, new Event("focus"));
    expect(asked).toBe(0);
    const now = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(now + 60_000);
    fireEvent(window, new Event("focus"));
    await waitFor(() => expect(screen.getByRole("link", { name: "Feedback · 7" })).toBeTruthy());
    vi.restoreAllMocks();
  });

  it("on a phone, a pull down from the top reads again", async () => {
    wideScreen = false;
    show();
    fresh = { snapshot: madeUp(40, T), today: T, waiting: 9 };
    const page = document.querySelector<HTMLElement>(".adm")!, at = (y: number) => ({ touches: [{ clientX: 100, clientY: y }], changedTouches: [{ clientX: 100, clientY: y }] });
    fireEvent.touchStart(page, at(120)); fireEvent.touchMove(page, at(230));
    expect(screen.getByRole("status").textContent).toBe("Let go to refresh");
    fireEvent.touchEnd(page, at(230));
    await waitFor(() => expect(screen.getByRole("link", { name: /Feedback · 9/ })).toBeTruthy());
  });
});
