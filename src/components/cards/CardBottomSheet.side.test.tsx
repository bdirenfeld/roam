// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, act, cleanup } from "@testing-library/react";
import type { Card, Day } from "@/types/database";

/**
 * The card beside the sideways week (9 Dec 2026). Brennan: "Why aren't you just using the same format
 * that's an existing card and just putting it on the right side of the screen?" So it is the card sheet,
 * docked: no backdrop over the week, a shorter photo, the short address, and no grab bar, since it
 * can't be pulled away.
 */

const writes = vi.hoisted(() => ({ calls: [] as { table: string; patch: Record<string, unknown> }[] }));
vi.mock("@/lib/offline/queuedWrite", () => ({
  queuedUpdate: vi.fn(async (table: string, _w: unknown, patch: Record<string, unknown>) => { writes.calls.push({ table, patch }); return { error: null }; }),
  queuedInsert: vi.fn(async () => ({ error: null })), queuedDelete: vi.fn(async () => ({ error: null })),
}));
vi.mock("@/components/ui/Toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/lib/supabase/client", () => {
  const make = (): Record<string, unknown> => {
    const chain: Record<string, unknown> = {};
    const self = () => chain;
    for (const k of ["from", "select", "not", "order", "limit", "eq", "in", "is", "update", "insert", "delete", "upsert", "neq"]) chain[k] = self;
    chain.maybeSingle = () => Promise.resolve({ data: null, error: null });
    chain.single = () => Promise.resolve({ data: null, error: null });
    chain.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null, count: 0 }).then(ok);
    chain.auth = { getSession: () => Promise.resolve({ data: { session: null } }) };
    chain.storage = { from: () => ({ createSignedUrl: () => Promise.resolve({ data: null }) }) };
    return chain;
  };
  return { createClient: () => make() };
});
vi.mock("./PlacePhotoGallery", () => ({ default: () => null }));
vi.mock("@/lib/supabase/authUser", () => ({ getAuthUser: async () => ({ id: "u1" }) }));

import CardBottomSheet from "./CardBottomSheet";

const days = [{ id: "d1", trip_id: "t1", date: "2027-08-25", day_number: 1 }] as unknown as Day[];
const card = {
  id: "c1", trip_id: "t1", day_id: "d1", place_id: "p1", status: "in_itinerary",
  start_time: "13:15:00", end_time: "14:30:00", confirmed: false, position: 0, source_url: null, details: {},
  place: { id: "p1", title: "Ristorante Miky", type: "food", sub_type: "restaurant", lat: 44.1, lng: 9.6,
    address: "Via Fegina, 104, 19016 Monterosso al Mare SP, Italy", google_place_id: "g1", rating: 4.4 },
} as unknown as Card;
const open = async (side: boolean) => {
  let el: HTMLElement | null = null;
  await act(async () => { el = render(<CardBottomSheet card={card} side={side} readOnly onClose={() => {}} days={days} />).container; });
  return el! as HTMLElement;
};
beforeEach(() => cleanup());

describe("the card docked beside the sideways week", () => {
  it("has no backdrop over the week and no grab bar", async () => {
    const el = await open(true);
    expect(document.querySelector("[class*=\"bg-black/30\"]")).toBeNull();
    expect(document.querySelector(".cursor-grab")).toBeNull();
    expect(el).toBeTruthy();
  });

  it("sits on the right at a narrow width", async () => {
    await open(true);
    const sheet = document.querySelector("[class*=\"justify-end\"][class*=\"pointer-events-none\"]") as HTMLElement | null;
    expect(sheet).not.toBeNull();
  });

  it("shows the short address even past the phone breakpoint, never the full one", async () => {
    await open(true);
    const short = screen.getByTestId("address-short");
    expect(short.className).not.toContain("md:hidden");
    expect(screen.queryByText(/19016/)).toBeNull();
  });

  it("scrolls as one, photo and header included, with the close kept in reach (9 Dec 2026: couldn't reach the bottom)", async () => {
    await open(true);
    const sheet = document.querySelector("[class*=\"pointer-events-auto\"]") as HTMLElement;
    expect(sheet.className).toContain("overflow-y-auto");
    const close = screen.getByRole("button", { name: "Close" });
    expect(close.parentElement!.className).toContain("sticky");
  });

  it("shows the kind as its icon alone, so the word never runs under the round buttons", async () => {
    await open(true);
    const word = screen.getByText("Restaurant");
    expect(word.className).toContain("sr-only");
  });

  it("says Booked once, beside the time", async () => {
    let el: HTMLElement | null = null;
    await act(async () => { el = render(<CardBottomSheet card={{ ...card, confirmed: true, details: { supplier: "AMNH" } } as unknown as Card} side readOnly onClose={() => {}} days={days} />).container; });
    expect((el! as HTMLElement).textContent!.match(/Booked/g)?.length ?? 0).toBe(1);
  });

  it("upright it is unchanged: backdrop, grab bar, both addresses", async () => {
    await open(false);
    expect(document.querySelector("[class*=\"bg-black/30\"]")).not.toBeNull();
    expect(document.querySelector(".cursor-grab")).not.toBeNull();
    expect(screen.getByTestId("address-short").className).toContain("md:hidden");
  });
});
