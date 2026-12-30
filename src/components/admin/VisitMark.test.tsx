// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";

const rpc = vi.hoisted(() => vi.fn(() => Promise.resolve({ error: null })));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ rpc }) }));
import VisitMark from "./VisitMark";

const hide = (v: boolean) => Object.defineProperty(document, "visibilityState", { value: v ? "hidden" : "visible", configurable: true });
beforeEach(() => { vi.useFakeTimers(); rpc.mockClear(); hide(false); window.history.pushState({}, "", "/trips"); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("keeping a visit", () => {
  it("names the screen once, then only nudges; a new screen is named again", () => {
    render(<VisitMark />);
    expect(rpc).not.toHaveBeenCalled();
    vi.advanceTimersByTime(5000);
    expect(rpc).toHaveBeenLastCalledWith("mark_visit", { screen: "journeys" });
    vi.advanceTimersByTime(60000);
    expect(rpc).toHaveBeenLastCalledWith("mark_visit", { screen: null });
    window.history.pushState({}, "", "/trips/abc/map");
    vi.advanceTimersByTime(60000);
    expect(rpc).toHaveBeenLastCalledWith("mark_visit", { screen: "map" });
  });
  it("sends nothing while Roam is in the background, and at once on coming back", () => {
    render(<VisitMark />);
    vi.advanceTimersByTime(5000);
    hide(true); rpc.mockClear();
    vi.advanceTimersByTime(5 * 60000);
    expect(rpc).not.toHaveBeenCalled();
    hide(false); document.dispatchEvent(new Event("visibilitychange"));
    expect(rpc).toHaveBeenCalledTimes(1);
  });
  it("stops when it is taken away", () => {
    const { unmount } = render(<VisitMark />);
    unmount(); vi.advanceTimersByTime(10 * 60000);
    expect(rpc).not.toHaveBeenCalled();
  });
});
