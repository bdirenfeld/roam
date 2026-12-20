// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, act } from "@testing-library/react";

/**
 * "Replan this journey" (20 Dec 2026): one row added to Settings, under dates
 * and travellers, opening Keep my places / Start from scratch. Nothing else in
 * Settings changed (Brennan reversed the simpler-Settings change the same day).
 */

const push = vi.fn();
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: { getSession: () => Promise.resolve({ data: { session: { user: { id: "me" } } } }) },
    from: () => ({
      update: () => ({ eq: () => Promise.resolve({ error: null }) }),
      select: () => ({ in: () => Promise.resolve({ count: 0 }), eq: () => ({ maybeSingle: () => Promise.resolve({ data: null }) }) }),
    }),
  }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ back: vi.fn(), refresh: vi.fn(), push }) }));
vi.mock("@phosphor-icons/react", () => ({ Camera: () => null }));
vi.mock("@/components/ui/Toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/lib/share-actions", () => ({
  createShareLink: vi.fn(), revokeShareLink: vi.fn(), removeGuest: vi.fn(),
  loadShareState: vi.fn(() => Promise.resolve({ shareAvailable: true, shareToken: null, guests: [], invites: [] })),
}));
vi.mock("./EntrySection", () => ({ default: () => <div>Visas & entry</div> }));
vi.mock("./BookingsSection", () => ({ default: () => <div>Bookings box</div> }));
vi.mock("@/components/trip/TravellersSection", () => ({ default: () => null }));

import TripSettingsClient from "./TripSettingsClient";
import type { Trip, Day } from "@/types/database";

const trip = {
  id: "t1", user_id: "me", title: "Test", destination: "Rome, Italy", start_date: "2026-12-26", end_date: "2027-01-06",
  party_size: 5, cover_image_url: null, share_token: null,
} as unknown as Trip;
const days = Array.from({ length: 12 }, (_, i) => ({ id: `d${i + 1}`, day_number: i + 1 })) as unknown as Day[];

afterEach(() => { cleanup(); push.mockReset(); });

async function open() {
  render(<TripSettingsClient trip={trip} days={days} initialPeople={[]} initialShareToken={null}
    initialGuests={[]} shareAvailable variant="page" />);
  await act(async () => {});
}

describe("Settings is otherwise as it was (20 Dec 2026)", () => {
  it("keeps the bookings box, Visas in it, and the owner row; Replan sits under dates and travellers", async () => {
    await open();
    expect(screen.getByText("Bookings box")).toBeTruthy();
    expect(screen.getByText("Owner")).toBeTruthy();
    const first = screen.getByTestId("settings-group");
    expect(first.textContent).toContain("Replan this journey");
    expect(first.textContent).not.toContain("Visas & entry");
  });
});

describe("Replan this journey", () => {
  it("opens two choices and plans it where Plan it for me does", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Replan this journey" }));
    expect(screen.getAllByRole("menuitem").map((b) => b.textContent)).toEqual(["Keep my places", "Start from scratch"]);
    await act(async () => { fireEvent.click(screen.getByRole("menuitem", { name: "Start from scratch" })); });
    expect(push).toHaveBeenCalledTimes(1);
    expect(push.mock.calls[0][0]).toMatch(/^\/trips\/t1\/(plan|map)\?create=[^&]+&replan=scratch$/);
  });

  it("tapping outside closes the menu without planning", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Replan this journey" }));
    fireEvent.click(screen.getByTestId("replan-backdrop"));
    expect(screen.queryByRole("menu")).toBeNull();
    expect(push).not.toHaveBeenCalled();
  });
});
