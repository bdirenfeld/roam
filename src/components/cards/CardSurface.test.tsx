// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import CardSurface from "./CardSurface";
import type { Card } from "@/types/database";

/**
 * Row E (24 Sep 2026), rendered. The rail is the time and nothing else; the
 * category glyph leads the subtitle instead of the category word; every row
 * carries a tile, note or place, photo or not. Shapes copied from Tuscany
 * Day 8 rows: a restaurant with an address, and a note with no place.
 */
const placeCard = {
  id: "c1", trip_id: "t", day_id: "d", place_id: "p1", status: "in_itinerary", position: 3,
  start_time: "12:30:00", end_time: null, confirmed: false, archived: false, details: null,
  place: {
    id: "p1", title: "Trattoria Mario", type: "food", sub_type: "restaurant", lat: 43.77, lng: 11.25,
    address: "Via Rosina, 2r, 50123 Firenze FI, Italy", google_place_id: "g", cover_image_url: null,
    rating: 4.6, price_level: 2, website: null, phone: null, hours: null, loved: false, loved_at: null,
  },
} as unknown as Card;

const noteCard = {
  id: "c2", trip_id: "t", day_id: "d", place_id: null, status: "in_itinerary", position: 5,
  start_time: "15:30:00", end_time: "18:30:00", confirmed: false, archived: false,
  details: { title: "Back from Florence, last swim", notes: "3pm train home. Dinner in Lucca at 7:30." },
  place: null,
} as unknown as Card;

describe("CardSurface — Row E", () => {
  it("leads the grey line with the pin's number, plain, no ring (15 Nov 2026, the Outlook row)", () => {
    const { container } = render(<CardSurface card={placeCard} dayDate="2027-08-31" pinIndex={3} />);
    const n = container.querySelector('[data-pin-number]') as HTMLElement;
    expect(n.textContent).toBe("3 ·");
    expect(n.className).not.toContain("rounded-full");
    expect(n.parentElement?.textContent).toMatch(/Via Rosina/);
    expect(container.textContent).toMatch(/12:30/);
  });

  it("puts how long it lasts under the time (15 Nov 2026, the Outlook row)", () => {
    const timed = { ...placeCard, end_time: "13:45:00" } as unknown as Card;
    const { getByTestId } = render(<CardSurface card={timed} dayDate="2027-08-31" />);
    expect(getByTestId("row-length").textContent).toBe("1 h 15");
  });

  it("shows the category as one grey icon in its own column, not the category word", () => {
    const { container } = render(<CardSurface card={placeCard} dayDate="2027-08-31" />);
    expect(container.textContent).not.toMatch(/Restaurant ·/);
    expect(container.textContent).toMatch(/Via Rosina/);
    const icon = container.querySelector("[data-row-icon]") as HTMLElement;
    expect(icon.textContent).toBe("restaurant");
    expect(icon.style.color).toBe("rgba(26, 26, 46, 0.5)");
  });

  it("gives a note the note icon, so the icon column never drops out", () => {
    const { container } = render(<CardSurface card={noteCard} dayDate="2027-08-31" />);
    expect(container.querySelector("[data-row-icon]")?.textContent).toBe("edit_note");
  });

  it("is two lines, no exceptions: the rating sits on the meta line, not a third", () => {
    const { container } = render(<CardSurface card={placeCard} dayDate="2027-08-31" />);
    const title = Array.from(container.querySelectorAll("p")).find((e) => /Trattoria Mario/.test(e.textContent ?? ""));
    expect(title).toBeTruthy();
    const meta = title!.parentElement!.nextElementSibling as HTMLElement;
    expect(meta.textContent).toMatch(/Via Rosina/);
    expect(meta.textContent).toMatch(/★ 4\.6/);
    // nothing renders after the meta line inside the text column
    expect(meta.nextElementSibling).toBeNull();
  });

  it("shows no photo on the row; the photo lives in the card sheet (15 Nov 2026)", () => {
    const { container } = render(<CardSurface card={placeCard} dayDate="2027-08-31" />);
    expect(container.querySelector("img")).toBeNull();
  });
});

describe("the time chip is finger-sized (6 Oct 2026, taps audit)", () => {
  it("a tap on the wider target around the label opens the time sheet, not the card", async () => {
    const { fireEvent } = await import("@testing-library/react");
    const calls: string[] = [];
    const { getByTestId } = render(<CardSurface card={placeCard} onTap={() => calls.push("card")} onTimeTap={() => calls.push("time")} />);
    const target = getByTestId("time-chip-target");
    expect(target.className).toContain("-inset-y-[13px]");
    fireEvent.click(target);
    expect(calls).toEqual(["time"]);
  });
});

/**
 * The Booked pill on the card's face is status, not a control (6 Oct 2026,
 * taps audit): one tap on it un-booked the card with no toast and no Undo.
 * Booking and un-booking is the Booked switch in the card's ⋯ menu; a tap on
 * the pill opens the card like the rest of the row.
 */
describe("CardSurface — the Booked pill", () => {
  const booked = { ...placeCard, confirmed: true } as unknown as Card;

  it("is not a button, and a tap on it opens the card instead of un-booking", () => {
    const onTap = vi.fn();
    const unbook = vi.fn();
    // Even a host that still hands over the old handler cannot un-book from the face.
    const legacy = { onToggleConfirmed: unbook } as object;
    const { getByText, getAllByRole } = render(<CardSurface card={booked} dayDate="2027-08-31" onTap={onTap} {...legacy} />);
    const pill = getByText("Booked").closest("span") as HTMLElement;
    expect(pill.getAttribute("role")).toBeNull();
    expect(pill.getAttribute("tabindex")).toBeNull();
    // The only button is the card itself.
    expect(getAllByRole("button")).toHaveLength(1);
    fireEvent.click(pill);
    expect(unbook).not.toHaveBeenCalled();
    expect(onTap).toHaveBeenCalledTimes(1);
  });

  it("looks the same: still the tick and the word, in the green tint", () => {
    const { getByText } = render(<CardSurface card={booked} dayDate="2027-08-31" />);
    const pill = getByText("Booked").closest("span") as HTMLElement;
    expect(pill.getAttribute("aria-label")).toBe("Booked");
    expect(pill.className).toContain("rounded-[5px]");
    expect(pill.querySelector("svg")).toBeTruthy();
  });
});

/**
 * The travel leg row (7 Oct 2026, mock d13). The G Adventures journey's Day 23
 * as converted: the truck from Lusaka to Mfuwe, 6 AM to 7 PM. The title reads
 * the route in full, the line under it the mode and the length, and the chip
 * shows the range.
 */
const legCard = {
  id: "b7580610", trip_id: "t", day_id: "d23", place_id: "p-mfuwe", status: "in_itinerary", position: 0,
  start_time: "06:00:00", end_time: "19:00:00", confirmed: false, archived: false,
  details: {
    title: "Lusaka → Mfuwe", named: true, mode: "drive", mode_label: "Overland truck",
    from: { title: "Lusaka", lat: -15.4154677, lng: 28.2773267 },
  },
  place: {
    id: "p-mfuwe", title: "Mfuwe", type: "logistics", sub_type: "transit", lat: -13.2549974, lng: 31.9326952,
    address: "Mfuwe, Zambia", google_place_id: "g", cover_image_url: null,
    rating: null, price_level: null, website: null, phone: null, hours: null, loved: false, loved_at: null,
  },
} as unknown as Card;

describe("CardSurface — a travel leg (7 Oct 2026)", () => {
  it("titles the row 'Lusaka → Mfuwe' and says 'Overland truck · 13 h' under it, not the address", () => {
    const { container } = render(<CardSurface card={legCard} dayDate="2027-02-22" onTimeTap={() => {}} />);
    expect(container.textContent).toContain("Lusaka → Mfuwe");
    expect(container.textContent).toContain("Overland truck · 13 h");
    expect(container.textContent).not.toContain("Mfuwe, Zambia");
  });

  it("the time shows the start, and how long it takes under it", () => {
    const { getByRole, getByTestId } = render(<CardSurface card={legCard} dayDate="2027-02-22" onTimeTap={() => {}} />);
    expect(getByRole("button", { name: /Change the time/ }).textContent).toMatch(/6:00 am/);
    expect(getByTestId("row-length").textContent).toBe("13 h");
  });

  it("the subtitle leads with the mode glyph (a car), not the transit sign", () => {
    const { container } = render(<CardSurface card={legCard} dayDate="2027-02-22" />);
    expect(container.innerHTML).toContain("directions_car");
    expect(container.innerHTML).not.toContain("directions_transit");
  });

  it("a transit stop with no start still reads as a stop: one time, its address", () => {
    const stop = { ...legCard, details: { title: "Pick up rental car" } } as unknown as Card;
    const { container, queryByTestId } = render(<CardSurface card={stop} dayDate="2027-02-22" onTimeTap={() => {}} />);
    expect(container.textContent).toContain("Mfuwe, Zambia");
    // One time, never a range: the end shows only as the length under it (15 Nov 2026).
    expect(container.textContent).not.toMatch(/7:00 pm/i);
    expect(queryByTestId("row-length")?.textContent).toBe("13 h");
  });
});

describe("a flight in the list sits at takeoff (5 Dec 2026)", () => {
  it("Dad's 8:15 YYZ → BGI reads 8:15 on the rail, 'lands 2:25 PM' on its line, with a takeoff glyph", () => {
    const flight = {
      ...placeCard, id: "fl", start_time: "08:15:00", end_time: "14:25:00",
      details: { origin_airport: "YYZ", arriving_at: "BGI", departure_time: "08:15", arrival_time: "14:25" },
      place: { ...placeCard.place!, title: "Grantley Adams International Airport", type: "logistics", sub_type: "flight_arrival", address: null },
    } as unknown as Card;
    const { container } = render(<CardSurface card={flight} dayDate="2027-01-04" />);
    const text = container.textContent ?? "";
    expect(text).toMatch(/8:15/);
    expect(text).toMatch(/YYZ → BGI · lands 2:25/);
    expect(container.innerHTML).toContain("flight_takeoff");
    expect(container.innerHTML).not.toContain("flight_land");
  });
});
