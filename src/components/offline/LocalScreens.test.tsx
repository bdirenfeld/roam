// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { useContext, useSyncExternalStore } from "react";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";

/** The in-app router (20 Dec 2026, phone-first step 2): a screen on this phone opens without the server. */
const s = vi.hoisted(() => ({
  next: { push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), refresh: vi.fn(), back: vi.fn(), forward: vi.fn() },
  tree: ["trips", "t", "days", "d1"], here: true, trip: { refresh: vi.fn() }, list: vi.fn(),
  subs: new Set<() => void>(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => s.next,
  useSelectedLayoutSegments: () => s.tree,
  usePathname: () => useSyncExternalStore((f) => { s.subs.add(f); return () => { s.subs.delete(f); }; }, () => window.location.pathname),
}));
vi.mock("@/lib/offline/tripSync", () => {
  const copy = { trip: { id: "t", notes: null }, days: [{ id: "d1", date: "2099-04-01" }], mapCards: () => [], dayCards: () => [] };
  const get = (id: string) => (id === "t" && s.here ? { copy, readOnly: false, refresh: s.trip.refresh } : undefined);
  return { tripHere: get, wholeHere: get, viewingAsAdmin: () => false, wakeTrips: async () => {}, whoAmI: async () => "me" };
});
vi.mock("@/lib/offline/journeys", () => ({ journeysAt: () => 1, journeysHere: () => ({ trips: [] }), refreshJourneys: s.list, wakeJourneys: async () => {}, fetchJourneys: async () => {} }));
vi.mock("@/components/day/DayHost", () => ({ default: () => <p>the day</p> }));
vi.mock("@/components/map/MapHost", () => ({ default: () => <p>the map</p> }));
vi.mock("@/components/plan/PlanHost", () => ({ default: () => <p>the week</p> }));
vi.mock("@/components/trips/JourneysHost", () => ({ default: () => <p>the list</p> }));
import LocalRouter, { LocalScreens } from "./LocalScreens";

let router: typeof s.next;
function Grab() { router = useContext(AppRouterContext) as unknown as typeof s.next; return null; }
const app = async () => {
  render(<LocalRouter><Grab /><LocalScreens><p>the page Next holds</p></LocalScreens></LocalRouter>);
  await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
};
const real = window.history.pushState.bind(window.history);
beforeEach(() => {
  vi.useFakeTimers(); vi.clearAllMocks(); s.here = true;
  Object.defineProperty(navigator, "userAgent", { value: "iPhone Mobile", configurable: true });
  real(null, "", "/trips/t/days/d1");
  vi.spyOn(window.history, "pushState").mockImplementation((...a) => { real(...a); s.subs.forEach((f) => f()); });
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });

describe("moving between screens", () => {
  it("map, then the list: drawn here, the server not asked for a page", async () => {
    await app();
    expect(screen.getByText("the page Next holds")).toBeTruthy();
    act(() => router.push("/trips/t/map"));
    expect(screen.getByText("the map")).toBeTruthy();
    expect(screen.queryByText("the page Next holds")).toBeNull();
    act(() => router.push("/"));
    expect(window.location.pathname).toBe("/trips");
    expect(screen.getByText("the list")).toBeTruthy();
    expect(s.next.push).not.toHaveBeenCalled();
    act(() => router.push("/trips/t"));
    expect(screen.getByText("the page Next holds")).toBeTruthy(); // the day Next still holds
  });
  it("a trip or a screen that is not here goes to Next, as before", async () => {
    await app();
    act(() => { router.push("/trips/other/map"); router.push("/profile"); });
    expect(s.next.push.mock.calls.map((c) => c[0])).toEqual(["/trips/other/map", "/profile"]);
  });
  it("refresh on a screen drawn here corrects the copy and leaves the screen alone", async () => {
    await app();
    act(() => router.refresh());
    expect(s.next.refresh).toHaveBeenCalledTimes(1);
    act(() => router.push("/trips/t/map"));
    act(() => router.refresh());
    expect(s.next.refresh).toHaveBeenCalledTimes(1);
    expect(s.trip.refresh).toHaveBeenCalledTimes(1);
    act(() => router.push("/trips"));
    act(() => router.refresh());
    expect(s.list).toHaveBeenCalledTimes(1);
  });
  it("at an address this phone cannot draw, with signal, the server is asked", async () => {
    real(null, "", "/trips/t/map"); s.here = false;
    await app();
    expect(screen.queryByText("the page Next holds")).toBeNull();
    expect(s.next.replace).toHaveBeenCalledWith("/trips/t/map");
  });
});
