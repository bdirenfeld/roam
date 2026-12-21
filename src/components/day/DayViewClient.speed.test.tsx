// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act, cleanup, fireEvent } from "@testing-library/react";
import type { Trip, Day, DayWithCards, Card } from "@/types/database";

/**
 * Day changes don't wait (20 Dec 2026, speed): a tap on a date asks for it at once,
 * and the week around the open day is loaded ahead so a nearby tap is ready.
 */

// How-to videos are their own tests (components/videos); nothing is switched on here.
vi.mock("@/hooks/useHowToVideos", () => ({ SUPABASE_BASE: "", useHowToVideos: () => ({ ready: true, available: {}, seen: {}, markSeen: () => {} }), useVisitorVideo: () => ({ ready: true, available: {}, gone: true, dismiss: () => {} }) }));
const nav = vi.hoisted(() => ({ push: vi.fn(), prefetch: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: nav.push, back: vi.fn(), refresh: vi.fn(), prefetch: nav.prefetch, replace: vi.fn() }) }));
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
    chain.auth = { getSession: () => Promise.resolve({ data: { session: null } }) };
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
vi.mock("@/components/cards/CardBottomSheet", none);
vi.mock("@/components/ui/AppMenu", none);
vi.mock("@/components/plan/ConfirmationPreviewSheet", none);
vi.mock("@/components/plan/DocumentsSheet", none);
vi.mock("@/components/plan/CreateCardSheet", none);
vi.mock("@/components/companion/Companion", none);
vi.mock("@/components/trip/JourneyNotes", () => ({ JourneyNotesSheet: () => null }));
vi.mock("@/components/search/GlobalSearch", () => ({ useGlobalSearch: () => ({ open: vi.fn() }) }));
vi.mock("@/hooks/useCardNotes", () => ({ useCardNotes: () => ({}), withNotes: (c: unknown) => c }));


import DayViewClient from "./DayViewClient";

const iso = (plus: number) => { const d = new Date(); d.setDate(d.getDate() + plus); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const trip = { id: "t1", title: "Lisbon", destination: "Lisbon, Portugal", destination_lat: 38.72, destination_lng: -9.14, start_date: iso(0), end_date: iso(9), user_id: "u1" } as unknown as Trip;
const days = Array.from({ length: 10 }, (_, n) => ({ id: "d" + (n + 1), trip_id: "t1", date: iso(n), day_number: n + 1 })) as unknown as Day[];
const dayOf = (id: string) => ({ ...days.find((d) => d.id === id)!, cards: [] as Card[] }) as unknown as DayWithCards;

beforeEach(() => {
  nav.push.mockClear(); nav.prefetch.mockClear();
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({}) })));
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} })) as unknown as typeof window.matchMedia;
  Element.prototype.scrollIntoView ??= () => {};
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); });

async function open(dayId: string) {
  await act(async () => {
    render(<DayViewClient trip={trip} days={days} dayWithCards={dayOf(dayId)} hotelCards={[]} initialNotes={null} />);
  });
}
const warmed = () => nav.prefetch.mock.calls.map((c) => String(c[0]).split("/").pop());

describe("day changes don't wait", { timeout: 30000 }, () => {
  it("a tap on a date in the strip asks for that day at once, not after the fade", async () => {
    await open("d5");
    const byDate = Array.from(document.querySelectorAll("[data-testid=strip-day-target]"));
    const target = byDate[7]; // the strip's eighth date, d8
    expect(target).toBeTruthy();
    fireEvent.click(target!);
    expect(nav.push).toHaveBeenCalledWith("/trips/t1/days/d8");
  });

  it("the days either side load at once; the rest of the week once the phone is idle", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await open("d5");
    expect(warmed()).toEqual(["d6", "d4"]);
    await act(async () => { vi.advanceTimersByTime(2500); });
    expect(warmed()).toEqual(["d6", "d4", "d7", "d3", "d8", "d2"]);
  });
});
