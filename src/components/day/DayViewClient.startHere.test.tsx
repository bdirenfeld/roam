// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act, waitFor } from "@testing-library/react";
import type { Trip, Day, DayWithCards, Card } from "@/types/database";

/**
 * The phone's day and Start here (Brennan, 2 Oct 2026, a new journey on his
 * phone): "Upload a booking" on every day — "it makes sense to have it on the
 * first day if you haven't uploaded anything, but I don't want it on the
 * other ones." Find places still shows on any day until something is saved.
 */

// How-to videos are their own tests (components/videos); nothing is switched on here.
vi.mock("@/hooks/useHowToVideos", () => ({ SUPABASE_BASE: "", useHowToVideos: () => ({ ready: true, available: {}, seen: {}, markSeen: () => {} }), useVisitorVideo: () => ({ ready: true, available: {}, gone: true, dismiss: () => {} }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/components/ui/Toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
// The journey's cards: whatever the test puts here (nothing booked by default).
let journeyCards: unknown[] = [];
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
vi.mock("@/components/day/DayStrip", none);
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
import japan from "@/lib/plan/fixtures/japan-start.json";

const trip = { id: "t1", title: "Lisbon", destination: "Lisbon, Portugal", destination_lat: 38.72, destination_lng: -9.14, start_date: "2027-05-10", end_date: "2027-05-12", user_id: "u1" } as unknown as Trip;
// Out of order on purpose: the first day is the earliest date, not the first row.
const days = [
  { id: "d2", trip_id: "t1", date: "2027-05-11", day_number: 2 },
  { id: "d1", trip_id: "t1", date: "2027-05-10", day_number: 1 },
  { id: "d3", trip_id: "t1", date: "2027-05-12", day_number: 3 },
] as unknown as Day[];
const dayOf = (id: string) => ({ ...days.find((d) => d.id === id)!, cards: [] as Card[] }) as unknown as DayWithCards;

beforeEach(() => {
  journeyCards = [];
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({}) })));
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} })) as unknown as typeof window.matchMedia;
});
afterEach(() => { vi.unstubAllGlobals(); });

async function open(dayId: string) {
  await act(async () => {
    render(<DayViewClient trip={trip} days={days} dayWithCards={dayOf(dayId)} hotelCards={[]} initialNotes={null} />);
  });
  await waitFor(() => expect(screen.getByTestId("start-here")).toBeTruthy());
}

describe("Start here on the phone's day", { timeout: 30000 }, () => {
  it("the journey's first day, nothing uploaded: Upload a booking and Create my trip (19 Dec 2026)", async () => {
    await open("d1");
    expect(screen.getByRole("button", { name: /Upload (a )?bookings?/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Plan it for me/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Find places/ })).toBeNull();
  });

  it("any other empty day: Create my trip only, no Upload a booking", async () => {
    await open("d2");
    expect(screen.queryByRole("button", { name: /Upload (a )?bookings?/ })).toBeNull();
    expect(screen.getByRole("button", { name: /Plan it for me/ })).toBeTruthy();
  });

  it("an empty day while another is planned: Create my trip; the planned day: none", async () => {
    journeyCards = [{ day_id: "d1", status: "in_itinerary", details: null, place: { type: "activity", sub_type: "self_directed" } }];
    await open("d2");
    expect(screen.getByRole("button", { name: /Plan it for me/ })).toBeTruthy();
  });

  it("a day already planned: no Create my trip on it, though other days are empty", async () => {
    journeyCards = [{ day_id: "d2", status: "in_itinerary", details: null, place: { type: "activity", sub_type: "self_directed" } }];
    await act(async () => {
      render(<DayViewClient trip={trip} days={days} dayWithCards={dayOf("d2")} hotelCards={[]} initialNotes={null} />);
    });
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(screen.queryByRole("button", { name: /Plan it for me/ })).toBeNull();
  });

  it("Japan as stored: stops planned, nothing booked: no Start here on its first day (2 Oct 2026)", async () => {
    // Its first day as d1; its other planned days folded onto d2 and d3, so every day here has stops, as Japan's all do (19 Dec 2026).
    const others = Array.from(new Set(japan.cards.map((c) => c.day_id).filter((d): d is string => !!d && d !== japan.first_day)));
    journeyCards = japan.cards.map((c) => ({ ...c, day_id: c.day_id === japan.first_day ? "d1" : c.day_id ? (others.indexOf(c.day_id) % 2 ? "d3" : "d2") : null }));
    await act(async () => {
      render(<DayViewClient trip={trip} days={days} dayWithCards={dayOf("d1")} hotelCards={[]} initialNotes={null} />);
    });
    // The journey's cards are read after mount; give the read its turn, then look.
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(screen.queryByTestId("start-here")).toBeNull();
    expect(screen.queryByRole("button", { name: /Upload (a )?bookings?/ })).toBeNull();
  });

  it("the first day once a booking is on the journey: no Upload a booking there either", async () => {
    journeyCards = [{ day_id: "d1", status: "in_itinerary", details: null, place: { type: "logistics", sub_type: "hotel" } }];
    await open("d1");
    expect(screen.queryByRole("button", { name: /Upload (a )?bookings?/ })).toBeNull();
  });
});

describe("Undo of a plan on the phone's day (19 Dec 2026)", () => {
  it("its places leave the day at once, without a reload", () => {
    const place = { id: "p1", title: "Palm Springs Air Museum", type: "activity", sub_type: "self_directed", lat: 33.83, lng: -116.5, address: "745 N Gene Autry Trail" };
    const card = { id: "c1", trip_id: "t1", day_id: "d2", status: "in_itinerary", position: 0, start_time: "14:00:00", end_time: "17:00:00", details: {}, place_id: "p1", place } as unknown as Card;
    render(<DayViewClient trip={trip} days={days} dayWithCards={{ ...dayOf("d2"), cards: [card] }} hotelCards={[]} initialNotes={null} />);
    expect(screen.getAllByText("Palm Springs Air Museum").length).toBeGreaterThan(0);
    act(() => { window.dispatchEvent(new CustomEvent("roam:draft-removed", { detail: ["c1"] })); });
    expect(screen.queryByText("Palm Springs Air Museum")).toBeNull();
  });
});
