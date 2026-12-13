// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import CardSurface from "./CardSurface";
import EventDetail from "./detail/EventDetail";
import type { Card } from "@/types/database";

/** 12 Dec 2026: an indicative flight never reads as booked, and an event card shows its dates, tickets and schedule. */
const flight = (details: Record<string, unknown>, confirmed: boolean) => ({
  id: "f1", trip_id: "t", day_id: "d", place_id: "p", status: "in_itinerary", position: 0,
  start_time: "18:00:00", end_time: "20:00:00", confirmed, archived: false,
  details: { origin_airport: "YYZ", arriving_at: "LGA", title: "Fly to LaGuardia", ...details },
  place: { id: "p", title: "LaGuardia Airport", type: "logistics", sub_type: "flight_arrival", address: "Queens, NY", hours: null },
}) as unknown as Card;

describe("indicative flights and event cards", () => {
  it("an indicative flight's row says Indicative, not Booked; a booked one says Booked only", () => {
    const plan = render(<CardSurface card={flight({ indicative: true }, false)} dayDate="2027-10-03" />);
    expect(plan.getByTestId("indicative-tag").textContent).toBe("Indicative");
    expect(plan.queryByLabelText("Booked")).toBeNull();
    plan.unmount();
    const bought = render(<CardSurface card={flight({ confirmation: "ABC123", indicative: true }, true)} dayDate="2027-10-03" />);
    expect(bought.queryByTestId("indicative-tag")).toBeNull();
    expect(bought.getByLabelText("Booked")).toBeTruthy();
  });
  it("EventDetail shows the dates, ticket stage, venue and the projected schedule by day", () => {
    const card = {
      id: "e", place: { type: "activity", sub_type: "event" },
      details: { title: "Welcome Conference", venue: "Javits Center, New York", event: {
        start_date: "2027-10-03", end_date: "2027-10-06", venue: "Javits Center, New York", tickets: "on_sale", ticket_url: "https://example.com/t",
        schedule_basis: "Projected from the 2026 programme",
        schedule: [{ date: "2027-10-03", time: "18:00", end_time: null, title: "Welcome reception" }, { date: "2027-10-04", time: "09:00", end_time: null, title: "Keynote" }],
      } },
    } as unknown as Card;
    const r = render(<EventDetail card={card} />);
    const facts = r.getByTestId("event-facts").textContent ?? "";
    expect(facts).toContain("Oct 3 – 6");
    expect(facts).toContain("On sale");
    const sched = r.getByTestId("event-schedule").textContent ?? "";
    expect(sched).toContain("Projected from the 2026 programme");
    expect(sched).toContain("Sun Oct 3");
    expect(sched).toContain("6:00 pmWelcome reception");
    expect(sched).toContain("Mon Oct 4");
    expect(r.container.textContent).toContain("Javits Center, New York");
  });
});
