// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, act, cleanup } from "@testing-library/react";

/**
 * Help's messenger waits for the first screen (20 Dec 2026, speed): its script
 * and four calls used to start with the app. Opening Help sooner starts it at once.
 */

const m = vi.hoisted(() => ({ init: vi.fn(() => Promise.resolve(true)), open: vi.fn(() => Promise.resolve(true)) }));
vi.mock("@/lib/help/messenger", () => ({ initMessenger: m.init, openMessenger: m.open, messengerStatus: () => "ready" }));
vi.mock("./HelpSheet", () => ({ default: () => null }));

import HelpHost, { HELP_START_DELAY_MS } from "./HelpHost";
import { HELP_EVENT } from "@/lib/help/unread";

afterEach(() => { cleanup(); vi.useRealTimers(); m.init.mockClear(); m.open.mockClear(); });

describe("Help's messenger and the first screen", () => {
  it("does not start with the app, only once the screen has had time to load", async () => {
    vi.useFakeTimers();
    render(<HelpHost />);
    expect(m.init).not.toHaveBeenCalled();
    await act(async () => { vi.advanceTimersByTime(HELP_START_DELAY_MS + 3100); });
    expect(m.init).toHaveBeenCalledTimes(1);
  });

  it("opening Help before then goes straight to it", async () => {
    vi.useFakeTimers();
    render(<HelpHost />);
    await act(async () => { window.dispatchEvent(new Event(HELP_EVENT)); });
    expect(m.open).toHaveBeenCalledWith("messages");
  });
});
