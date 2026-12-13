// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import HotelDetail from "./HotelDetail";
import type { Card } from "@/types/database";

// 12 Dec 2026: a stay's booking terms, read off the uploaded confirmation.
const stay = (details: Record<string, unknown>) => ({
  id: "h", day_id: "d1", trip_id: "t", list_id: null, start_time: "15:00:00", end_time: null, position: 1,
  status: "in_itinerary", source_url: null, details: { check_out: "2027-04-19", confirmation: "ABC123", ...details },
  ai_generated: false, confirmed: true, created_at: "", place_id: "p",
  place: { id: "p", title: "Villa", type: "logistics", sub_type: "hotel", lat: 43, lng: 11, address: "Lucca" },
}) as unknown as Card;

describe("a hotel's booking terms on its card (12 Dec 2026)", () => {
  it("shows the cancel-by day, the payment and what's included", () => {
    render(<HotelDetail card={stay({ cancel_by: "2099-04-04", payment: "prepaid", includes: "Breakfast for 2 · $100 credit" })} checkInDay="2027-04-11" />);
    expect(screen.getByText("Free cancellation until")).toBeTruthy();
    expect(screen.getByTestId("cancel-by-value").textContent).toBe(new Date("2099-04-04T00:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }));
    expect(screen.getByTestId("payment-value").textContent).toBe("Prepaid");
    expect(screen.getByText("Breakfast for 2 · $100 credit")).toBeTruthy();
  });

  it("says when free cancellation has ended", () => {
    render(<HotelDetail card={stay({ cancel_by: "2020-01-01" })} checkInDay="2027-04-11" />);
    expect(screen.getByText("Free cancellation ended")).toBeTruthy();
  });

  it("an Airbnb with none of them looks as it did: no new rows", () => {
    render(<HotelDetail card={stay({})} checkInDay="2027-04-11" />);
    expect(screen.queryByTestId("cancel-by-value")).toBeNull();
    expect(screen.queryByTestId("payment-value")).toBeNull();
    expect(screen.queryByText("Includes")).toBeNull();
  });
});
