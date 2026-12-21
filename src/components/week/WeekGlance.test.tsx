// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, act } from "@testing-library/react";

/**
 * The sideways week, rendered and driven by a finger (20 Dec 2026). The first mock passed with a
 * mouse and failed on his phone, so these press, hold and drag the stops the way a finger does.
 */

const writes: { match: Record<string, string>; payload: Record<string, unknown> }[] = [];
vi.mock("@/lib/offline/queuedWrite", () => ({
  queuedUpdate: vi.fn((_t: string, match: Record<string, string>, payload: Record<string, unknown>) => { writes.push({ match, payload }); return Promise.resolve({ queued: false, error: null }); }),
}));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/components/cards/CardBottomSheet", () => ({ default: ({ card }: { card: { id: string } }) => <div data-testid="side-card">{card.id}</div> }));

import WeekGlance from "./WeekGlance";
import type { Card, Day } from "@/types/database";

const days = [
  { id: "d1", trip_id: "t", date: "2028-04-03", day_number: 1 },
  { id: "d2", trip_id: "t", date: "2028-04-04", day_number: 2 },
  { id: "d3", trip_id: "t", date: "2028-04-05", day_number: 3 },
] as unknown as Day[];
const card = (id: string, day: string, title: string, start: string, end: string) => ({
  id, trip_id: "t", day_id: day, status: "in_itinerary", start_time: start, end_time: end, confirmed: false, details: null,
  place_id: `p${id}`, place: { id: `p${id}`, title, type: "activity", sub_type: "museum" },
}) as unknown as Card;
const cards = [
  card("kyu", "d1", "Kyukyodo", "14:00:00", "15:00:00"),
  card("disney", "d2", "Tokyo DisneySea", "09:45:00", "16:45:00"),
  card("ghibli", "d3", "Ghibli Museum", "12:00:00", "14:30:00"),
];

// The geometry WeekGlance works out for jsdom's 1024 × 768 window: 8 am to 10 pm, no all-day row.
const colW = Math.max(150, (1024 - 42 - 12) / 4.5);
const pph = Math.max(30, (768 - 22) / 14);
const X = (day: number) => 42 + day * colW + 40;
const Y = (min: number) => 22 + (min / 60 - 8) * pph + 4;

const fire = (el: EventTarget, type: string, x: number, y: number) => {
  act(() => { el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 })); });
};
const wait = (ms: number) => act(() => new Promise((r) => setTimeout(r, ms)));
const block = (id: string) => document.querySelector(`[data-glance-card="${id}"]`) as HTMLElement;

function show(readOnly = false) {
  return render(<WeekGlance tripId="t" tripEnd="2028-04-06" days={days} dayId="d1" dayCards={[cards[0]]} onOpenCard={vi.fn()} enabled forceOpen cards={cards} readOnly={readOnly} />);
}

beforeEach(() => { writes.length = 0; Object.defineProperty(window, "innerWidth", { value: 1024, configurable: true }); Object.defineProperty(window, "innerHeight", { value: 768, configurable: true }); });
afterEach(cleanup);

describe("the sideways week: hold to move, handles to resize", () => {
  it("held half a second, a stop lifts, follows the finger to another day, and saves there", async () => {
    show();
    const x0 = X(0), y0 = Y(14 * 60);
    fire(block("kyu"), "pointerdown", x0, y0);
    await wait(450);
    expect(screen.getByTestId("glance-lifted").textContent).toContain("Kyukyodo");
    fire(window, "pointermove", X(1), y0 + 2.5 * pph);
    fire(window, "pointerup", X(1), y0 + 2.5 * pph);
    await wait(0);
    expect(writes).toEqual([{ match: { id: "kyu" }, payload: { day_id: "d2", start_time: "16:30:00", end_time: "17:30:00" } }]);
    expect(screen.getByRole("status").textContent).toContain("Moved to Tue 4 4:30pm");
    // The stop is drawn where it went.
    expect(block("kyu").parentElement).toBe(block("disney").parentElement);
  });

  it("a quick swipe that starts on a stop scrolls the week and moves nothing", async () => {
    show();
    const sc = document.querySelector("[data-glance-scroll]") as HTMLElement;
    fire(block("kyu"), "pointerdown", X(0), Y(14 * 60));
    fire(window, "pointermove", X(0) - 60, Y(14 * 60));
    await wait(450);
    fire(window, "pointerup", X(0) - 60, Y(14 * 60));
    expect(screen.queryByTestId("glance-lifted")).toBeNull();
    expect(sc.scrollLeft).toBe(60);
    expect(writes).toEqual([]);
  });

  it("a tap opens the card, and its bottom handle changes when it ends", async () => {
    show();
    fire(block("ghibli"), "pointerdown", X(2), Y(12 * 60));
    fire(block("ghibli"), "pointerup", X(2), Y(12 * 60));
    act(() => { block("ghibli").click(); });
    expect(screen.getByTestId("side-card").textContent).toBe("ghibli");
    const handle = document.querySelector('[data-glance-handle="bottom"]') as HTMLElement;
    fire(handle, "pointerdown", X(2), Y(14.5 * 60));
    fire(window, "pointermove", X(2), Y(15.5 * 60));
    fire(window, "pointerup", X(2), Y(15.5 * 60));
    await wait(0);
    expect(writes).toEqual([{ match: { id: "ghibli" }, payload: { day_id: "d3", start_time: "12:00:00", end_time: "15:30:00" } }]);
    expect(screen.getByRole("status").textContent).toContain("Ghibli Museum now ends 3:30pm");
  });

  it("Undo puts it back", async () => {
    show();
    fire(block("kyu"), "pointerdown", X(0), Y(14 * 60));
    await wait(450);
    fire(window, "pointermove", X(0), Y(14 * 60) + pph);
    fire(window, "pointerup", X(0), Y(14 * 60) + pph);
    await wait(0);
    act(() => { screen.getByRole("button", { name: "Undo" }).click(); });
    await wait(0);
    expect(writes[1]).toEqual({ match: { id: "kyu" }, payload: { day_id: "d1", start_time: "14:00:00", end_time: "15:00:00" } });
  });

  it("someone who can only view gets no lift and no handles", async () => {
    show(true);
    fire(block("kyu"), "pointerdown", X(0), Y(14 * 60));
    await wait(450);
    expect(screen.queryByTestId("glance-lifted")).toBeNull();
    act(() => { block("ghibli").click(); });
    expect(document.querySelector("[data-glance-handle]")).toBeNull();
  });
});

describe("before a flight (21 Dec 2026)", () => {
  const flight = { ...card("fly", "d2", "Toronto Pearson", "09:00:00", "17:00:00"), details: { origin_airport: "Toronto Pearson (YYZ)", arriving_at: "Pisa (PSA)", home_drive: { from: "43.770,-79.410", mins: 35, traffic: true } },
    place: { id: "pfly", title: "Toronto Pearson", type: "logistics", sub_type: "flight_departure" } } as unknown as Card;
  const home = { airport: "YYZ", key: "43.770,-79.410" } as never;
  it("says when to leave home and when to be at the airport, and the hours reach back to show it", () => {
    render(<WeekGlance tripId="t" tripEnd="2028-04-05" days={days} dayId="d1" dayCards={[]} onOpenCard={() => {}} enabled forceOpen cards={[...cards, flight]} home={home} />);
    const strips = screen.getAllByTestId("glance-strip");
    expect(screen.getAllByTestId("glance-strip-label").map((s) => s.textContent)).toEqual(expect.arrayContaining([expect.stringContaining("Leave home 5:25 AM"), expect.stringContaining("At the airport · 3 h before")]));
    expect(parseFloat(strips.find((s) => s.dataset.kind === "drive")!.style.top)).toBeGreaterThanOrEqual(0);
  });
  it("a guest, with no home, is not told when to leave", () => {
    render(<WeekGlance tripId="t" tripEnd="2028-04-05" days={days} dayId="d1" dayCards={[]} onOpenCard={() => {}} enabled forceOpen cards={[...cards, flight]} />);
    expect(screen.queryByText(/Leave home/)).toBeNull();
  });
  it("the two lines never land on each other, even with stops in the way", () => {
    const busy = [card("x", "d2", "Breakfast", "05:30:00", "06:30:00"), flight];
    render(<WeekGlance tripId="t" tripEnd="2028-04-05" days={days} dayId="d1" dayCards={[]} onOpenCard={() => {}} enabled forceOpen cards={busy} home={home} />);
    const at = screen.getAllByTestId("glance-strip-label").map((s) => parseFloat(s.style.top));
    expect(at).toHaveLength(2);
    expect(Math.abs(at[0] - at[1])).toBeGreaterThanOrEqual(13);
  });
});
