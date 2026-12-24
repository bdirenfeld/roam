// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";

const rpc = vi.hoisted(() => vi.fn(() => Promise.resolve({ error: null })));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ rpc }) }));
import OpenMark from "./OpenMark";

beforeEach(() => { vi.useFakeTimers(); sessionStorage.clear(); rpc.mockClear(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });
describe("counting a visit", () => {
  it("once per visit, after the first screen, and again after half an hour away", () => {
    render(<OpenMark />);
    expect(rpc).not.toHaveBeenCalled();
    vi.advanceTimersByTime(5000);
    expect(rpc).toHaveBeenCalledWith("mark_open");
    document.dispatchEvent(new Event("visibilitychange")); vi.advanceTimersByTime(5000);
    expect(rpc).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(31 * 60 * 1000);
    document.dispatchEvent(new Event("visibilitychange")); vi.advanceTimersByTime(5000);
    expect(rpc).toHaveBeenCalledTimes(2);
  });
});
