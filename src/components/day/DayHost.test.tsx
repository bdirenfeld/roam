// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act, cleanup, fireEvent } from "@testing-library/react";
import { useSyncExternalStore } from "react";
import type { Trip, Day, DayWithCards, Card } from "@/types/database";

/**
 * The day screen on the phone's copy of the trip (20 Dec 2026, phone-first): a tap on a date
 * draws that day at once, the server is never asked to draw it, and edits survive the trip
 * from day to day. The rules for whose version wins are in lib/offline/tripCopy.test.ts.
 */

// How-to videos are their own tests (components/videos); nothing is switched on here.
vi.mock("@/hooks/useHowToVideos", () => ({ SUPABASE_BASE: "", useHowToVideos: () => ({ ready: true, available: {}, seen: {}, markSeen: () => {} }), useVisitorVideo: () => ({ ready: true, available: {}, gone: true, dismiss: () => {} }) }));
const nav = vi.hoisted(() => ({ push: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => useSyncExternalStore((f) => { window.addEventListener("popstate", f); return () => window.removeEventListener("popstate", f); }, () => window.location.pathname), useRouter: () => ({ push: nav.push, back: vi.fn(), refresh: nav.refresh, prefetch: nav.prefetch, replace: vi.fn() }) }));
vi.mock("@/components/ui/Toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
// The journey's cards: whatever the test puts here (nothing booked by default).
const journeyCards: unknown[] = [];
vi.mock("@/lib/supabase/client", () => {
  const make = (): Record<string, unknown> => {
    const chain: Record<string, unknown> = {};
    const self = () => chain;
    for (const k of ["from", "select", "not", "order", "limit", "eq", "in", "is", "update", "insert", "delete", "upsert"]) chain[k] = self;
    chain.maybeSingle = () => Promise.resolve({ data: null, error: null });
    chain.single = () => Promise.resolve({ data: null, error: null });
    chain.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: journeyCards, error: null }).then(ok);
    chain.auth = { getSession: () => Promise.resolve({ data: { session: { user: { id: "u1" } } } }) };
    chain.channel = () => ({ on: () => ({ subscribe: () => ({}) }), subscribe: () => ({}) });
    chain.removeChannel = () => undefined;
    return chain;
  };
  return { createClient: () => make() };
});
const { none } = vi.hoisted(() => ({ none: () => ({ default: () => null }) }));
vi.mock("@/components/day/DayMap", none);
vi.mock("@/components/day/DayPicker", none);
vi.mock("@/components/day/PhoneDayCalendar", none);
vi.mock("@/components/day/EntryLine", none);
vi.mock("@/components/day/TimeSheet", none);
// The card sheet: only its report of a change matters here.
const sheet = vi.hoisted(() => ({ props: null as null | Record<string, (...a: unknown[]) => void> }));
vi.mock("@/components/cards/CardBottomSheet", () => ({ default: (p: Record<string, (...a: unknown[]) => void>) => { sheet.props = p; return null; } }));
const server = vi.hoisted(() => ({ rows: null as unknown, asked: 0, hold: null as null | Promise<void> }));
vi.mock("@/lib/offline/loadTrip", () => ({ loadTrip: async () => { server.asked++; const r = server.rows; if (server.hold) await server.hold; return r; } }));
const phone = vi.hoisted(() => ({ saved: null as unknown, wrote: [] as unknown[], forgot: 0 }));
vi.mock("@/lib/offline/tripStore", () => ({ readCopy: async () => phone.saved, saveCopy: async (...a: unknown[]) => { phone.wrote.push(a[2]); }, forgetCopy: async () => { phone.forgot++; } }));
vi.mock("@/hooks/useSaveFilesOffline", () => ({ useSaveFilesOffline: () => {} }));
vi.mock("@/components/ui/AppMenu", none);
vi.mock("@/components/plan/ConfirmationPreviewSheet", none);
vi.mock("@/components/plan/DocumentsSheet", none);
vi.mock("@/components/plan/CreateCardSheet", none);
vi.mock("@/components/companion/Companion", none);
vi.mock("@/components/trip/JourneyNotes", () => ({ JourneyNotesSheet: () => null }));
vi.mock("@/components/search/GlobalSearch", () => ({ useGlobalSearch: () => ({ open: vi.fn() }) }));
vi.mock("@/hooks/useCardNotes", () => ({ useCardNotes: () => ({}), withNotes: (c: unknown) => c }));


import DayHost from "./DayHost";
import { __forgetCopies } from "@/lib/offline/tripSync";

const iso = (n: number) => "2030-04-" + String(n + 1).padStart(2, "0");
const trip = { id: "t1", title: "Japan", destination: "Tokyo, Japan", destination_lat: 35.6, destination_lng: 139.7, start_date: iso(0), end_date: iso(9), user_id: "u1", notes: null } as unknown as Trip;
const days = Array.from({ length: 10 }, (_, n) => ({ id: "d" + (n + 1), trip_id: "t1", date: iso(n), day_number: n + 1, theme: null })) as unknown as Day[];
const stop = (id: string, day: string, title: string, o: object = {}) => ({ id, trip_id: "t1", day_id: day, status: "in_itinerary", position: 1, start_time: "10:00", end_time: null, details: {}, place_id: "p" + id, place: { id: "p" + id, title, type: "activity", sub_type: "museum", lat: 35.6, lng: 139.7 }, attachment_count: 0, ...o }) as unknown as Card;
const A = stop("a", "d5", "Ghibli Museum"), B = stop("b", "d8", "Senso-ji"), OLD = Date.now() - 60_000;
const all = (...cards: Card[]) => ({ trip, days, cards });

beforeEach(() => {
  __forgetCopies(); localStorage.clear();
  nav.push.mockClear(); nav.prefetch.mockClear(); nav.refresh.mockClear();
  Object.assign(server, { rows: all(A, B), asked: 0, hold: null });
  Object.assign(phone, { saved: null, wrote: [], forgot: 0 });
  sheet.props = null;
  window.history.replaceState(null, "", "/trips/t1/days/d5");
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({}) })));
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} })) as unknown as typeof window.matchMedia;
  Element.prototype.scrollIntoView ??= () => {};
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const screen = (dayId = "d5", cards: Card[] = [A], servedAt = OLD) =>
  <DayHost trip={trip} days={days} dayWithCards={{ ...days.find((d) => d.id === dayId)!, cards } as unknown as DayWithCards} hotelCards={[]} flightCards={[]} initialNotes={null} phone servedAt={servedAt} />;
const open = async (...a: Parameters<typeof screen>) => { let r!: ReturnType<typeof render>; await act(async () => { r = render(screen(...a)); }); return r; };
const tap = (n: number) => fireEvent.click(document.querySelectorAll("button.min-w-\\[40px\\]")[n - 1]);
const text = () => document.body.textContent ?? "";

describe("a day from the phone's copy", { timeout: 30000 }, () => {
  it("a tapped date shows its stops in the same instant, and the server is not asked to draw it", async () => {
    await open();
    expect(text()).toContain("Ghibli Museum");
    tap(8); // no waiting between the tap and the look
    expect(text()).toContain("Senso-ji");
    expect(text()).not.toContain("Ghibli Museum");
    expect(window.location.pathname).toBe("/trips/t1/days/d8");
    expect(nav.push).not.toHaveBeenCalled();
    expect(nav.prefetch).not.toHaveBeenCalled();
  });

  it("on a phone the journey map's page is asked for once, not again on every date tapped", async () => {
    const was = window.innerWidth;
    Object.defineProperty(window, "innerWidth", { value: 375, configurable: true });
    try {
      await open();
      tap(8);
      expect(nav.prefetch.mock.calls.map((c) => c[0])).toEqual(["/trips/t1/map"]);
    } finally { Object.defineProperty(window, "innerWidth", { value: was, configurable: true }); }
  });

  it("until the trip is here, a tap asks the server as before", async () => {
    server.hold = new Promise(() => {});
    await open();
    tap(8);
    expect(nav.push).toHaveBeenCalledWith("/trips/t1/days/d8");
  });

  it("the copy from last time answers before the server does", async () => {
    server.hold = new Promise(() => {});
    phone.saved = { ...all(A, B), at: 1 };
    await open();
    tap(8);
    expect(text()).toContain("Senso-ji");
    expect(nav.push).not.toHaveBeenCalled();
  });

  it("Back returns to the day before", async () => {
    await open();
    tap(8);
    await act(async () => { window.history.back(); await new Promise((r) => window.addEventListener("popstate", r, { once: true })); });
    expect(window.location.pathname).toBe("/trips/t1/days/d5");
    expect(text()).toContain("Ghibli Museum");
    expect(text()).not.toContain("Senso-ji");
  });

  it("back from the map: the day it was left on, from the first moment", async () => {
    const r = await open();
    tap(8);
    r.unmount();
    render(screen()); // the server's page is still the first day opened
    expect(text()).toContain("Senso-ji");
    expect(text()).not.toContain("Ghibli Museum");
  });

  it("edits sent when the signal returns ask the server here, and nothing redraws the page", async () => {
    await open();
    const before = server.asked;
    let pageRefresh = true;
    await act(async () => { pageRefresh = window.dispatchEvent(new Event("roam:synced", { cancelable: true })); });
    expect(pageRefresh).toBe(false);
    expect(server.asked).toBe(before + 1);
  });

  it("a stop moved to another day is on that day at once, and gone from this one", async () => {
    await open();
    await act(async () => { fireEvent.click(document.querySelector('[data-card-id="a"]')!.querySelector("button") ?? document.querySelector('[data-card-id="a"]')!); });
    expect(sheet.props).toBeTruthy();
    await act(async () => { sheet.props!.onCardUpdate({ ...A, day_id: "d8" }); });
    expect(text()).not.toContain("Ghibli Museum");
    tap(8);
    expect(text()).toContain("Ghibli Museum");
    expect(text()).toContain("Senso-ji");
  });

  it("someone else's change reaches the open day without a reload", async () => {
    const r = await open();
    server.rows = all(A, B, stop("c", "d5", "Ramen Street"));
    // Shown again after a while away: the phone's copy is older than 15 s.
    const at = Date.now(); vi.spyOn(Date, "now").mockReturnValue(at + 20_000);
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
    expect(text()).toContain("Ramen Street");
    vi.mocked(Date.now).mockRestore();
    r.unmount();
  });

  it("a trip no longer shared: the copy goes, and the server decides what to show", async () => {
    server.rows = "gone";
    await open();
    expect(phone.forgot).toBe(1);
    expect(nav.refresh).toHaveBeenCalled();
  });
});
