// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, act, fireEvent } from "@testing-library/react";

// "Add Roam to home screen" (29 Nov 2026, mock approved): the first landing on a trip, a beat
// after it arrives; "Later" waits 30 days; never from the home screen.
const nav = vi.hoisted(() => ({ path: "/trips/jp/days/d1" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.path }));
const funnel = vi.hoisted(() => ({ events: [] as string[] }));
vi.mock("@/lib/funnel", async (orig) => ({ ...(await orig<typeof import("@/lib/funnel")>()), funnelEvent: (e: string) => funnel.events.push(e) }));

import InstallBanner from "./InstallBanner";
import { INSTALL_KEY } from "@/lib/install/installPrompt";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
let standalone = false;

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  funnel.events = [];
  nav.path = "/trips/jp/days/d1";
  standalone = false;
  window.matchMedia = vi.fn().mockImplementation(() => ({ matches: standalone })) as unknown as typeof window.matchMedia;
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

const ua = (s: string) => vi.spyOn(navigator, "userAgent", "get").mockReturnValue(s);
const wait = () => act(() => { vi.advanceTimersByTime(1500); });
function androidPrompt(outcome: "accepted" | "dismissed") {
  const e = new Event("beforeinstallprompt") as Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
  e.prompt = vi.fn(async () => {});
  e.userChoice = Promise.resolve({ outcome });
  act(() => { window.dispatchEvent(e); });
  return e;
}

describe("Add Roam to home screen", () => {
  it("iPhone: on the first trip landing, after a beat, Safari's four taps", async () => {
    ua(IPHONE);
    render(<InstallBanner />);
    expect(screen.queryByRole("dialog")).toBeNull();
    await wait();
    const card = screen.getByRole("dialog", { name: "Add Roam to home screen" });
    expect(Array.from(card.querySelectorAll("li[aria-label]")).map((l) => l.getAttribute("aria-label"))).toEqual(["More", "Share", "Add to Home Screen", "Add"]);
    expect(funnel.events).toEqual(["install_shown"]);
  });
  it("Android: Yes opens the phone's own install; accepted ends it for good", async () => {
    ua(ANDROID);
    render(<InstallBanner />);
    const e = androidPrompt("accepted");
    await wait();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Yes" })); });
    expect(e.prompt).toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(JSON.parse(localStorage.getItem(INSTALL_KEY)!)).toMatchObject({ done: true });
    expect(funnel.events).toContain("install_accepted");
  });
  it("Android without the browser's prompt (already installed, or a browser that can't) shows nothing", async () => {
    ua(ANDROID);
    render(<InstallBanner />);
    await wait();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("Later hides it and remembers when", async () => {
    ua(IPHONE);
    render(<InstallBanner />);
    await wait();
    fireEvent.click(screen.getByRole("button", { name: "Later" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(JSON.parse(localStorage.getItem(INSTALL_KEY)!).later).toBeGreaterThan(0);
    cleanup();
    render(<InstallBanner />);
    await wait();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("never when Roam is opened from the home screen, and never off a trip", async () => {
    ua(IPHONE);
    standalone = true;
    render(<InstallBanner />);
    await wait();
    expect(screen.queryByRole("dialog")).toBeNull();
    cleanup();
    standalone = false;
    nav.path = "/trips";
    render(<InstallBanner />);
    await wait();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
