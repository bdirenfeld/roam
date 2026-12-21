// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen, act, fireEvent } from "@testing-library/react";
import type { Card, Day } from "@/types/database";

/** No checklist on a hotel card (21 Dec 2026, Brennan: "just going to be noise"). The card is his London stay. */

vi.mock("@/lib/offline/queuedWrite", () => ({ queuedUpdate: vi.fn(async () => ({ error: null })), queuedDelete: vi.fn(async () => ({ error: null })) }));
vi.mock("@/components/ui/Toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/lib/supabase/client", () => {
  const chain: Record<string, unknown> = {};
  for (const k of ["from", "select", "not", "order", "limit", "eq", "in", "is", "update", "insert", "delete", "upsert", "neq"]) chain[k] = () => chain;
  chain.maybeSingle = () => Promise.resolve({ data: null, error: null });
  chain.single = () => Promise.resolve({ data: null, error: null });
  chain.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null, count: 0 }).then(ok);
  chain.auth = { getSession: () => Promise.resolve({ data: { session: null } }) };
  return { createClient: () => chain };
});
vi.mock("./PlacePhotoGallery", () => ({ default: () => <div data-testid="photo" /> }));
vi.mock("@/lib/supabase/authUser", () => ({ getAuthUser: async () => ({ id: "u1" }) }));

import CardBottomSheet from "./CardBottomSheet";

const days = [{ id: "d1", trip_id: "t1", date: "2027-03-26", day_number: 1 }] as unknown as Day[];
const make = (type: string, sub_type: string, title: string): Card => ({
  id: "c1", trip_id: "t1", day_id: "d1", place_id: "p1", status: "in_itinerary", start_time: "15:00:00", end_time: null, confirmed: false, position: 0, source_url: null,
  details: { check_out: "2027-03-28", cancel_by: "2027-03-21", includes: "Free breakfast" },
  place: { id: "p1", title, type, sub_type, address: "45 Bessemer Rd, London", lat: 42.9, lng: -81.2, rating: 4, price_level: null, hours: null, google_place_id: "g", details: {} },
} as unknown as Card);

async function openEmptyFields(card: Card) {
  await act(async () => { render(<CardBottomSheet card={card} onClose={() => {}} days={days} />); });
  const more = screen.queryByText(/^add details$/i);
  if (more) await act(async () => { fireEvent.click(more); });
}

describe("the checklist on a card", () => {
  it("a hotel never offers one, and shows its terms and two nights", async () => {
    await openEmptyFields(make("logistics", "hotel", "Homewood Suites"));
    expect(screen.queryByText(/checklist/i)).toBeNull();
    expect(screen.getByText("Free breakfast")).toBeTruthy();
    expect(screen.getByText("Check-out · 2 nights")).toBeTruthy();
  });
  it("a restaurant still can", async () => {
    await openEmptyFields(make("food", "restaurant", "The Canteen"));
    expect(screen.queryAllByText(/checklist/i).length).toBeGreaterThan(0);
  });
});
