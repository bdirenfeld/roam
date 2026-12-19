// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import type { Card, DayWithCards, Trip } from "@/types/database";

/**
 * The week's top rows (1 Oct 2026): the Anytime lane became the hotel band,
 * and untimed cards moved into their own day's header. Tuscany as stored: the
 * villa on 24 Aug at 2 pm, a "Check out of the villa" card on 4 Sep, and the
 * Cathedral on Friday with no time.
 */

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/hooks/useCardNotes", () => ({ useCardNotes: () => {}, withNotes: (c: Card) => c, warmNotes: () => {} }));
vi.mock("@/components/day/EntryLine", () => ({ default: () => null }));
// The map, with its onDraftCreated kept so a test can play Plan my trip's part.
let mapDraftCreated: ((created: Card[]) => void) | null = null;
vi.mock("./WeekMap", () => ({ default: (p: { onDraftCreated: (c: Card[]) => void }) => { mapDraftCreated = p.onDraftCreated; return null; } }));
vi.mock("./DocumentsSheet", () => ({ default: () => null }));
vi.mock("@/components/cards/CardBottomSheet", () => ({ default: ({ card }: { card: Card }) => <div data-testid="sheet">{card.place?.title}</div> }));
vi.mock("@/components/ui/Toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/lib/offline/queuedWrite", () => ({ queuedUpdate: vi.fn(), queuedInsert: vi.fn(), queuedDelete: vi.fn() }));

// The booking upload, with its onAdded handed back so a test can play the sheet's part.
let uploadAdded: ((cards: Card[], deletedIds: string[]) => void) | null = null;
vi.mock("@/components/trip/useBookingUpload", () => ({
  useBookingUpload: (o: { onAdded: (cards: Card[], deletedIds: string[]) => void }) => { uploadAdded = o.onAdded; return { pick: vi.fn(), reading: false, element: null }; },
}));

import WeekBoard from "./WeekBoard";
import { act } from "@testing-library/react";

const villa = { id: "villa", title: "Villa Zambaldi", type: "logistics", sub_type: "hotel", lat: 43.87, lng: 10.45, address: "Via Fonda" };
const cathedral = { id: "cat", title: "Cathedral of Santa Maria", type: "activity", sub_type: "sight", lat: 43.77, lng: 11.25, address: "Piazza del Duomo" };
const card = (id: string, dayId: string, place: typeof villa, extra: Partial<Card> = {}) =>
  ({ id, trip_id: "t", day_id: dayId, place_id: place.id, place, status: "in_itinerary", position: 1, details: {}, start_time: null, end_time: null, ...extra }) as unknown as Card;

const dates = Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(2027, 7, 24 + i)).toISOString().slice(0, 10));
const days = dates.map((date, i) => ({ id: `d${i + 1}`, trip_id: "t", day_number: i + 1, date, theme: null, cards: [] as Card[] })) as unknown as DayWithCards[];
days[0].cards.push(card("in", "d1", villa, { start_time: "14:00:00" }));
days[3].cards.push(card("c1", "d4", cathedral));
days[11].cards.push(card("out", "d12", villa, { start_time: "08:00:00", details: { title: "Check out of the villa" } }));
const trip = { id: "t", title: "Tuscany", destination: "Tuscany, Italy", start_date: dates[0], end_date: dates[11] } as unknown as Trip;

afterEach(cleanup);

describe("the week's top rows", () => {
  it("has no Anytime lane and no hotel band; the villa is its check-in block", () => {
    render(<WeekBoard trip={trip} initialDays={days} initialSaved={[]} />);
    expect(screen.queryByText("Anytime")).toBeNull();
    expect(screen.queryByTestId("stay-band")).toBeNull();
    expect(screen.getByText("Check in · Villa Zambaldi")).toBeTruthy();
  });

  it("puts the untimed Cathedral in Friday's header", () => {
    render(<WeekBoard trip={trip} initialDays={days} initialSaved={[]} />);
    const untimed = screen.getAllByTestId("day-untimed");
    expect(untimed).toHaveLength(1);
    expect(untimed[0].textContent).toBe("Cathedral of Santa Maria");
    expect(untimed[0].closest("[data-testid='day-header']")?.textContent).toContain("Fri");
  });

  it("Tuscany has its villa and one place planned: only Create my trip, on the first whole day with nothing to do (19 Dec 2026)", () => {
    render(<WeekBoard trip={trip} initialDays={days} initialSaved={[]} />);
    const start = screen.getByTestId("start-here");
    // Day 1 is a travel day, which the planner never fills.
    expect(start.closest("[data-daycol]")!.getAttribute("data-daycol")).toBe("d2");
    expect(start.textContent).toContain("Plan it for me");
    expect(start.textContent).not.toMatch(/Upload|Find places/);
  });

  it("a new journey: Start here on the first whole day, Upload bookings and Create my trip, which opens the draft (19 Dec 2026)", () => {
    const empty = dates.map((date, i) => ({ id: `n${i + 1}`, trip_id: "t", day_number: i + 1, date, theme: null, cards: [] as Card[] })) as unknown as DayWithCards[];
    const opened = vi.fn();
    window.addEventListener("roam:create-trip", opened);
    const { container } = render(<WeekBoard trip={trip} initialDays={empty} initialSaved={[]} />);
    const start = screen.getByTestId("start-here");
    expect(start.closest("[data-daycol]")!.getAttribute("data-daycol")).toBe("n2");
    expect(container.querySelectorAll("[data-testid='start-here']")).toHaveLength(1);
    // The week's picker takes several files (6 Oct 2026, taps audit).
    expect(start.textContent).toContain("Upload bookings");
    expect(screen.queryByRole("button", { name: /Find places/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Plan it for me/ }));
    expect(opened).toHaveBeenCalledTimes(1);
    window.removeEventListener("roam:create-trip", opened);
    // Only the hotel booked: Create my trip is all that is left.
    cleanup();
    const booked = empty.map((d, i) => (i === 0 ? { ...d, cards: [card("in2", d.id, villa, { start_time: "14:00:00" })] } : d)) as DayWithCards[];
    render(<WeekBoard trip={trip} initialDays={booked} initialSaved={[]} />);
    expect(screen.queryByRole("button", { name: /Upload (a )?booking/ })).toBeNull();
    expect(screen.getByRole("button", { name: /Plan it for me/ })).toBeTruthy();
  });

  it("a stop planned: Start here moves to the first day still empty, with only Create my trip (19 Dec 2026)", () => {
    const planned = dates.map((date, i) => ({ id: `p${i + 1}`, trip_id: "t", day_number: i + 1, date, theme: null, cards: i === 0 ? [card("cat2", `p${i + 1}`, cathedral, { start_time: "10:00:00" })] : [] })) as unknown as DayWithCards[];
    render(<WeekBoard trip={trip} initialDays={planned} initialSaved={[]} />);
    const start = screen.getByTestId("start-here");
    expect(start.closest("[data-daycol]")!.getAttribute("data-daycol")).toBe("p2");
    expect(start.textContent).toContain("Plan it for me");
    expect(start.textContent).not.toMatch(/Upload|Find places/);
    // A draft just made: its "Journey planned · Undo" is up, so the card steps aside.
    act(() => { mapDraftCreated!([card("p9", "p3", cathedral, { start_time: "10:00:00" })]); });
    expect(screen.queryByTestId("start-here")).toBeNull();
  });

  it("Start here steps aside while Find is open, and comes back when it closes (2 Oct 2026)", () => {
    const empty = dates.map((date, i) => ({ id: `f${i + 1}`, trip_id: "t", day_number: i + 1, date, theme: null, cards: [] as Card[] })) as unknown as DayWithCards[];
    render(<WeekBoard trip={trip} initialDays={empty} initialSaved={[]} />);
    expect(screen.getByTestId("start-here")).toBeTruthy();
    act(() => { window.dispatchEvent(new CustomEvent("roam:find-open", { detail: true })); });
    expect(screen.queryByTestId("start-here")).toBeNull();
    act(() => { window.dispatchEvent(new CustomEvent("roam:find-open", { detail: false })); });
    expect(screen.getByTestId("start-here")).toBeTruthy();
  });

  it("a plan lands with no tray of the week's own: its one Undo is the sheet's \"Journey planned\" (19 Dec 2026)", () => {
    const { container } = render(<WeekBoard trip={trip} initialDays={days} initialSaved={[]} />);
    act(() => { mapDraftCreated!([card("p1", "d2", cathedral, { start_time: "10:00:00" })]); });
    expect(container.querySelector("[data-plan-tray]")).toBeNull();
    expect(container.textContent).not.toMatch(/Planned \d+ place/);
  });

  it("Undo of a plan takes its cards off the days and the saved places it added (19 Dec 2026)", () => {
    const gelato = { ...cathedral, id: "gel", title: "Gelateria dei Neri" };
    render(<WeekBoard trip={trip} initialDays={days} initialSaved={[]} />);
    act(() => { mapDraftCreated!([card("p1", "d2", gelato, { start_time: "10:00:00" })]); });
    expect(screen.getAllByText("Gelateria dei Neri").length).toBeGreaterThan(0);
    act(() => { window.dispatchEvent(new CustomEvent("roam:draft-removed", { detail: ["p1"] })); });
    expect(screen.queryByText("Gelateria dei Neri")).toBeNull();
  });

  it("an uploaded booking lands on its day without Plan my trip's tray (2 Oct 2026)", () => {
    const empty = dates.map((date, i) => ({ id: `u${i + 1}`, trip_id: "t", day_number: i + 1, date, theme: null, cards: [] as Card[] })) as unknown as DayWithCards[];
    const { container } = render(<WeekBoard trip={trip} initialDays={empty} initialSaved={[]} />);
    act(() => { uploadAdded!([card("bk", "u1", villa, { start_time: "15:00:00" })], []); });
    expect(screen.getByText("Check in · Villa Zambaldi")).toBeTruthy();
    expect(container.querySelector("[data-plan-tray]")).toBeNull();
  });

  it("next week, the last morning's villa card reads as the check-out", () => {
    render(<WeekBoard trip={trip} initialDays={days} initialSaved={[]} />);
    fireEvent.click(screen.getByRole("button", { name: "Next week" }));
    expect(screen.getByText("Check out · Villa Zambaldi")).toBeTruthy();
    expect(screen.queryByText("Check in · Villa Zambaldi")).toBeNull();
  });

  it("the week arrows name the week you're on, never past the end (was 'Week 3 of 2', 1 Dec 2026)", () => {
    render(<WeekBoard trip={trip} initialDays={days} initialSaved={[]} />);
    const prev = screen.getByRole("button", { name: "Previous week" }), next = screen.getByRole("button", { name: "Next week" });
    expect([prev.getAttribute("title"), next.getAttribute("title")]).toEqual(["Week 1 of 2", "Week 1 of 2"]);
    fireEvent.click(next);
    expect((next as HTMLButtonElement).disabled).toBe(true);
    expect([prev.getAttribute("title"), next.getAttribute("title")]).toEqual(["Week 2 of 2", "Week 2 of 2"]);
  });

  // The arrows are easy to miss (10 Dec 2026): a sideways trackpad swipe and the ← → keys turn the week too.
  const weekTitle = () => screen.getByRole("button", { name: "Next week" }).getAttribute("title");
  const swipe = (el: Element, dx: number, t0: number) => {
    for (let i = 0; i < 6; i++) {
      const e = new WheelEvent("wheel", { deltaX: dx, deltaY: 0, bubbles: true, cancelable: true });
      Object.defineProperty(e, "timeStamp", { value: t0 + i * 16 });
      act(() => { el.dispatchEvent(e); });
    }
  };

  it("a two-finger swipe on the week turns one page, and back", () => {
    const { container } = render(<WeekBoard trip={trip} initialDays={days} initialSaved={[]} />);
    const grid = container.querySelector("[data-week-scroll]")!;
    swipe(grid, 30, 1000);
    expect(weekTitle()).toBe("Week 2 of 2");
    expect(screen.getByText("Check out · Villa Zambaldi")).toBeTruthy();
    swipe(grid, -30, 2000);
    expect(weekTitle()).toBe("Week 1 of 2");
  });

  it("the ← → keys turn the week, but not while a name is being typed", () => {
    render(<WeekBoard trip={trip} initialDays={days} initialSaved={[]} />);
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(weekTitle()).toBe("Week 2 of 2");
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(weekTitle()).toBe("Week 1 of 2");
    const field = document.createElement("input"); document.body.appendChild(field);
    fireEvent.keyDown(field, { key: "ArrowRight" });
    expect(weekTitle()).toBe("Week 1 of 2");
    field.remove();
  });

  it("hidden dialogs the page always carries don't block the keys; one on screen does (live, 10 Dec 2026)", () => {
    render(<WeekBoard trip={trip} initialDays={days} initialSaved={[]} />);
    // The phone's install banner (display:none on a computer) and Featurebase's iframe.
    const banner = document.createElement("div"); banner.setAttribute("role", "dialog"); document.body.appendChild(banner);
    const fb = document.createElement("iframe"); fb.setAttribute("role", "dialog");
    Object.defineProperty(fb, "getClientRects", { value: () => [{}] }); document.body.appendChild(fb);
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(weekTitle()).toBe("Week 2 of 2");
    const open = document.createElement("div"); open.setAttribute("role", "dialog");
    Object.defineProperty(open, "getClientRects", { value: () => [{}] }); document.body.appendChild(open);
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(weekTitle()).toBe("Week 2 of 2");
    banner.remove(); fb.remove(); open.remove();
  });
});
describe("day names on the week (6 Oct 2026, designer audit)", () => {
  // Tuscany as stored: no day has a typed name (days.theme is null on all 12),
  // and the old header printed the automatic one — "Piazza San Michele" over
  // the Piazza San Michele card in the same column.
  const piazza = { id: "psm", title: "Piazza San Michele", type: "activity", sub_type: "self_directed", lat: 43.84, lng: 10.5, address: "Piazza San Michele, Lucca" };
  const named = dates.map((date, i) => ({
    id: `n${i + 1}`, trip_id: "t", day_number: i + 1, date,
    theme: i === 1 ? "Rest, Lucca evening" : null,
    cards: i === 0 ? [card("p1", "n1", piazza as unknown as typeof villa, { start_time: "10:00:00", end_time: "12:30:00" })] : [] as Card[],
  })) as unknown as DayWithCards[];

  it("prints a name he typed, and no automatic one", () => {
    render(<WeekBoard trip={trip} initialDays={named} initialSaved={[]} />);
    const names = screen.getAllByTestId("day-name").map((n) => n.textContent?.trim());
    expect(names[0]).toBe("");                  // automatic "Piazza San Michele": hidden
    expect(names[1]).toBe("Rest, Lucca evening"); // typed: shown
    // The card itself is still on the board.
    expect(screen.getAllByText("Piazza San Michele").length).toBeGreaterThan(0);
  });

  it("one click on the day names it: 'Day at sea', Enter, saved and shown (17 Nov 2026, Don)", async () => {
    const { queuedUpdate } = await import("@/lib/offline/queuedWrite");
    (queuedUpdate as unknown as { mockResolvedValue: (v: unknown) => void }).mockResolvedValue({ queued: false, error: null });
    render(<WeekBoard trip={trip} initialDays={named} initialSaved={[]} />);
    expect(screen.getAllByTestId("name-day-hint")[0].textContent).toBe("Name this day");
    fireEvent.click(screen.getAllByRole("button", { name: "Give this day a name" })[0]);
    const input = screen.getByLabelText("Name this day") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "Day at sea" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await act(async () => {});
    expect(screen.getAllByTestId("day-name")[0].textContent).toBe("Day at sea");
    expect(queuedUpdate).toHaveBeenCalledWith("days", { id: named[0].id }, { theme: "Day at sea" });
    // A named day's name is its own door to rename it.
    expect(screen.getByRole("button", { name: "Rename Day at sea" })).toBeTruthy();
  });

  it("naming opens with the automatic name as the hint, and the … menu no longer repeats it", () => {
    render(<WeekBoard trip={trip} initialDays={named} initialSaved={[]} />);
    fireEvent.click(screen.getAllByRole("button", { name: "Give this day a name" })[0]);
    expect((screen.getByLabelText("Name this day") as HTMLInputElement).placeholder).toBe("Piazza San Michele");
    fireEvent.click(screen.getAllByRole("button", { name: "Day actions" })[0]);
    expect(screen.queryByText("Rename this day")).toBeNull();
    expect(screen.getByText("Give these times")).toBeTruthy();
  });
});

describe("the opened day's note line (6 Oct 2026 bug: a raw **Intent**)", () => {
  it("shows the note's first sentence, not its heading", () => {
    const piazza = { id: "psm2", title: "Piazza San Michele", type: "activity", sub_type: "self_directed", lat: 43.84, lng: 10.5, address: null };
    const withNote = dates.map((date, i) => ({
      id: `w${i + 1}`, trip_id: "t", day_number: i + 1, date, theme: null,
      cards: i === 0 ? [card("pn", "w1", piazza as unknown as typeof villa, { start_time: "10:00:00", end_time: "12:30:00", details: { notes: "**Intent**\nThe heart of Lucca, a Romanesque church in a wide square.\n\n**Know before you go**\n- Free." } })] : [] as Card[],
    })) as unknown as DayWithCards[];
    const { container } = render(<WeekBoard trip={trip} initialDays={withNote} initialSaved={[]} />);
    fireEvent.click(screen.getAllByTestId("day-header")[0]);
    expect(screen.getByTestId("day-focused")).toBeTruthy();
    expect(container.textContent).not.toMatch(/\*\*Intent\*\*/);
    expect(screen.getAllByText("The heart of Lucca, a Romanesque church in a wide square.").length).toBeGreaterThan(0);
  });
});

describe("a cruise's port on the week (17 Nov 2026, Don)", () => {
  const port = { id: "grund", title: "Grundarfjörður", type: "logistics", sub_type: "port", lat: 64.92, lng: -23.25, address: "Grundarfjörður" };
  const withPort = days.map((d, i) => i === 1
    ? { ...d, cards: [card("p1", d.id, port as typeof villa, { start_time: "07:00:00", end_time: "18:00:00" })] }
    : d) as unknown as DayWithCards[];

  it("names its day in the header with its times, and paints ship time blue around the hours ashore", () => {
    const { container } = render(<WeekBoard trip={trip} initialDays={withPort} initialSaved={[]} />);
    const port = screen.getByTestId("day-port");
    expect(port.textContent).toContain("Grundarfjörður");
    expect(port.textContent).toContain("7am–6pm");
    expect(container.querySelector('[data-port-marker]')).toBeNull();
    // Ashore 7am (the grid's first hour) to 6pm; on the ship from 6pm.
    const bands = Array.from(container.querySelectorAll(`[data-ship="d2"]`)) as HTMLElement[];
    expect(bands).toHaveLength(1);
    expect(parseFloat(bands[0].style.top)).toBe(11 * 48);
    // A port day is named by its port: no "Name this day" hint on it.
    const header = port.closest(".group") as HTMLElement;
    expect(header.querySelector('[data-testid="name-day-hint"]')).toBeNull();
    expect(screen.getAllByTestId("name-day-hint").length).toBeGreaterThan(0); // the other days keep it
  });

  it("a night in port: no ship time from docking that day to all aboard the next", () => {
    const isa = { ...port, id: "isa", title: "Ísafjörður" };
    const night = days.map((d, i) => i === 1
      ? { ...d, cards: [card("p2", d.id, isa as typeof villa, { start_time: "08:00:00", end_time: "18:00:00", details: { overnight: true } })] }
      : d) as unknown as DayWithCards[];
    const { container } = render(<WeekBoard trip={trip} initialDays={night} initialSaved={[]} />);
    const labels = screen.getAllByTestId("day-port").map((b) => b.textContent);
    expect(labels.some((t) => /8am → \w{3} 6pm/.test(t ?? ""))).toBe(true);
    expect(labels.some((t) => t?.includes("until 6pm"))).toBe(true);
    // One port, one cruise day: on board only before docking at 8am.
    const bands = Array.from(container.querySelectorAll(`[data-ship]`)) as HTMLElement[];
    expect(bands).toHaveLength(1);
    expect(parseFloat(bands[0].style.top)).toBe(0);
    expect(parseFloat(bands[0].style.height)).toBe(48);
  });

  it("the port's name opens its card", () => {
    render(<WeekBoard trip={trip} initialDays={withPort} initialSaved={[]} />);
    fireEvent.click(screen.getByTestId("day-port"));
    expect(screen.getByTestId("sheet").textContent).toBe("Grundarfjörður");
  });
});

describe("read only: a guest's week (17 Nov 2026)", () => {
  const withCard = days.map((d, i) => i === 0 ? { ...d, cards: [card("v1", d.id, villa, { start_time: "10:00:00", end_time: "12:00:00" })] } : d) as unknown as DayWithCards[];
  it("opens a block on a press, offers no day menu, no naming, no resize, no start here", () => {
    const { container } = render(<WeekBoard trip={trip} initialDays={withCard} initialSaved={[]} readOnly />);
    expect(screen.queryAllByLabelText("Day actions")).toHaveLength(0);
    expect(screen.queryAllByTestId("name-day-hint")).toHaveLength(0);
    expect(container.querySelector('[aria-label="Change the end time"]')).toBeNull();
    const block = container.querySelector('[data-card-id="v1"]') as HTMLElement;
    fireEvent.pointerDown(block, { button: 0 });
    expect(screen.getByTestId("sheet")).toBeTruthy();
  });
});

describe("the ship's blue says what it is (17 Nov 2026)", () => {
  it("a stretch on board of 2 h or more reads \"On board\"; a full day at sea reads \"At sea\"", () => {
    const port = { id: "grund2", title: "Grundarfjörður", type: "logistics", sub_type: "port", lat: 64.92, lng: -23.25, address: "Grundarfjörður" };
    const withPort = days.map((d, i) => i === 1
      ? { ...d, cards: [card("p9", d.id, port as typeof villa, { start_time: "07:00:00", end_time: "18:00:00" })] }
      : i === 2 ? { ...d, theme: "Day at sea" } : d) as unknown as DayWithCards[];
    const { container } = render(<WeekBoard trip={trip} initialDays={withPort} initialSaved={[]} />);
    const labels = Array.from(container.querySelectorAll("[data-ship-label]")).map((n) => n.textContent);
    expect(labels).toContain("directions_boatOn board");
    expect(labels).toContain("directions_boatAt sea");
  });
});

describe("the week says when the ship docks (1 Dec 2026)", () => {
  it("draws \"Docked in <port> · <time>\" where the time ashore starts, and it opens the port", () => {
    const port = { id: "grund4", title: "Grundarfjörður", type: "logistics", sub_type: "port", lat: 64.92, lng: -23.25, address: "Grundarfjörður" };
    const withPort = days.map((d, i) => i === 1 ? { ...d, cards: [card("p11", d.id, port as typeof villa, { start_time: "08:00:00", end_time: "18:00:00" })] } : d) as unknown as DayWithCards[];
    const { container } = render(<WeekBoard trip={trip} initialDays={withPort} initialSaved={[]} />);
    const docked = container.querySelector('[data-docked="p11"]') as HTMLButtonElement;
    expect(docked.textContent).toContain("Docked in Grundarfjörður · 8am");
    fireEvent.click(docked);
    expect(screen.getByTestId("sheet").textContent).toBe("Grundarfjörður");
  });
});

describe("the Docked line never sits on a plan that starts when the ship docks (5 Dec 2026, Dad's Pitons tour)", () => {
  it("moves above the docking time, clear of the tour's card", () => {
    const port = { id: "cast", title: "Castries", type: "logistics", sub_type: "port", lat: 14.01, lng: -60.99, address: "Castries" };
    const withTour = days.map((d, i) => i === 1 ? { ...d, cards: [
      card("p12", d.id, port as typeof villa, { start_time: "08:00:00", end_time: "17:00:00" }),
      card("t1", d.id, cathedral as typeof villa, { start_time: "08:00:00", end_time: "12:00:00" }),
    ] } : d) as unknown as DayWithCards[];
    const { container } = render(<WeekBoard trip={trip} initialDays={withTour} initialSaved={[]} />);
    const docked = container.querySelector('[data-docked="p12"]') as HTMLElement | null;
    const block = container.querySelector('[data-card-id="t1"]') as HTMLElement;
    const bt = parseFloat(block.style.top), bh = parseFloat(block.style.height);
    if (docked) {
      const y = parseFloat(docked.style.top);
      expect(y + 18 <= bt || y >= bt + bh).toBe(true);
    }
    const ships = Array.from(container.querySelectorAll("[data-ship-label]")) as HTMLElement[];
    for (const sl of ships) {
      const band = sl.parentElement as HTMLElement;
      const y = parseFloat(band.style.top) + parseFloat(sl.style.top);
      if (band.dataset.ship === block.closest("[data-daycol]")?.getAttribute("data-daycol")) expect(y + 18 <= bt || y >= bt + bh).toBe(true);
    }
  });
});

describe("clicking the ship's label opens the port it left (18 Nov 2026)", () => {
  it("On board and At sea open the card of the port the ship just left; the blue itself stays unclickable", () => {
    const port = { id: "grund3", title: "Grundarfjörður", type: "logistics", sub_type: "port", lat: 64.92, lng: -23.25, address: "Grundarfjörður" };
    const withPort = days.map((d, i) => i === 1
      ? { ...d, cards: [card("p10", d.id, port as typeof villa, { start_time: "07:00:00", end_time: "18:00:00" })] }
      : i === 2 ? { ...d, theme: "Day at sea" } : d) as unknown as DayWithCards[];
    const { container } = render(<WeekBoard trip={trip} initialDays={withPort} initialSaved={[]} />);
    const buttons = Array.from(container.querySelectorAll("button[data-ship-label]")) as HTMLButtonElement[];
    expect(buttons.map((b) => b.textContent)).toEqual(["directions_boatOn board", "directions_boatAt sea"]);
    expect(buttons.every((b) => b.dataset.shipSource === "p10")).toBe(true);
    expect(screen.queryByTestId("sheet")).toBeNull();
    fireEvent.click(buttons[1]);
    expect(screen.getByTestId("sheet").textContent).toBe("Grundarfjörður");
    // the first morning has no port before it on this trip, so it stays a plain label
    expect(container.querySelector("[data-ship-label]:not(button)")).toBeNull();
  });
});

describe("a note on the week has a glyph too (17 Nov 2026)", () => {
  it("leads with edit_note, like the phone's tile", () => {
    const withNote = days.map((d, i) => i === 0 ? { ...d, cards: [{ id: "n1", trip_id: "t", day_id: d.id, place_id: null, place: null, status: "in_itinerary", position: 1, start_time: "09:00:00", end_time: "10:00:00", details: { title: "Pack the car" } } as unknown as Card] } : d) as unknown as DayWithCards[];
    const { container } = render(<WeekBoard trip={trip} initialDays={withNote} initialSaved={[]} />);
    expect((container.querySelector('[data-card-id="n1"]') as HTMLElement).textContent).toContain("edit_note");
  });
});

describe("time in the air, shaded (18 Nov 2026)", () => {
  it("his Tuscany placeholders: grey from 7 pm to landing, 'In the air · to Pisa' opens the takeoff card; the port anchor is blue", () => {
    const yyz = { id: "yyz", title: "YYZ Terminal 1", type: "logistics", sub_type: "flight_arrival", lat: 43.68, lng: -79.61, address: "Mississauga" };
    const psa = { id: "psa", title: "Pisa International Airport", type: "logistics", sub_type: "flight_arrival", lat: 43.69, lng: 10.4, address: "Pisa" };
    const flown = days.map((d, i) => i === 0
      ? { ...d, cards: [card("f1", d.id, yyz as typeof villa, { start_time: "19:00:00", details: { origin_airport: "YYZ", arriving_at: "PSA" } })] }
      : i === 1 ? { ...d, cards: [card("f2", d.id, psa as typeof villa, { start_time: "11:30:00", end_time: "12:30:00", details: { origin_airport: "YYZ", arriving_at: "PSA" } })] } : d) as unknown as DayWithCards[];
    const { container } = render(<WeekBoard trip={trip} initialDays={flown} initialSaved={[]} />);
    const bands = Array.from(container.querySelectorAll("[data-air]")) as HTMLElement[];
    expect(bands.map((b) => b.getAttribute("data-air"))).toEqual(["d1", "d2"]);
    const labels = Array.from(container.querySelectorAll("button[data-air-label]")) as HTMLButtonElement[];
    expect(labels.map((l) => l.textContent)).toEqual(["flightIn the air · to Pisa", "flightIn the air · to Pisa"]);
    expect(labels.every((l) => l.dataset.airSource === "f1")).toBe(true);
    fireEvent.click(labels[1]);
    expect(screen.getByTestId("sheet").textContent).toBe("YYZ Terminal 1");
  });
});

describe("connecting flights on the week (19 Nov 2026)", () => {
  it("one band to Pisa via Frankfurt; the layover hatched and labelled, opening the next flight", () => {
    const fra = { id: "fra", title: "Frankfurt Airport", type: "logistics", sub_type: "flight_arrival", lat: 50.03, lng: 8.56, address: "Frankfurt" };
    const psa = { id: "psa", title: "Pisa International Airport", type: "logistics", sub_type: "flight_arrival", lat: 43.69, lng: 10.4, address: "Pisa" };
    const flown = days.map((d, i) => i === 0
      ? { ...d, cards: [card("ac", d.id, fra as typeof villa, { start_time: "19:00:00", end_time: "08:35:00", details: { origin_airport: "Toronto Pearson (YYZ)", arriving_at: "Frankfurt (FRA)" } })] }
      : i === 1 ? { ...d, cards: [card("lh", d.id, psa as typeof villa, { start_time: "10:00:00", end_time: "11:30:00", details: { origin_airport: "Frankfurt FRA", arriving_at: "Pisa PSA" } })] } : d) as unknown as DayWithCards[];
    const { container } = render(<WeekBoard trip={trip} initialDays={flown} initialSaved={[]} />);
    expect((Array.from(container.querySelectorAll("button[data-air-label]")) as HTMLElement[]).map((l) => l.textContent))
      .toEqual(["flightIn the air · to Pisa · via Frankfurt", "flightIn the air · to Pisa · via Frankfurt"]);
    const lay = container.querySelector("button[data-layover-label]") as HTMLButtonElement;
    expect(lay.textContent).toBe("⇄1 h 25 layover · Frankfurt");
    fireEvent.click(lay);
    expect(screen.getByTestId("sheet").textContent).toBe("Pisa International Airport");
  });
});
