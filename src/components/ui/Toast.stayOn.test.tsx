// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, act, cleanup } from "@testing-library/react";

// "Journey planned · Undo" stays while the journey is open (19 Dec 2026, Brennan):
// no timer; it goes on Undo, when another toast takes its place, or on leaving the journey.
let pathname = "/trips/t1/map";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

import { ToastProvider, useToast, STAY_GRACE_MS, type ToastOptions } from "./Toast";

function Host({ opts, other }: { opts: ToastOptions; other?: ToastOptions }) {
  const { toast } = useToast();
  return (
    <>
      <button type="button" onClick={() => toast(opts)}>show</button>
      {other && <button type="button" onClick={() => toast(other)}>other</button>}
    </>
  );
}

const app = (opts: ToastOptions, other?: ToastOptions) => <ToastProvider><Host opts={opts} other={other} /></ToastProvider>;

afterEach(() => { cleanup(); pathname = "/trips/t1/map"; vi.useRealTimers(); });

describe("a toast that stays (stayOn)", () => {
  it("has no timer: still there a minute later", () => {
    vi.useFakeTimers();
    render(app({ message: "Journey planned", undo: () => {}, stayOn: "/trips/t1" }));
    fireEvent.click(screen.getByText("show"));
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(screen.getByRole("status").textContent).toContain("Journey planned");
  });

  it("stays from the map to a day of the same journey, and goes on leaving it", () => {
    const { rerender } = render(app({ message: "Journey planned", undo: () => {}, stayOn: "/trips/t1" }));
    fireEvent.click(screen.getByText("show"));
    pathname = "/trips/t1/days/d3";
    rerender(app({ message: "Journey planned", undo: () => {}, stayOn: "/trips/t1" }));
    expect(screen.queryByRole("status")).not.toBeNull();
    pathname = "/trips";
    rerender(app({ message: "Journey planned", undo: () => {}, stayOn: "/trips/t1" }));
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("Undo runs once and closes it", () => {
    const undo = vi.fn();
    render(app({ message: "Journey planned", undo, stayOn: "/trips/t1" }));
    fireEvent.click(screen.getByText("show"));
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(undo).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("a change that says what it did takes its place", () => {
    render(app({ message: "Journey planned", undo: () => {}, stayOn: "/trips/t1" }, { message: "Deleted Uffizi Gallery", undo: () => {} }));
    fireEvent.click(screen.getByText("show"));
    fireEvent.click(screen.getByText("other"));
    expect(screen.getByRole("status").textContent).toContain("Deleted Uffizi Gallery");
    expect(screen.getByRole("status").textContent).not.toContain("Journey planned");
  });
});

// Brennan, 20 Dec 2026: the bar "just sticks around, doesn't go away".
describe("a staying toast goes on a tap elsewhere, once the ending has had its time", () => {
  it("a tap during the ending keeps Undo; a tap after it closes the bar; a tap on the bar does not", () => {
    vi.useFakeTimers();
    render(app({ message: "Journey planned", undo: () => {}, stayOn: "/trips/t1" }));
    fireEvent.click(screen.getByText("show"));
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("status")).not.toBeNull();
    act(() => { vi.advanceTimersByTime(STAY_GRACE_MS + 10); });
    fireEvent.pointerDown(screen.getByRole("status"));
    expect(screen.queryByRole("status")).not.toBeNull();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("status")).toBeNull();
  });
});
