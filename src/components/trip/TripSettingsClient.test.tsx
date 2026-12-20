// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup, act } from "@testing-library/react";

/**
 * Settings, rendered. Until 23 Sep 2026 it had a Save button, and closing with
 * × threw every edit away without a word. It now saves as you go.
 */

const updates: { table: string; values: Record<string, unknown> }[] = [];
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    from: (table: string) => ({
      update: (values: Record<string, unknown>) => ({
        eq: () => { updates.push({ table, values }); return Promise.resolve({ error: null }); },
      }),
      select: () => ({ in: () => Promise.resolve({ count: 0 }), eq: () => ({ maybeSingle: () => Promise.resolve({ data: null }) }) }),
    }),
  }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ back: vi.fn(), refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("@phosphor-icons/react", () => ({ Camera: () => null }));
vi.mock("@/components/ui/Toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/lib/share-actions", () => ({
  createShareLink: vi.fn(), revokeShareLink: vi.fn(), removeGuest: vi.fn(), setGuestCanEdit: vi.fn(() => Promise.resolve()),
  loadShareState: vi.fn(() => Promise.resolve({ shareAvailable: true, shareToken: null, guests: [], invites: [] })),
}));
vi.mock("./EntrySection", () => ({ default: () => null }));
vi.mock("./BookingsSection", () => ({ default: () => null }));
vi.mock("@/components/trip/TravellersSection", () => ({ default: () => null }));

import TripSettingsClient from "./TripSettingsClient";
import type { Trip, Day } from "@/types/database";

const trip = {
  id: "t1", title: "Tuscany", destination: "Tuscany, Italy", start_date: "2027-08-24", end_date: "2027-09-04",
  party_size: 7, cover_image_url: null, share_token: null,
} as unknown as Trip;

// Tuscany is twelve days; with the days matching the dates nothing but the trip row is written.
const days = Array.from({ length: 12 }, (_, i) => ({ id: `d${i + 1}`, day_number: i + 1 })) as unknown as Day[];

beforeEach(() => { updates.length = 0; vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

function open(props: Record<string, unknown> = {}) {
  return render(
    <TripSettingsClient trip={trip} days={days} initialPeople={[]} initialShareToken={null}
      initialGuests={[]} shareAvailable={false} variant="overlay" owner {...props} />,
  );
}

describe("Settings saves as you go", () => {
  it("has no Save button", () => {
    open();
    expect(screen.queryByRole("button", { name: /^Save$/ })).toBeNull();
  });

  it("writes a change a moment after typing stops", async () => {
    open();
    fireEvent.change(screen.getByDisplayValue("Tuscany"), { target: { value: "Tuscany 2027" } });
    expect(updates).toHaveLength(0);
    await act(async () => { vi.advanceTimersByTime(800); });
    expect(updates.at(-1)).toMatchObject({ table: "trips", values: { title: "Tuscany 2027" } });
  });

  it("closing straight away still saves the change", async () => {
    const onSaved = vi.fn(), onDismiss = vi.fn();
    open({ onSaved, onDismiss });
    fireEvent.change(screen.getByDisplayValue("Tuscany"), { target: { value: "Tuscany!" } });
    await act(async () => { fireEvent.click(screen.getByLabelText("Close")); });
    expect(updates.at(-1)).toMatchObject({ values: { title: "Tuscany!" } });
    expect(onSaved).toHaveBeenCalled();
  });

  it("closing with nothing changed writes nothing", async () => {
    const onDismiss = vi.fn();
    open({ onDismiss });
    await act(async () => { fireEvent.click(screen.getByLabelText("Close")); });
    expect(updates).toHaveLength(0);
    expect(onDismiss).toHaveBeenCalled();
  });
});

// 9 Dec 2026: Settings rebuilt to Roam's own rules (prototype reviewed on his phone).
describe("the rebuilt Settings", () => {
  it("has no cover photo: the name is the heading, typed in place", () => {
    open({ trip: { ...trip, cover_image_url: "https://example.com/c.jpg" } });
    expect(screen.queryByAltText("Cover")).toBeNull();
    expect((screen.getByLabelText("Journey name") as HTMLInputElement).value).toBe("Tuscany");
    expect((screen.getByLabelText("Destination") as HTMLInputElement).value).toBe("Tuscany, Italy");
  });

  it("has no grey caps labels and no cruise switch", () => {
    open({ trip: { ...trip, cruise: true } });
    for (const word of ["Name", "Dates", "Travellers", "Cruise", "Share"]) expect(screen.queryByText(word, { exact: true })).toBeNull();
    expect(screen.queryByLabelText("Cruise")).toBeNull();
  });

  it("calls deleting what it is: Delete journey", () => {
    open();
    expect(screen.getByRole("button", { name: "Delete journey" })).toBeTruthy();
  });
});

describe("the people block", () => {
  const flush = async () => { await act(async () => { await Promise.resolve(); await Promise.resolve(); }); };

  it("reads as sharing: Invite by email, and the link is Copy link alone (no Preview, no Picture)", async () => {
    open({ shareAvailable: true, initialShareToken: "tok" });
    await flush();
    expect(screen.getByLabelText("Invite by email")).toBeTruthy();
    expect(screen.queryByLabelText("Their email address")).toBeNull();
    expect(screen.getByRole("button", { name: /^(Copy link|Make a link)$/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Picture" })).toBeNull();
    expect(screen.queryByText("Preview")).toBeNull();
  });

  it("lists two guests as rows", async () => {
    const invites = [{ email: "mom@example.com", sentAt: "2026-12-03T12:00:00Z", acceptedAt: null }];
    open({ shareAvailable: true, initialGuests: [{ userId: "u1", name: "Isha S", email: "i@x.co" }], initialInvites: invites });
    expect(screen.getByText("Isha S")).toBeTruthy();
    expect(screen.getByText("mom@example.com")).toBeTruthy();
    expect(screen.queryByTestId("people-fold")).toBeNull();
  });

  it("folds fifteen into one row that opens in place", async () => {
    const guests = Array.from({ length: 10 }, (_, i) => ({ userId: `u${i}`, name: `Guest ${i}`, email: null }));
    const invites = Array.from({ length: 5 }, (_, i) => ({ email: `p${i}@x.co`, sentAt: "2026-12-03T12:00:00Z", acceptedAt: null }));
    open({ shareAvailable: true, initialGuests: guests, initialInvites: invites });
    const fold = screen.getByTestId("people-fold");
    expect(fold.textContent).toContain("16 people");
    expect(fold.textContent).toContain("5 waiting");
    expect(screen.queryByText("Guest 3")).toBeNull();
    fireEvent.click(fold);
    expect(screen.getByText("Guest 3")).toBeTruthy();
    expect(screen.getByText("p4@x.co")).toBeTruthy();
  });
});

// 20 Dec 2026: Brennan wanted the people he invites to be able to host too. A switch
// beside each person, and the line under the name says what it means right now.
describe("the Can edit switch", () => {
  it("shows each joined person's access and saves a flip", async () => {
    const sa = await import("@/lib/share-actions");
    const isha = { userId: "u-isha", name: "Isha Seth", email: "i@x.co", avatarUrl: null, canEdit: false };
    vi.mocked(sa.loadShareState).mockResolvedValue({ shareAvailable: true, shareToken: null, guests: [isha], invites: [] });
    open({ shareAvailable: true, initialGuests: [isha] });
    await act(async () => {});
    const sw = screen.getByRole("switch", { name: "Isha Seth can edit" });
    expect(sw.getAttribute("aria-checked")).toBe("false");
    expect(screen.getByText("View only")).toBeTruthy();
    await act(async () => { fireEvent.click(sw); });
    expect(sa.setGuestCanEdit).toHaveBeenCalledWith("t1", "u-isha", true);
    expect(screen.getByRole("switch", { name: "Isha Seth can edit" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByText("Can make changes")).toBeTruthy();
  });

  it("a co-host sees who has it and what each can do, but not the controls (20 Dec 2026)", async () => {
    const sa = await import("@/lib/share-actions");
    const isha = { userId: "u-isha", name: "Isha Seth", email: "i@x.co", avatarUrl: null, canEdit: true };
    vi.mocked(sa.loadShareState).mockResolvedValue({ shareAvailable: true, shareToken: "tok", guests: [isha], invites: [] });
    open({ shareAvailable: true, initialGuests: [isha], initialShareToken: "tok", owner: false });
    await act(async () => {});
    expect(screen.getByText("Isha Seth")).toBeTruthy();
    expect(screen.getByText("Can make changes")).toBeTruthy();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByLabelText("Remove Isha Seth")).toBeNull();
    expect(screen.queryByPlaceholderText("Invite by email")).toBeNull();
    expect(screen.queryByText("Copy link")).toBeNull();
    expect(screen.queryByText("Delete journey")).toBeNull();
    expect(screen.queryByText("Archive this journey")).toBeNull();
    // The journey itself is theirs to change: its dates are still there.
    expect(screen.getByRole("button", { name: /^Dates/ })).toBeTruthy();
  });
});
