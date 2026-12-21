// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook } from "@testing-library/react";
const s = vi.hoisted(() => ({ bases: vi.fn(() => ["b"]) }));
vi.mock("@/lib/find/gaps", () => ({ findBases: s.bases, FIND_CATEGORIES: [{ subType: "museum" }] }));
vi.mock("@/lib/find/request", () => ({ warmPlan: () => [{ base: "b", subType: "museum", mode: "x" }], findRequest: () => ({}) }));
import { useWarmFind } from "./useWarmFind";

const ask = vi.fn(async () => ({}));
beforeEach(() => { vi.useFakeTimers(); vi.clearAllMocks(); localStorage.clear(); vi.stubGlobal("fetch", ask); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("getting Find ready", () => {
  it("does no work until the screen has settled, then once a day", async () => {
    const one = renderHook(() => useWarmFind({ id: "t1", end_date: "2099-04-05" }, []));
    expect(s.bases).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(4100);
    expect(ask).toHaveBeenCalledTimes(1);
    one.unmount();
    renderHook(() => useWarmFind({ id: "t1", end_date: "2099-04-05" }, []));
    await vi.advanceTimersByTimeAsync(4100);
    expect(ask).toHaveBeenCalledTimes(1);
  });
  it("left before it began: the next visit starts it", async () => {
    renderHook(() => useWarmFind({ id: "t2", end_date: "2099-04-05" }, [])).unmount();
    await vi.advanceTimersByTimeAsync(5000);
    expect(ask).not.toHaveBeenCalled();
    renderHook(() => useWarmFind({ id: "t2", end_date: "2099-04-05" }, []));
    await vi.advanceTimersByTimeAsync(4100);
    expect(ask).toHaveBeenCalledTimes(1);
  });
});
