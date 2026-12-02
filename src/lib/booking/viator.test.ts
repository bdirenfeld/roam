import { describe, it, expect } from "vitest";
import { toursRow, viatorLink, isTour } from "./viator";
import type { CheckCard } from "./checklist";

const trip = { destination: "Florence, Italy", start_date: "2027-08-27", end_date: "2027-08-30", party_size: 5, party_ages: null };
const days = [{ id: "d27", date: "2027-08-27" }, { id: "d28", date: "2027-08-28" }, { id: "d29", date: "2027-08-29" }];
const card = (id: string, o: Partial<CheckCard>): CheckCard => ({ id, day_id: "d28", place_id: null, status: "in_itinerary", confirmed: true, ...o });

describe("Tours row (2 Dec 2026, Viator)", () => {
  it("links to Viator's search for the place with Roam's partner tag, exactly as Viator's link tool builds it", () => {
    expect(viatorLink("Florence")).toBe("https://www.viator.com/searchResults/all?text=Florence&pid=P00335507&mcid=42383&medium=link");
    expect(viatorLink("San Gimignano")).toContain("text=San+Gimignano&pid=P00335507");
  });

  it("is open, naming the place, when no tour is booked", () => {
    expect(toursRow({ trip, days, cards: [] })).toEqual({
      title: "Tours", line: "Florence · tours and day trips on Viator", state: "open", dayId: null,
      url: "https://www.viator.com/searchResults/all?text=Florence&pid=P00335507&mcid=42383&medium=link",
    });
  });

  it("ticks for a tour on the days marked Booked, and still links to Viator for more", () => {
    const r = toursRow({ trip, days, cards: [card("t", { place: { sub_type: "guided", title: "Uffizi guided tour" } })] });
    expect(r).toMatchObject({ state: "booked", line: "Uffizi guided tour · 28 Aug", dayId: "d28" });
    expect(r.url).toContain("pid=P00335507");
  });

  it("counts a place added from a Viator search, and says how many", () => {
    const cards = [
      card("a", { day_id: "d29", place: { sub_type: "restaurant", title: "Cooking class" }, details: { notes: "Viator 12345P1 · 3 h" } }),
      card("b", { day_id: "d27", place: { sub_type: "tour", title: "Duomo climb" } }),
    ];
    expect(toursRow({ trip, days, cards })).toMatchObject({ state: "booked", line: "2 tours booked · more on Viator", dayId: "d27" });
  });

  it("ignores tours not marked Booked, saved ideas, cut cards, cards off the days and non-tours", () => {
    const cards = [
      card("1", { confirmed: false, place: { sub_type: "guided" } }),
      card("2", { status: "interested", place: { sub_type: "guided" } }),
      card("3", { status: "cut", place: { sub_type: "guided" } }),
      card("4", { day_id: "elsewhere", place: { sub_type: "guided" } }),
      card("5", { place: { sub_type: "museum", title: "Uffizi" } }),
    ];
    expect(toursRow({ trip, days, cards }).state).toBe("open");
    expect(isTour(card("x", { details: { notes: "Booked on viator.com" } }))).toBe(false); // the word, not part of a domain
  });

  it("uses the whole destination when it has no comma", () => {
    expect(toursRow({ trip: { ...trip, destination: "Tuscany" }, days, cards: [] }).line).toBe("Tuscany · tours and day trips on Viator");
  });
});
