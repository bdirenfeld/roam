// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import type { Day } from "@/types/database";

/** The Bookings row in Settings (1 Oct 2026): Upload when empty, one line per kind when booked. */

let rows: unknown[] = [];
const client = { from: () => { const q: Record<string, unknown> = {}; q.select = () => q; q.eq = () => q; q.not = () => Promise.resolve({ data: rows }); return q; } };
vi.mock("@/lib/supabase/client", () => ({ createClient: () => client }));
vi.mock("@/components/ui/Toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/components/plan/ConfirmationPreviewSheet", () => ({ default: () => null }));
vi.mock("@/components/plan/DocumentsSheet", () => ({ default: (p: { onClose: () => void; onLeave: () => void }) => <><button onClick={p.onLeave}>a row</button><button onClick={p.onClose}>close</button></> }));

import BookingsSection from "./BookingsSection";

const days = Array.from({ length: 12 }, (_, i) => ({ id: `d${i}`, trip_id: "t", day_number: i + 1, date: new Date(Date.UTC(2027, 7, 24 + i)).toISOString().slice(0, 10) })) as unknown as Day[];
afterEach(() => { cleanup(); rows = []; });

describe("the Bookings row", () => {
  it("with nothing booked, one row: Bookings and an orange Upload (20 Dec 2026)", async () => {
    render(<BookingsSection tripId="t" days={days} endDate="2027-09-04" />);
    await waitFor(() => expect(screen.getByText("Upload")).toBeTruthy());
    const row = screen.getByTestId("bookings-row");
    expect(row.tagName).toBe("BUTTON");
    expect(row.textContent).toContain("Bookings");
    expect(screen.queryByText("No flight or hotel yet")).toBeNull();
    expect((screen.getByText("Upload") as HTMLElement).style.color).toBe("rgb(176, 84, 31)");
  });

  it("with a flight there and back and a villa, one line each, and the row opens Bookings", async () => {
    rows = [
      { id: "f1", day_id: "d0", place_id: "a", status: "in_itinerary", start_time: null, details: { arriving_at: "Pisa International Airport (PSA)" }, place: { sub_type: "flight_arrival", title: "Pisa Airport", address: null } },
      { id: "v1", day_id: "d0", place_id: "v", status: "in_itinerary", start_time: "14:00:00", details: {}, place: { sub_type: "hotel", title: "Villa Zambaldi", address: "Via Fonda, Lucca" } },
      { id: "f2", day_id: "d11", place_id: "a", status: "in_itinerary", start_time: null, details: { arriving_at: "Toronto Pearson (YYZ)" }, place: { sub_type: "flight_departure", title: "Pisa Airport", address: null } },
    ];
    render(<BookingsSection tripId="t" days={days} endDate="2027-09-04" />);
    // One line of counts (9 Dec 2026); the names and dates are in Bookings, a tap away.
    await waitFor(() => expect(screen.getByTestId("bookings-row").textContent).toContain("2 flights · 1 hotel"));
    expect(screen.getByTestId("bookings-row").textContent).not.toContain("Villa Zambaldi");
    expect(screen.queryByText("Upload")).toBeNull();
    expect(screen.getByTestId("bookings-row").tagName).toBe("BUTTON");
    expect(screen.getByTestId("bookings-row").textContent).toContain("Bookings");
  });

  it("a row that opens another screen closes Settings too; closing Bookings does not (21 Dec 2026)", async () => {
    rows = [{ id: "v1", day_id: "d0", place_id: "v", status: "in_itinerary", start_time: "14:00:00", details: {}, place: { sub_type: "hotel", title: "Villa Zambaldi", address: null } }];
    const onLeave = vi.fn();
    render(<BookingsSection tripId="t" days={days} endDate="2027-09-04" onLeave={onLeave} />);
    await waitFor(() => expect(screen.getByTestId("bookings-row").textContent).toContain("1 hotel"));
    fireEvent.click(screen.getByTestId("bookings-row"));
    fireEvent.click(await screen.findByText("close"));
    expect(onLeave).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("bookings-row"));
    fireEvent.click(await screen.findByText("a row"));
    expect(onLeave).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("a row")).toBeNull();
  });
});
