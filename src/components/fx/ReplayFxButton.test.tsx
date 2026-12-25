// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup, act } from "@testing-library/react";
import ReplayFxButton from "./ReplayFxButton";
import { localDateKey } from "@/lib/dailyFx/pick";

// The play button on the day's map (25 Dec 2026, Brennan): there only when an
// animation played today, and a tap asks for it once more.
const KEY = "roam:dailyFx:played";
const today = localDateKey(new Date());
const keep = (...done: string[]) => window.localStorage.setItem(KEY, JSON.stringify({ date: today, done }));

afterEach(() => { cleanup(); window.localStorage.clear(); });

describe("ReplayFxButton", () => {
  it("nothing played today: no button", () => {
    render(<ReplayFxButton tripId="trip-a" dayDate={today} />);
    expect(screen.queryByTestId("replay-fx")).toBeNull();
  });

  it("yesterday's note does not count", () => {
    window.localStorage.setItem(KEY, JSON.stringify({ date: "2020-01-01", done: ["trip-a:sun"] }));
    render(<ReplayFxButton tripId="trip-a" dayDate={today} />);
    expect(screen.queryByTestId("replay-fx")).toBeNull();
  });

  it("this journey's weather played today: the button, and a tap asks for a replay", () => {
    keep("trip-a:rain");
    const asked = vi.fn();
    window.addEventListener("roam:dailyfx-replay", asked);
    render(<ReplayFxButton tripId="trip-a" dayDate={today} />);
    fireEvent.click(screen.getByTestId("replay-fx"));
    expect(asked).toHaveBeenCalledTimes(1);
    window.removeEventListener("roam:dailyfx-replay", asked);
  });

  it("not on another day of the journey, and not on another journey", () => {
    keep("trip-a:rain");
    render(<ReplayFxButton tripId="trip-a" dayDate="2020-01-01" />);
    expect(screen.queryByTestId("replay-fx")).toBeNull();
    cleanup();
    render(<ReplayFxButton tripId="trip-b" dayDate={today} />);
    expect(screen.queryByTestId("replay-fx")).toBeNull();
  });

  it("appears when the animation ends, without a reload", () => {
    render(<ReplayFxButton tripId="trip-a" dayDate={today} />);
    expect(screen.queryByTestId("replay-fx")).toBeNull();
    keep("trip-a:sun");
    act(() => { window.dispatchEvent(new Event("roam:dailyfx-played")); });
    expect(screen.queryByTestId("replay-fx")).not.toBeNull();
  });
});
