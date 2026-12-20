// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, act } from "@testing-library/react";
import fixture from "@/lib/plan/fixtures/trips.json";
import hanoi from "@/lib/plan/fixtures/hanoi.json";
import muskoka from "@/lib/plan/fixtures/muskoka.json";
import type { Card, Day, Trip } from "@/types/database";

/**
 * Plan my trip, rendered on Japan's saved pins (28 Sep 2026): 48 places that
 * need about 21 days for a 14-day journey, so the regions are listed and the
 * ones that fit are ticked. "Plan the trip" writes one insert of ordinary cards.
 */

const inserted: Record<string, unknown>[][] = [];
const deleted: string[][] = [];
const updated: { values: Record<string, unknown>; ids: string[] }[] = [];
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    from: () => ({
      insert: (rows: Record<string, unknown>[]) => { inserted.push(rows); return Promise.resolve({ error: null }); },
      delete: () => ({ in: (_k: string, ids: string[]) => { deleted.push(ids); return Promise.resolve({ error: null }); } }),
      update: (values: Record<string, unknown>) => ({
        in: (_k: string, ids: string[]) => { updated.push({ values, ids }); return Promise.resolve({ error: null }); },
        eq: (_k: string, id: string) => { updated.push({ values, ids: [id] }); return Promise.resolve({ error: null }); },
      }),
      select: () => ({ eq: () => Promise.resolve({ data: [] }) }),
    }),
  }),
}));
const toasts: { message: string }[] = [];
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("@/components/ui/Toast", () => ({ useToast: () => ({ toast: (t: { message: string }) => toasts.push(t) }) }));

import PlanMyTripSheet from "./PlanMyTripSheet";

const DAYNAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
type Row = { t: string; ty: string; st: string | null; la: number | null; ln: number | null; open?: string | null; types?: string[] };
const cards = (fixture.trips.find((t) => t.title === "Japan")!.pins as Row[]).map((p, i) => ({
  id: `c${i}`, trip_id: "t1", day_id: null, status: "interested", position: 0, details: {}, start_time: null, end_time: null, place_id: `p${i}`,
  place: { id: `p${i}`, title: p.t, type: p.ty, sub_type: p.st, lat: p.la, lng: p.ln, address: null, types: p.types ?? [],
    hours: p.open ? { weekday_text: DAYNAMES.map((d, k) => `${d}: ${p.open![k] === "1" ? "9:00 AM – 6:00 PM" : "Closed"}`) } : null },
})) as unknown as Card[];
const days = Array.from({ length: 14 }, (_, i) => ({ id: `d${i + 1}`, trip_id: "t1", day_number: i + 1, date: new Date(Date.UTC(2028, 3, 2 + i)).toISOString().slice(0, 10) })) as unknown as Day[];
// As in the database: five travelling, no ages saved.
const trip = { id: "t1", title: "Japan", destination: "Japan", party_ages: null, party_size: 5, start_date: "2028-04-02" } as unknown as Trip;

afterEach(() => { cleanup(); inserted.length = 0; deleted.length = 0; updated.length = 0; toasts.length = 0; });

describe("Plan my trip sheet", () => {
  it("lists the regions with the days each needs, and ticks what fits", () => {
    render(<PlanMyTripSheet trip={trip} days={days} cards={cards} onClose={vi.fn()} onDrafted={vi.fn()} />);
    expect(screen.getByRole("dialog", { name: "Plan my trip" })).toBeTruthy();
    const regions = screen.getAllByRole("button", { pressed: true });
    expect(regions.length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByRole("button", { pressed: false }).length).toBeGreaterThanOrEqual(1);
    // More places than days: a count of places, never a fraction of a day (2 Oct 2026).
    const line = screen.getByText(/saved places ·/).textContent!;
    expect(line).toMatch(/^\d+ saved places · \d+ fit, so \d+ stay saved$/);
    expect(line).not.toMatch(/\d\.\d/);
  });

  it("a trip with every day planned says so on open, with no Plan button (1 Oct 2026)", () => {
    // A planned place on every one of the 14 days, the saved ones still waiting.
    // A day is taken once an activity is on it (lib/plan/draftRows draftDays).
    const onEveryDay = days.map((d, i) => ({ ...cards[i], id: `p${i}`, day_id: d.id, status: "in_itinerary", start_time: "10:00:00", end_time: "17:00:00", place: { ...cards[i].place!, type: "activity" } })) as unknown as Card[];
    // Saved food would now go on those days as meals (lib/plan/mealsOnDays), so only sights are left saved here.
    render(<PlanMyTripSheet trip={trip} days={days} cards={[...onEveryDay, ...cards.slice(14).filter((c) => c.place?.type !== "food")]} onClose={vi.fn()} onDrafted={vi.fn()} />);
    expect(screen.getByTestId("plan-full").textContent).toBe("Every day is planned. Enjoy it."); // the how-to line went; "Enjoy it." added (6 Oct 2026, delight audit)
    expect(screen.queryByRole("button", { name: "Plan the trip" })).toBeNull();
  });

  it("a trip with free days but nothing saved says what to do, with no Plan button (1 Oct 2026)", () => {
    // The button now shows on every trip; the Europe test trip had every place on a day but its free days.
    const onTwoDays = days.slice(0, 2).map((d, i) => ({ ...cards[i], id: `p${i}`, day_id: d.id, status: "in_itinerary", start_time: "10:00:00", end_time: "17:00:00", place: { ...cards[i].place!, type: "activity" } })) as unknown as Card[];
    render(<PlanMyTripSheet trip={trip} days={days} cards={onTwoDays} onClose={vi.fn()} onDrafted={vi.fn()} />);
    expect(screen.getByTestId("plan-nothing").textContent).toBe("Nothing saved to plan yet.Save places on the map or with Find, then run Plan my trip.");
    expect(screen.queryByRole("button", { name: "Plan the trip" })).toBeNull();
    expect(screen.queryByTestId("plan-full")).toBeNull();
  });

  it("plans the trip in one insert and hands the cards back", async () => {
    const onDrafted = vi.fn(), onClose = vi.fn();
    const asked: { url: string; body: { tripId: string; cardIds: string[] } }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: { body: string }) => { asked.push({ url, body: JSON.parse(init.body) }); return { ok: true, json: async () => ({ written: 0, created: [] }) }; }));
    render(<PlanMyTripSheet trip={trip} days={days} cards={cards} onClose={onClose} onDrafted={onDrafted} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Plan the trip" })); });
    expect(inserted).toHaveLength(1);
    // Every new card's Intent and Know before you go, and a travel card for
    // each day trip: one request each, with every new card.
    expect(asked.map((a) => a.url).sort()).toEqual(["/api/plan/getting-there", "/api/plan/notes"]);
    for (const a of asked) expect(a.body.cardIds.sort()).toEqual(inserted[0].map((r) => r.id as string).sort());
    vi.unstubAllGlobals();
    const rows = inserted[0];
    expect(rows.length).toBeGreaterThan(10);
    expect(rows.every((r) => (r.details as { plan?: { day: string } }).plan?.day === r.day_id && r.status === "in_itinerary" && typeof r.id === "string")).toBe(true);
    expect(onDrafted).toHaveBeenCalledTimes(1);
    expect((onDrafted.mock.calls[0][0] as Card[])[0].place).toBeTruthy();
    expect(toasts[0].message).toBe("Journey planned");
    expect(onClose).toHaveBeenCalled();
    // A party of five with no ages saved may have children: bars are a late evening, from nine.
    const bars = cards.filter((c) => c.place!.sub_type === "bar").map((c) => c.place_id);
    const barRows = rows.filter((r) => bars.includes(r.place_id as string));
    expect(barRows.length).toBeGreaterThan(0);
    for (const r of barRows) if (r.start_time) expect((r.start_time as string) >= "21:00").toBe(true);
  });

  it("one \"Journey planned · Undo\", on every screen, staying while the journey is open; Undo takes the travel cards too (19 Dec 2026)", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => ({ ok: true, json: async () => (url === "/api/plan/getting-there" ? { created: ["travel-1"] } : { written: 0 }) })));
    const onClose = vi.fn();
    render(<PlanMyTripSheet trip={trip} days={days} cards={cards} onClose={onClose} onDrafted={vi.fn()} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Plan the trip" })); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    vi.unstubAllGlobals();
    expect(toasts).toHaveLength(1);
    const t = toasts[0] as unknown as { message: string; stayOn?: string; undo: () => Promise<void> };
    expect(t.message).toBe("Journey planned");
    expect(t.stayOn).toBe(`/trips/${trip.id}`);
    expect(onClose).toHaveBeenCalled();
    await act(async () => { await t.undo(); });
    expect(deleted.flat()).toContain("travel-1");
  });

  it("unticking a region leaves its places out", async () => {
    render(<PlanMyTripSheet trip={trip} days={days} cards={cards} onClose={vi.fn()} onDrafted={vi.fn()} />);
    const ticked = screen.getAllByRole("button", { pressed: true });
    fireEvent.click(ticked[0]);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Plan the trip" })); });
    const one = inserted[0].length;
    cleanup(); inserted.length = 0;
    render(<PlanMyTripSheet trip={trip} days={days} cards={cards} onClose={vi.fn()} onDrafted={vi.fn()} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Plan the trip" })); });
    expect(inserted[0].length).toBeGreaterThan(one);
  });

  it("removes what Plan my trip added and nobody has moved, and leaves what was moved", async () => {
    const put = { ...cards[0], id: "k1", status: "in_itinerary", day_id: "d3", start_time: "10:00:00", details: { plan: { day: "d3", start: "10:00:00" } } } as Card;
    const moved = { ...cards[1], id: "k2", status: "in_itinerary", day_id: "d5", start_time: "10:00:00", details: { plan: { day: "d4", start: "10:00:00" } } } as Card;
    render(<PlanMyTripSheet trip={trip} days={days} cards={[...cards, put, moved]} onClose={vi.fn()} onDrafted={vi.fn()} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Remove what Plan my trip added (1 place)" })); });
    expect(deleted).toEqual([["k1"]]);
    expect(toasts[0].message).toBe("Removed 1 place Plan my trip added");
  });

  it("when the places need more days than the trip has, it says some stay saved, not 'N of fewer days'", () => {
    // Tokyo alone: one area, many days of places, a two-day journey.
    const tokyo = cards.filter((c) => c.place && Math.abs(c.place.lat! - 35.68) < 0.3 && Math.abs(c.place.lng! - 139.7) < 0.4);
    render(<PlanMyTripSheet trip={trip} days={days.slice(0, 2)} cards={tokyo} onClose={vi.fn()} onDrafted={vi.fn()} />);
    // Places that fit and places that stay saved, counted (2 Oct 2026).
    expect(screen.getByText(/saved places ·/).textContent).toMatch(/^\d+ saved places · \d+ fit, so \d+ stay saved$/);
    expect(screen.getByRole("button", { name: "Plan the trip" })).toBeTruthy();
  });

  it("Hanoi, as in the database: half a day free and nothing fits, so it says so and offers no Plan button (2 Oct 2026)", () => {
    // Brennan: the sheet said "6 saved places · about 3 days of places for 0.5 free"
    // and showed Plan the trip; pressing it said "Nothing to plan". "It shouldn't offer both."
    const t = { ...hanoi.trip, title: "Hanoi", destination: "Hanoi" } as unknown as Trip;
    render(<PlanMyTripSheet trip={t} days={hanoi.days as unknown as Day[]} cards={hanoi.cards as unknown as Card[]} onClose={vi.fn()} onDrafted={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Plan the trip" })).toBeNull();
    const msg = screen.getByTestId("plan-full").textContent!;
    expect(msg).toBe("No room for what\u2019s left.Only half a day is free, and each place left needs more than that. ");
    expect(msg).not.toMatch(/0\.5/);
    // Still the way back: the four places the earlier run put on days.
    expect(screen.getByRole("button", { name: "Remove what Plan my trip added (4 places)" })).toBeTruthy();
  });

  it("Muskoka, every day with a sight: offers the saved food as meals and says why one stays saved (3 Oct 2026)", () => {
    // It said "No room for what's left" for two cafés and a restaurant.
    const t = { ...muskoka.trip, title: "Muskoka" } as unknown as Trip;
    render(<PlanMyTripSheet trip={t} days={muskoka.days as unknown as Day[]} cards={muskoka.cards as unknown as Card[]} onClose={vi.fn()} onDrafted={vi.fn()} />);
    expect(screen.queryByTestId("plan-full")).toBeNull();
    expect(screen.getByRole("button", { name: "Plan the trip" })).toBeTruthy();
    const lines = Array.from(screen.getByTestId("plan-meals").querySelectorAll("li")).map((li) => li.textContent);
    expect(lines).toEqual([
      "Dinner at The Old Station Restaurant, Sat 10 Oct, near Santa's Village: Muskoka's Theme Park.",
      "Coffee at Threshold Café & Collective, Sun 11 Oct, before Treetop Trekking Huntsville.",
      "Henrietta’s Pine Bakery - Huntsville stays saved. It's closed on Sun 11 Oct, the only day near it.",
    ]);
  });

  it("Hanoi with day 3 taken off: the button shows, and pressing it plans what the line said (2 Oct 2026)", async () => {
    const t = { ...hanoi.trip, title: "Hanoi" } as unknown as Trip;
    const freed = (hanoi.cards as unknown as Card[]).filter((c) => !(c.status === "in_itinerary" && c.day_id === hanoi.days[2].id));
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({}) })));
    render(<PlanMyTripSheet trip={t} days={hanoi.days as unknown as Day[]} cards={freed} onClose={vi.fn()} onDrafted={vi.fn()} />);
    const line = screen.getByText(/saved places ·/).textContent!;
    const m = /· (\d+) fit, so/.exec(line);
    const said = Number(m ? m[1] : /^(\d+) saved/.exec(line)![1]);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Plan the trip" })); });
    vi.unstubAllGlobals();
    expect(inserted).toHaveLength(1);
    expect(inserted[0].length).toBe(said);
    expect(toasts.some((x) => /Nothing to plan/.test(x.message))).toBe(false);
  });

  describe("food that stays saved, as one line (6 Oct 2026, designer audit)", () => {
    // Muskoka as stored, plus four more restaurants beside The Old Station: Sat
    // 10 Oct can take one dinner, so the rest stay saved with the same reason,
    // and Henrietta's stays saved because it is shut on the one day near it.
    const t = { ...muskoka.trip, title: "Muskoka" } as unknown as Trip;
    const base = muskoka.cards as unknown as Card[];
    const station = base.find((c) => c.place?.title === "The Old Station Restaurant")!;
    const copies = [1, 2, 3, 4].map((i) => ({ ...station, id: `x${i}`, place_id: `px${i}`, place: { ...station.place!, id: `px${i}`, title: `Station copy ${i}` } })) as unknown as Card[];
    const mDays = muskoka.days as unknown as Day[];

    it("only food that cannot fit: one line with the reason, names behind See which; Remove stays, quiet", () => {
      const allFull = [...base.filter((c) => !/Henrietta/.test(c.place?.title ?? "")), ...copies];
      render(<PlanMyTripSheet trip={t} days={mDays} cards={allFull} onClose={vi.fn()} onDrafted={vi.fn()} />);
      const line = screen.getByTestId("plan-meals-left");
      expect(line.textContent).toBe("4 food places stay saved: those days already have their meals. See which");
      expect(screen.queryByText(/stays saved\. Sat 10 Oct already has/)).toBeNull();
      expect(screen.queryByTestId("plan-meals-left-names")).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "See which" }));
      const names = Array.from(screen.getByTestId("plan-meals-left-names").querySelectorAll("li")).map((li) => li.textContent);
      expect(names).toHaveLength(4);
      expect(names.every((n) => !/already has/.test(n!))).toBe(true);
      // The way back is still there — a quiet grey link now, not sienna.
      const remove = screen.getByRole("button", { name: /^Remove what Plan my trip added \(\d+ places?\)$/ });
      expect(remove.style.color).toBe("rgba(26, 26, 46, 0.55)");
      expect(remove.className).not.toMatch(/B0541F/);
    });

    it("mixed reasons: the line claims no reason, and each name keeps its own", () => {
      render(<PlanMyTripSheet trip={t} days={mDays} cards={[...base, ...copies]} onClose={vi.fn()} onDrafted={vi.fn()} />);
      expect(screen.getByTestId("plan-meals-left").textContent).toBe("5 food places stay saved. See which");
      fireEvent.click(screen.getByRole("button", { name: "See which" }));
      const names = Array.from(screen.getByTestId("plan-meals-left-names").querySelectorAll("li")).map((li) => li.textContent);
      expect(names).toContain("Henrietta’s Pine Bakery - Huntsville — It's closed on Sun 11 Oct, the only day near it.");
    });

    it("See which does not hide Remove, and Remove still takes the plan off with Undo", async () => {
      render(<PlanMyTripSheet trip={t} days={mDays} cards={[...base, ...copies]} onClose={vi.fn()} onDrafted={vi.fn()} />);
      fireEvent.click(screen.getByRole("button", { name: "See which" }));
      const remove = screen.getByRole("button", { name: /^Remove what Plan my trip added/ });
      await act(async () => { fireEvent.click(remove); });
      expect(toasts.some((x) => /^Removed \d+ places? Plan my trip added$/.test(x.message))).toBe(true);
    });
  });
});

/**
 * Create my trip (19 Dec 2026): from an empty day, the sheet makes the first
 * draft on open. Nothing saved, so it saves Google's best-rated things to do
 * and places to eat near the destination, then plans them; Undo takes both off.
 */
describe("Create my trip", () => {
  const goog = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => ({
    placeId: `${prefix}${i}`, name: `${prefix} place ${i}`, address: "Kyoto", lat: 35.0 + i * 0.002, lng: 135.76 + i * 0.002,
    rating: 4.6, reviews: 800 - i, why: null, source: "google", from: null, kids: null, photoRef: null, types: [],
  }));
  const kyoto = { ...trip, destination: "Kyoto, Japan", destination_lat: 35.01, destination_lng: 135.77 } as unknown as Trip;
  const week = days.slice(0, 4);

  function stubGoogle(asked: { url: string; body: Record<string, unknown> }[]) {
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: { body: string }) => {
      const body = JSON.parse(init.body);
      asked.push({ url, body });
      if (url === "/api/find") return { ok: true, json: async () => ({ results: goog(body.subType === "restaurant" ? "food" : "todo", 20) }) };
      if (url === "/api/places/bulk-import") return { ok: true, json: async () => ({ imported: (body.google_place_ids as string[]).map((g) => ({ place_id: `pl-${g}`, google_place_id: g, title: g, created: true })) }) };
      return { ok: true, json: async () => ({ written: 0, created: [] }) };
    }));
  }

  it("nothing saved: saves Google's picks, plans them onto the days, hands both up, and Undo takes both off", async () => {
    const asked: { url: string; body: Record<string, unknown> }[] = [];
    stubGoogle(asked);
    const onDrafted = vi.fn(), onClose = vi.fn();
    render(<PlanMyTripSheet trip={kyoto} days={week} cards={[]} onClose={onClose} onDrafted={onDrafted} create />);
    expect(screen.getByRole("dialog", { name: "Plan it for me" }).textContent).toContain("Making a first draft of your days");
    await act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); });
    vi.unstubAllGlobals();
    // Google only: two searches, never Claude's picks.
    const finds = asked.filter((a) => a.url === "/api/find");
    expect(finds.map((f) => f.body.subType).sort()).toEqual(["restaurant", "self_directed"]);
    expect(finds.every((f) => f.body.mode === "google")).toBe(true);
    // Saved first (dayless, marked as Create my trip's), then the draft.
    const saved = inserted.flat().filter((r) => r.day_id === null);
    expect(saved.length).toBeGreaterThan(0);
    expect(saved.every((r) => (r.details as { created_by?: string }).created_by === "create_my_trip" && r.status === "interested")).toBe(true);
    const draft = inserted.flat().filter((r) => r.day_id);
    // The whole days: the travel days at either end stay as they are (lib/plan/draftRows draftDays).
    expect(Array.from(new Set(draft.map((r) => r.day_id))).sort()).toEqual(["d2", "d3"]);
    expect(onDrafted).toHaveBeenCalledTimes(1);
    const handed = onDrafted.mock.calls[0][0] as Card[];
    expect(handed.filter((c) => !c.day_id).length).toBe(saved.length);
    expect(handed.filter((c) => c.day_id).length).toBe(draft.length);
    // Undo: the draft and the places it saved.
    const undo = (toasts[0] as unknown as { undo: () => Promise<void> }).undo;
    await act(async () => { await undo(); });
    const gone = new Set(deleted.flat());
    for (const r of [...saved, ...draft]) expect(gone.has(r.id as string)).toBe(true);
    expect(onClose).toHaveBeenCalled();
  });

  it("Replan, Start from scratch: clears the plan, plans it fresh with the person's own place, and Undo puts it all back (20 Dec 2026)", async () => {
    const asked: { url: string; body: Record<string, unknown> }[] = [];
    stubGoogle(asked);
    const place = (i: number) => ({ ...cards[i].place!, type: "activity", lat: 35.01 + i * 0.001, lng: 135.77, hours: null });
    const appCard = { ...cards[0], id: "app1", day_id: "d2", status: "in_itinerary", start_time: "10:00:00", end_time: "12:00:00", details: { plan: { day: "d2", start: "10:00:00" } }, place: place(0) };
    const mine = { ...cards[1], id: "mine1", day_id: "d3", status: "in_itinerary", start_time: "11:00:00", end_time: "13:00:00", details: {}, place: place(1) };
    const onClose = vi.fn();
    render(<PlanMyTripSheet trip={kyoto} days={week} cards={[appCard, mine] as unknown as Card[]} onClose={onClose} onDrafted={vi.fn()} create replan="scratch" />);
    await act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); });
    vi.unstubAllGlobals();
    // Cleared first: Plan it for me's card off, the person's own back to a saved pin.
    expect(deleted[0]).toEqual(["app1"]);
    expect(updated[0]).toEqual({ values: { day_id: null, start_time: null, end_time: null, status: "interested" }, ids: ["mine1"] });
    // Then planned fresh: the person's own place is on a day again.
    const draft = inserted.flat().filter((r) => r.day_id);
    expect(draft.some((r) => r.place_id === mine.place_id)).toBe(true);
    // Undo: the new plan off, the old card back, the person's place back on its day and time.
    const undo = (toasts.find((t) => t.message === "Journey planned") as unknown as { undo: () => Promise<void> }).undo;
    await act(async () => { await undo(); });
    for (const r of draft) expect(deleted.flat()).toContain(r.id as string);
    expect(inserted.flat().some((r) => r.id === "app1" && r.day_id === "d2")).toBe(true);
    expect(updated.at(-1)).toEqual({ values: { day_id: "d3", start_time: "11:00:00", end_time: "13:00:00", position: 0, status: "in_itinerary" }, ids: ["mine1"] });
  });

  it("Replan, Keep my places: only Plan it for me's untouched cards come off", async () => {
    stubGoogle([]);
    const place = (i: number) => ({ ...cards[i].place!, type: "activity", lat: 35.01 + i * 0.001, lng: 135.77, hours: null });
    const appCard = { ...cards[0], id: "app1", day_id: "d2", status: "in_itinerary", start_time: "10:00:00", end_time: "12:00:00", details: { plan: { day: "d2", start: "10:00:00" } }, place: place(0) };
    const mine = { ...cards[1], id: "mine1", day_id: "d3", status: "in_itinerary", start_time: "11:00:00", end_time: "13:00:00", details: {}, place: place(1) };
    render(<PlanMyTripSheet trip={kyoto} days={week} cards={[appCard, mine] as unknown as Card[]} onClose={vi.fn()} onDrafted={vi.fn()} create replan="keep" />);
    await act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); });
    vi.unstubAllGlobals();
    expect(deleted[0]).toEqual(["app1"]);
    expect(updated.filter((u) => u.ids.includes("mine1"))).toEqual([]);
  });

  it("every day already planned: fetches nothing, says so, and closes", async () => {
    const asked: { url: string; body: Record<string, unknown> }[] = [];
    stubGoogle(asked);
    const onEveryDay = week.map((d, i) => ({ ...cards[i], id: `p${i}`, day_id: d.id, status: "in_itinerary", start_time: "10:00:00", end_time: "17:00:00", place: { ...cards[i].place!, type: "activity" } })) as unknown as Card[];
    const onClose = vi.fn();
    render(<PlanMyTripSheet trip={kyoto} days={week} cards={onEveryDay} onClose={onClose} onDrafted={vi.fn()} create />);
    await act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
    vi.unstubAllGlobals();
    expect(asked.filter((a) => a.url === "/api/find")).toHaveLength(0);
    expect(inserted).toHaveLength(0);
    expect(toasts[0].message).toBe("Every day is planned. Enjoy it.");
    expect(onClose).toHaveBeenCalled();
  });
});
