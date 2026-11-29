// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act, fireEvent, cleanup, waitFor } from "@testing-library/react";

// The Japan trip's deadlines (29 Nov 2026, mock approved). The Ghibli card is booked.
const store = vi.hoisted(() => ({
  trips: [{ id: "jp", user_id: "u1" }],
  trip_deadlines: [] as Record<string, unknown>[],
  cards: [{ id: "c-ghibli", day_id: "d8", confirmed: true }],
  calendar_feeds: [] as Record<string, unknown>[],
  writes: [] as { table: string; patch: unknown }[],
}));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    from: (table: string) => {
      const filters: ((r: Record<string, unknown>) => boolean)[] = [];
      const rows = () => ((store as unknown as Record<string, Record<string, unknown>[]>)[table] ?? []).filter((r) => filters.every((f) => f(r)));
      const b: Record<string, unknown> = {
        select: () => b, order: () => b,
        eq: (c: string, v: unknown) => { filters.push((r) => r[c] === v); return b; },
        in: (c: string, v: unknown[]) => { filters.push((r) => v.includes(r[c])); return b; },
        maybeSingle: () => Promise.resolve({ data: rows()[0] ?? null, error: null }),
        then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: rows(), error: null }).then(ok),
        update: (patch: unknown) => { store.writes.push({ table, patch }); return { eq: () => Promise.resolve({ error: null }) }; },
        insert: (patch: unknown) => { store.writes.push({ table, patch }); return Promise.resolve({ error: null }); },
      };
      return b;
    },
  }),
}));
vi.mock("@/lib/supabase/authUser", () => ({ getAuthUser: async () => ({ id: "u1" }) }));
vi.mock("@/components/ui/Toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

import BookBySection from "./BookBySection";

beforeEach(() => {
  store.writes = [];
  store.calendar_feeds = [];
  store.trip_deadlines = [
    { id: "g", trip_id: "jp", title: "Ghibli Museum tickets", due_at: "2099-03-10T01:00:00Z", time_zone: "Asia/Tokyo", note: null, card_id: "c-ghibli", done_at: null },
    { id: "b", trip_id: "jp", title: "Takayama to Kanazawa bus", due_at: "2099-03-06T00:00:00Z", time_zone: "Asia/Tokyo", note: null, card_id: null, done_at: null },
    { id: "u", trip_id: "jp", title: "USJ Express Pass", due_at: "2020-03-01T01:00:00Z", time_zone: "Asia/Tokyo", note: null, card_id: null, done_at: null },
  ];
});
afterEach(cleanup);

describe("Book by in the Bookings sheet (29 Nov 2026)", () => {
  it("open deadlines by date, a passed one flagged; the booked card's deadline is done by itself", async () => {
    await act(async () => { render(<BookBySection tripId="jp" />); });
    await waitFor(() => expect(screen.getAllByTestId("deadline-row").length).toBeGreaterThan(0));
    const open = screen.getAllByTestId("deadline-row").filter((r) => r.dataset.done === "0").map((r) => r.textContent);
    expect(open[0]).toContain("USJ Express Pass");
    expect(open[0]).toContain("Passed");
    expect(open[1]).toContain("Takayama to Kanazawa bus");
    expect(open.some((t) => t?.includes("Ghibli"))).toBe(false);
    expect(screen.getByText("Done · 1")).toBeTruthy();
  });
  it("a tick saves; the calendar button opens Google or Apple", async () => {
    await act(async () => { render(<BookBySection tripId="jp" />); });
    await waitFor(() => screen.getByTestId("calendar-add"));
    await act(async () => { fireEvent.click(screen.getByRole("checkbox", { name: /Takayama.*to do/ })); });
    expect(store.writes[0]).toMatchObject({ table: "trip_deadlines", patch: { done_at: expect.any(String) } });
    expect(screen.getByTestId("calendar-add").textContent).toContain("Put these in the calendar");
    fireEvent.click(screen.getByTestId("calendar-add"));
    expect(screen.getByTestId("calendar-sheet").textContent).toContain("Google Calendar");
    expect(screen.getByTestId("calendar-sheet").textContent).toContain("Apple or Outlook");
  });
  it("once the calendar link exists: In your calendar", async () => {
    store.calendar_feeds = [{ user_id: "u1", token: "tok" }];
    await act(async () => { render(<BookBySection tripId="jp" />); });
    await waitFor(() => screen.getByTestId("calendar-on"));
    expect(screen.queryByTestId("calendar-add")).toBeNull();
  });
});
