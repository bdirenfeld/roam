// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act, waitFor, cleanup, fireEvent } from "@testing-library/react";
import type { Trip, Day, DayWithCards, Card } from "@/types/database";

/**
 * The phone forecast stays open from day to day (Brennan, 6 Dec 2026): "when
 * you have the detailed weather open and you pick another day ... the forecast
 * is then closed, it should stay open". Changing day remounts the day screen,
 * which is what each fresh render below stands in for.
 */

// How-to videos are their own tests (components/videos); nothing is switched on here.
vi.mock("@/hooks/useHowToVideos", () => ({ SUPABASE_BASE: "", useHowToVideos: () => ({ ready: true, available: {}, seen: {}, markSeen: () => {} }), useVisitorVideo: () => ({ ready: true, available: {}, gone: true, dismiss: () => {} }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn(), replace: vi.fn() }) }));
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


vi.mock("@/lib/weather", async (orig) => {
  const real = await orig<typeof import("@/lib/weather")>();
  const hours = (v: number) => Array(24).fill(v);
  const day = { high_c: 20, low_c: 12, condition_code: 0, precip_probability_max: 0, wind_speed_max: 5, snow: false, hourly_precip: hours(0), hourly_temp: hours(18), hourly_condition_codes: hours(0) };
  return { ...real, fetchTripWeather: async (t: { start_date: string; end_date: string }) => {
    const out: Record<string, typeof day> = {};
    for (let d = new Date(t.start_date + "T00:00:00"); d <= new Date(t.end_date + "T00:00:00"); d.setDate(d.getDate() + 1)) out[key(d)] = day;
    return out;
  } };
  function key(d: Date) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
});

import DayViewClient from "./DayViewClient";
import { keepForecastOpen } from "@/lib/weather/forecastOpen";

const iso = (plus: number) => { const d = new Date(); d.setDate(d.getDate() + plus); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const trip = { id: "t1", title: "Lisbon", destination: "Lisbon, Portugal", destination_lat: 38.72, destination_lng: -9.14, start_date: iso(0), end_date: iso(2), user_id: "u1" } as unknown as Trip;
const days = [0, 1, 2].map((n) => ({ id: "d" + (n + 1), trip_id: "t1", date: iso(n), day_number: n + 1 })) as unknown as Day[];
const dayOf = (id: string) => ({ ...days.find((d) => d.id === id)!, cards: [] as Card[] }) as unknown as DayWithCards;

beforeEach(() => {
  keepForecastOpen(null);
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({}) })));
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} })) as unknown as typeof window.matchMedia;
  Element.prototype.scrollIntoView ??= () => {};
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

/** A fresh day screen, as a day change gives; resolves once its forecast row has loaded. */
async function open(dayId: string, t: Trip = trip) {
  cleanup();
  await act(async () => {
    render(<DayViewClient trip={t} days={days} dayWithCards={dayOf(dayId)} hotelCards={[]} initialNotes={null} />);
  });
  await waitFor(() => expect(document.querySelector("[data-testid=phone-forecast]")).toBeTruthy());
}
const panel = () => document.getElementById("weather-expansion") as HTMLElement;
const isOpen = () => panel().style.maxHeight !== "0px";
const toggle = () => fireEvent.click(document.querySelector("[aria-controls=weather-expansion]") as HTMLElement);

describe("the phone forecast stays open from day to day", { timeout: 30000 }, () => {
  it("starts closed", async () => {
    await open("d1");
    expect(isOpen()).toBe(false);
    expect(document.querySelector("[data-testid=strip-outlook]")).toBeNull();
  });

  // The daily highs under the dates went with the new top (21 Dec 2026): the hours open
  // in the top itself, under the dates.
  it("opened on one day, the next day comes up open, the hours in the top", async () => {
    await open("d1");
    toggle();
    expect(isOpen()).toBe(true);
    await open("d2");
    expect(isOpen()).toBe(true);
    expect(document.querySelector("[data-day-header] #weather-expansion")).toBeTruthy();
    expect(document.querySelector("[data-testid=strip-outlook]")).toBeNull();
  });

  it("closed by him, it stays closed on the next day", async () => {
    await open("d1");
    toggle();
    toggle();
    await open("d2");
    expect(isOpen()).toBe(false);
  });

  it("does not follow him into another journey", async () => {
    await open("d1");
    toggle();
    await open("d1", { ...trip, id: "t2" } as Trip);
    expect(isOpen()).toBe(false);
  });
});
