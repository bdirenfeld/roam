import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fakeDb } from "@/testing/fakeDb";
import { callTool, toolList, toTime, datesBetween, excursionRows } from "./tools";

const cover = vi.hoisted(() => ({ calls: [] as string[] }));
vi.mock("@/lib/unsplash", () => ({ fetchDestinationPhoto: async () => "https://images.example/tour.jpg", fetchAndStoreCover: async (_db: unknown, _id: string, dest: string) => { cover.calls.push(dest); return "https://images.example/rome.jpg"; } }));
vi.mock("@/lib/cruise/shipPhoto", () => ({ fetchShipPhoto: async (ship: string) => ({ url: "https://upload.wikimedia.org/ship.jpg", credit: "Mark König · CC BY-SA 4.0", page: "https://commons.wikimedia.org/wiki/" + ship }), fetchCommonsPhoto: async () => ({ url: "https://upload.wikimedia.org/tour.jpg", credit: "x", page: "y" }) }));
const anthropic = vi.hoisted(() => ({ reply: "{}" }));
vi.mock("@anthropic-ai/sdk", () => ({ default: class { messages = { create: async () => ({ content: [{ type: "text", text: anthropic.reply }], usage: { input_tokens: 10, output_tokens: 10 } }) }; } }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => { throw new Error("no admin in tests"); } }));

// His Tuscany trip, and someone else's trip the connector must never touch (28 Nov 2026).
const seed = () => fakeDb({
  // Brennan bought the old unlock (24 Nov 2026), so the connector lets him start any number of trips.
  users: [{ id: "brennan", has_paid: true }],
  trips: [
    { id: "tus", user_id: "brennan", title: "Tuscany", destination: "Tuscany, Italy", destination_lat: 43.8, destination_lng: 10.5, start_date: "2027-08-27", end_date: "2027-08-29", party_size: 5 },
    { id: "theirs", user_id: "stranger", title: "Their trip", destination: "Paris", destination_lat: 48.8, destination_lng: 2.3, start_date: "2027-01-01", end_date: "2027-01-02", party_size: 2 },
  ],
  days: [
    { id: "d27", trip_id: "tus", date: "2027-08-27", day_number: 1, theme: null },
    { id: "d28", trip_id: "tus", date: "2027-08-28", day_number: 2, theme: null },
    { id: "d29", trip_id: "tus", date: "2027-08-29", day_number: 3, theme: null },
  ],
  places: [{ id: "p-vivoli", user_id: "brennan", google_place_id: "g-vivoli", title: "Vivoli", type: "food", sub_type: "dessert", lat: 43.77, lng: 11.26, address: "Via Isola delle Stinche, Firenze" }],
  cards: [
    { id: "c-vivoli", trip_id: "tus", day_id: "d28", place_id: "p-vivoli", status: "in_itinerary", start_time: "14:10:00", end_time: "14:40:00", position: 0, details: {}, confirmed: false },
    { id: "c-theirs", trip_id: "theirs", day_id: null, place_id: null, status: "interested", start_time: null, end_time: null, position: 0, details: { title: "Secret" }, confirmed: false },
  ],
});

let db: ReturnType<typeof seed>;
const ctx = () => ({ db: db as never, userId: "brennan", key: "test-key" });
const call = async (name: string, args: Record<string, unknown>) => {
  const r = await callTool(ctx(), name, args);
  return { ...r, json: r.isError ? null : JSON.parse(r.text) };
};

beforeEach(() => {
  db = seed();
  // Google, as the connector calls it: text search and place details.
  vi.stubGlobal("fetch", vi.fn(async (u: string | URL) => {
    const url = String(u);
    const q = new URL(url).searchParams.get("query") ?? "";
    if (url.includes("/textsearch/")) {
      const id = q.toLowerCase().includes("villa") ? "g-villa" : q.toLowerCase().includes("uffizi") ? "g-uffizi" : "g-dest";
      return new Response(JSON.stringify({ status: "OK", results: [{ place_id: id, name: q, formatted_address: `${q}, Italy`, geometry: { location: { lat: 43.8, lng: 10.5 } } }] }));
    }
    if (url.includes("/details/")) {
      const id = new URL(url).searchParams.get("place_id");
      return new Response(JSON.stringify({ status: "OK", result: { name: id === "g-villa" ? "Villa Zambaldi" : "Uffizi Gallery", formatted_address: "Firenze", types: ["museum"], geometry: { location: { lat: 43.7, lng: 11.2 } } } }));
    }
    return new Response("{}", { status: 404 });
  }));
});
afterEach(() => vi.unstubAllGlobals());

describe("cruises, tours and tidy notes (5 Dec 2026: his dad's cruise came back as 74 notes)", () => {
  it("add_cruise boards, calls at a port, and disembarks as the app's cruise cards", async () => {
    const r = await call("add_cruise", { trip_id: "tus", ship: "Silver Spirit", board: { port: "Livorno, Italy", date: "2027-08-27", time: "18:30", sails: "23:00" }, disembark: { date: "2027-08-29", time: "07:00" }, ports: [{ port: "Portofino, Italy", date: "2027-08-28", arrive: "08:00", depart: "18:00" }], confirmation: "703929-26", booked: true, cost: 9000, currency: "USD" });
    expect(r.json.failed).toEqual([]);
    expect(r.json.added.map((x: { kind: string; date: string }) => [x.kind, x.date])).toEqual([["board", "2027-08-27"], ["port", "2027-08-28"], ["disembark", "2027-08-29"]]);
    const cards = db.tables.cards.filter((c) => c.trip_id === "tus" && c.id !== "c-vivoli");
    const placeOf = (c: Record<string, unknown>) => db.tables.places.find((p) => p.id === c.place_id)!;
    const board = cards.find((c) => c.day_id === "d27")!, port = cards.find((c) => c.day_id === "d28" && placeOf(c).sub_type === "port")!, off = cards.find((c) => c.day_id === "d29")!;
    expect(board).toMatchObject({ start_time: "18:30:00", confirmed: true, details: expect.objectContaining({ title: "Board Silver Spirit", confirmation: "703929-26", sails_at: "23:00", ship_photo: expect.objectContaining({ url: "https://upload.wikimedia.org/ship.jpg" }) }) });
    expect(placeOf(board).sub_type).not.toBe("port"); // a Port card on boarding day would read the evening as ashore
    expect(port).toMatchObject({ start_time: "08:00:00", end_time: "18:00:00" });
    expect(off.details).toMatchObject({ title: "Disembark Silver Spirit" });
  });
  it("add_cruise reuses a port's card that is already on the day, never a second one", async () => {
    const pre = await call("add_places", { trip_id: "tus", places: [{ query: "Portofino, Italy", date: "2027-08-28", notes: "Walk to the castle" }] });
    const had = pre.json.added[0].card_id;
    const r = await call("add_cruise", { trip_id: "tus", ship: "Silver Spirit", board: { port: "Livorno, Italy", date: "2027-08-27" }, disembark: { date: "2027-08-29" }, ports: [{ port: "Portofino, Italy", date: "2027-08-28", arrive: "08:00", depart: "18:00" }] });
    const placeId = db.tables.cards.find((c) => c.id === had)!.place_id;
    const onDay = db.tables.cards.filter((c) => c.day_id === "d28" && c.place_id === placeId && c.archived !== true);
    expect(onDay).toHaveLength(1);
    expect(onDay[0]).toMatchObject({ id: had, start_time: "08:00:00", end_time: "18:00:00" });
    expect(r.json.added.find((x: { kind: string }) => x.kind === "port").card_id).toBe(had);
  });
  it("add_cruise never revives an archived card (the app hides by archived, not archived_at)", async () => {
    const pre = await call("add_places", { trip_id: "tus", places: [{ query: "Portofino, Italy", date: "2027-08-28" }] });
    const had = db.tables.cards.find((c) => c.id === pre.json.added[0].card_id)!;
    had.archived = true;
    const r = await call("add_cruise", { trip_id: "tus", ship: "Silver Spirit", board: { port: "Livorno, Italy", date: "2027-08-27" }, disembark: { date: "2027-08-29" }, ports: [{ port: "Portofino, Italy", date: "2027-08-28", arrive: "08:00", depart: "18:00" }] });
    expect(r.json.added.find((x: { kind: string }) => x.kind === "port").card_id).not.toBe(had.id);
  });
  it("add_cruise titles an empty sea day", async () => {
    const r = await call("add_cruise", { trip_id: "tus", ship: "Silver Spirit", board: { port: "Livorno, Italy", date: "2027-08-27" }, disembark: { date: "2027-08-29" }, sea_days: ["2027-08-28"] });
    expect(r.json.added).toContainEqual({ date: "2027-08-28", day_title: "Day at sea" });
    expect(db.tables.days.find((d) => d.id === "d28")!.theme).toBe("Day at sea");
  });
  it("add_tour makes a tour card with no Google listing, its link and price", async () => {
    const r = await call("add_tour", { trip_id: "tus", title: "PROPOSAL — Speedboat Tour to the Pitons", date: "2027-08-28", start_time: "09:00", end_time: "12:30", near: "Castries cruise port", book_url: "https://www.viator.com/tours/x?pid=P00335507", cost: 120, cost_per: "person", currency: "USD" });
    expect(r.json).toMatchObject({ title: "Speedboat Tour to the Pitons", time: "09:00–12:30" });
    const card = db.tables.cards.find((c) => c.id === r.json.card_id)!;
    const p = db.tables.places.find((x) => x.id === card.place_id)!;
    expect(p).toMatchObject({ type: "activity", sub_type: "guided", google_place_id: null, cover_image_url: "https://images.example/tour.jpg", website: "https://www.viator.com/tours/x?pid=P00335507" });
    expect(card.details).toMatchObject({ booking_url: "https://www.viator.com/tours/x?pid=P00335507" });
  });
  it("add_tour puts the description first and asks for one when it is bare (5 Dec 2026)", async () => {
    const about = "A fast boat down the west coast to the Pitons, with a swim and snorkel stop at Anse Cochon. About 3.5 hours; meets at the pier.";
    const r = await call("add_tour", { trip_id: "tus", title: "Pitons speedboat", date: "2027-08-28", start_time: "09:00", description: about, notes: "Bring reef-safe sunscreen." });
    expect(db.tables.cards.find((c) => c.id === r.json.card_id)!.details).toMatchObject({ notes: about + "\n\nBring reef-safe sunscreen." });
    expect(r.json.warnings ?? []).not.toContainEqual(expect.stringMatching(/no real description/));
    const bare = await call("add_tour", { trip_id: "tus", title: "Island tour", date: "2027-08-28", start_time: "14:00", description: "Island tour." });
    expect(bare.json.warnings).toContainEqual(expect.stringMatching(/no real description/));
  });
  it("update_card gives a tour its photo, never a Google place (5 Dec 2026)", async () => {
    const r = await call("add_tour", { trip_id: "tus", title: "Pitons speedboat", date: "2027-08-28", start_time: "09:00" });
    const card = db.tables.cards.find((c) => c.id === r.json.card_id)!;
    const u = await call("update_card", { card_id: card.id, photo: "https://operator.example/pitons.jpg" });
    expect(u.isError).toBeFalsy();
    expect(db.tables.places.find((p) => p.id === card.place_id)!.cover_image_url).toBe("https://operator.example/pitons.jpg");
    const g = await call("add_places", { trip_id: "tus", places: [{ query: "Portofino, Italy", date: "2027-08-28" }] });
    const bad = await call("update_card", { card_id: g.json.added[0].card_id, photo: "https://x.example/a.jpg" });
    expect(bad.text).toMatch(/come from Google/);
  });
  it("add_note refuses unless the user asked for the note (5 Dec 2026)", async () => {
    const n = await call("add_note", { trip_id: "tus", user_asked: false, title: "Explore the waterfront", date: "2027-08-28" });
    expect(n.isError).toBe(true);
    expect(n.text).toMatch(/only added when the user asks/);
    expect(db.tables.cards.some((c) => (c.details as { title?: string } | null)?.title === "Explore the waterfront")).toBe(false);
  });
  it("add_note keeps the time out of the title and booked out of the note", async () => {
    const r = await call("add_note", { trip_id: "tus", user_asked: true, title: "19:00 Dinner onboard — PLANNED", text: "First dinner. PLANNED — not booked.", date: "2027-08-28", time: "19:00" });
    expect(db.tables.cards.find((c) => c.id === r.json.card_id)!.details).toEqual({ title: "Dinner onboard", notes: "First dinner." });
  });
});

describe("the Roam connector's tools (28 Nov 2026)", () => {
  it("offers the trip-planning tools", () => {
    const names = toolList().map((t) => t.name);
    for (const n of ["list_trips", "get_trip", "create_trip", "update_trip", "add_places", "add_stay", "add_flight", "add_car_rental", "add_travel", "add_note", "update_card", "remove_card", "travel_options", "find_places", "set_day_title"]) expect(names).toContain(n);
  });

  it("sees only your own trips; another person's trip and card are refused and left alone", async () => {
    expect((await call("list_trips", {})).json.trips.map((t: { id: string }) => t.id)).toEqual(["tus"]);
    const read = await call("get_trip", { trip_id: "theirs" });
    expect(read.isError).toBe(true);
    expect(read.text).toContain("No trip of yours");
    const rm = await call("remove_card", { card_id: "c-theirs" });
    expect(rm.isError).toBe(true);
    expect(db.tables.cards.find((c) => c.id === "c-theirs")!.archived).toBeUndefined();
    expect((await call("update_card", { card_id: "c-theirs", notes: "hi" })).isError).toBe(true);
    expect((await call("add_note", { trip_id: "theirs", title: "x" })).isError).toBe(true);
  });

  it("get_trip reads every day back in order with its cards", async () => {
    const t = (await call("get_trip", { trip_id: "tus" })).json;
    expect(t.days.map((d: { date: string }) => d.date)).toEqual(["2027-08-27", "2027-08-28", "2027-08-29"]);
    expect(t.days[1].cards[0]).toMatchObject({ card_id: "c-vivoli", time: "14:10–14:40", title: "Vivoli" });
  });

  it("create_trip makes the trip and a day for every date", async () => {
    const r = await call("create_trip", { title: "Rome", destination: "Rome, Italy", start_date: "2027-04-01", end_date: "2027-04-05", party_size: 5 });
    expect(r.json.days).toBe(5);
    // A cover photo is asked for, as the new-journey form does (Muse's first trip had none).
    expect([r.json.cover, cover.calls.at(-1)]).toEqual([true, "Rome, Italy"]);
    const trip = db.tables.trips.find((t) => t.id === r.json.trip_id)!;
    expect(trip).toMatchObject({ user_id: "brennan", title: "Rome", start_date: "2027-04-01", destination_lat: 43.8 });
    expect(db.tables.days.filter((d) => d.trip_id === r.json.trip_id).map((d) => d.day_number)).toEqual([1, 2, 3, 4, 5]);
  });

  it("add_places looks the place up and puts it on the day at its time, the app's way", async () => {
    const r = await call("add_places", { trip_id: "tus", places: [{ query: "Uffizi Gallery Florence", date: "2027-08-28", start_time: "9:30", end_time: "11:30" }, { query: "Uffizi", date: "2030-01-01" }] });
    expect(r.json.added).toHaveLength(1);
    expect(r.json.failed[0].reason).toContain("no day on 2030-01-01");
    const card = db.tables.cards.find((c) => c.id === r.json.added[0].card_id)!;
    expect(card).toMatchObject({ trip_id: "tus", day_id: "d28", status: "in_itinerary", start_time: "09:30:00", end_time: "11:30:00" });
    expect(db.tables.places.find((p) => p.id === card.place_id)).toMatchObject({ user_id: "brennan", google_place_id: "g-uffizi", title: "Uffizi Gallery" });
  });

  it("a place you already have is reused, not fetched again", async () => {
    const r = await call("add_places", { trip_id: "tus", places: [{ google_place_id: "g-vivoli", date: "2027-08-29", again: true }] });
    expect(db.tables.cards.find((c) => c.id === r.json.added[0].card_id)!.place_id).toBe("p-vivoli");
    expect(vi.mocked(fetch).mock.calls.some(([u]) => String(u).includes("/details/"))).toBe(false);
  });

  it("add_stay: one card on check-in day covering the nights, as a hotel", async () => {
    const r = await call("add_stay", { trip_id: "tus", query: "Villa Zambaldi Lucca", check_in_date: "2027-08-27", check_out_date: "2027-08-29", booked: true });
    expect(r.json.nights).toBe(2);
    const card = db.tables.cards.find((c) => c.id === r.json.card_id)!;
    expect(card).toMatchObject({ day_id: "d27", start_time: "15:00:00", confirmed: true, details: { check_out: "2027-08-29" } });
    expect(db.tables.places.find((p) => p.id === card.place_id)).toMatchObject({ type: "logistics", sub_type: "hotel" });
  });

  it("a stay's booking terms: add_stay and update_card set them, get_trip reads them back, a non-stay refuses (12 Dec 2026)", async () => {
    const r = await call("add_stay", { trip_id: "tus", query: "Villa Zambaldi Lucca", check_in_date: "2027-08-27", check_out_date: "2027-08-29", cancel_by: "2027-08-20", payment: "prepaid" });
    let card = db.tables.cards.find((c) => c.id === r.json.card_id)!;
    expect(card.details).toMatchObject({ cancel_by: "2027-08-20", payment: "prepaid" });
    expect((await call("update_card", { card_id: r.json.card_id, payment: "nonsense" })).text).toMatch(/Allowed: prepaid, pay_at_property/);
    expect((await call("update_card", { card_id: r.json.card_id, includes: "Breakfast for 2 · $100 credit" })).isError).toBe(false);
    card = db.tables.cards.find((c) => c.id === r.json.card_id)!;
    expect(card.details).toMatchObject({ cancel_by: "2027-08-20", payment: "prepaid", includes: "Breakfast for 2 · $100 credit" });
    const t = (await call("get_trip", { trip_id: "tus" })).json;
    const out = t.days.flatMap((d: { cards: { card_id: string }[] }) => d.cards).find((c: { card_id: string }) => c.card_id === r.json.card_id);
    expect(out).toMatchObject({ cancel_by: "2027-08-20", payment: "prepaid", includes: "Breakfast for 2 · $100 credit" });
    expect((await call("update_card", { card_id: "c-vivoli", includes: "Breakfast" })).text).toMatch(/for a stay/);
  });

  it("update_card shortens a stay by a night with check_out_date, no remove and re-add (9 Dec 2026, Kyoto)", async () => {
    const r = await call("add_stay", { trip_id: "tus", query: "Villa Zambaldi Lucca", check_in_date: "2027-08-27", check_out_date: "2027-08-29" });
    const u = await call("update_card", { card_id: r.json.card_id, check_out_date: "2027-08-28" });
    expect(u.isError).toBe(false);
    expect(u.json.stay).toEqual({ check_in: "2027-08-27", check_out: "2027-08-28", nights: 1 });
    const card = db.tables.cards.find((c) => c.id === r.json.card_id)!;
    expect(card).toMatchObject({ day_id: "d27", details: { check_out: "2027-08-28" } });
    expect(db.tables.cards.filter((c) => c.trip_id === "tus" && !c.archived)).toHaveLength(2);
    // Not before check-in, and not on a card that isn't a stay.
    expect((await call("update_card", { card_id: r.json.card_id, check_out_date: "2027-08-27" })).text).toMatch(/after check-in \(2027-08-27\)/);
    expect((await call("update_card", { card_id: "c-vivoli", check_out_date: "2027-08-29" })).text).toMatch(/is for a stay/);
  });

  it("an activity's cost with no currency is the destination's; get_trip shows cost: null until it has one (9 Dec 2026)", async () => {
    const r = await call("add_places", { trip_id: "tus", places: [{ query: "Uffizi", date: "2027-08-28" }] });
    const id = r.json.added[0].card_id;
    let card = (await call("get_trip", { trip_id: "tus" })).json.days[1].cards.find((c: { card_id: string }) => c.card_id === id);
    expect(card).toHaveProperty("cost", null);
    await call("update_card", { card_id: id, cost: 29, cost_per: "person" });
    expect(db.tables.cards.find((c) => c.id === id)!.details).toMatchObject({ budget: { amount: 29, per: "person", currency: "EUR" } });
    card = (await call("get_trip", { trip_id: "tus" })).json.days[1].cards.find((c: { card_id: string }) => c.card_id === id);
    expect(card).toMatchObject({ cost: 29, cost_per: "person", currency: "EUR" });
    // A currency given wins; a non-activity (Vivoli, a gelato shop) never shows cost: null.
    await call("update_card", { card_id: id, cost: 40, currency: "CAD" });
    expect((db.tables.cards.find((c) => c.id === id)!.details as { budget: { currency: string } }).budget.currency).toBe("CAD");
    expect((await call("get_trip", { trip_id: "tus" })).json.days[1].cards.find((c: { card_id: string }) => c.card_id === "c-vivoli")).not.toHaveProperty("cost");
    // A booking's cost is left in the currency it was given in (none: home).
    const stay = await call("add_stay", { trip_id: "tus", query: "Villa Zambaldi Lucca", check_in_date: "2027-08-27", check_out_date: "2027-08-29" });
    await call("update_card", { card_id: stay.json.card_id, cost: 900 });
    expect((db.tables.cards.find((c) => c.id === stay.json.card_id)!.details as { budget: Record<string, unknown> }).budget).not.toHaveProperty("currency");
  });

  it("get_budget's excursions list each activity with its cost, null for none (9 Dec 2026)", () => {
    const rows = excursionRows([
      { cardId: "a", title: "Tokyo DisneySea", amount: 10900, currency: "JPY", per: "person", people: 5, totalCad: 499.6 },
      { cardId: "b", title: "Ghibli Museum", amount: null, currency: "", per: "person", people: 5, totalCad: 0 },
    ], "CAD");
    expect(rows).toEqual([
      { card_id: "a", title: "Tokyo DisneySea", cost: 10900, cost_per: "person", currency: "JPY", people: 5, total_cad: 500 },
      { card_id: "b", title: "Ghibli Museum", cost: null },
    ]);
  });

  it("update_card moves a card to another day and time; remove_card archives it", async () => {
    await call("update_card", { card_id: "c-vivoli", date: "2027-08-29", start_time: "16:00", booked: true });
    expect(db.tables.cards.find((c) => c.id === "c-vivoli")).toMatchObject({ day_id: "d29", start_time: "16:00:00", confirmed: true });
    await call("remove_card", { card_id: "c-vivoli" });
    expect(db.tables.cards.find((c) => c.id === "c-vivoli")!.archived).toBe(true);
  });

  it("update_trip won't drop a day that still has cards; it adds days for new dates", async () => {
    const shrink = await call("update_trip", { trip_id: "tus", end_date: "2027-08-27" });
    expect(shrink.isError).toBe(true);
    expect(shrink.text).toContain("still have 1 card");
    await call("update_trip", { trip_id: "tus", end_date: "2027-08-30" });
    expect(db.tables.days.filter((d) => d.trip_id === "tus").map((d) => d.date).sort()).toEqual(["2027-08-27", "2027-08-28", "2027-08-29", "2027-08-30"]);
  });

  it("add_note: on a day at a time, or to the to-dos with no date", async () => {
    const a = await call("add_note", { trip_id: "tus", user_asked: true, title: "Passports", date: "2027-08-27", time: "7am".replace("7am", "07:00") });
    expect(db.tables.cards.find((c) => c.id === a.json.card_id)).toMatchObject({ day_id: "d27", place_id: null, start_time: "07:00:00", details: { title: "Passports" } });
    const b = await call("add_note", { trip_id: "tus", user_asked: true, title: "Pack chargers" });
    expect(db.tables.cards.find((c) => c.id === b.json.card_id)).toMatchObject({ day_id: null, status: "interested" });
  });

  it("times and dates are read the way people write them", () => {
    expect([toTime("9:30"), toTime("09:30"), toTime("9:30 PM"), toTime("12:15 am"), toTime(null)]).toEqual(["09:30:00", "09:30:00", "21:30:00", "00:15:00", null]);
    expect(() => toTime("noon")).toThrow();
    expect(datesBetween("2027-03-27", "2027-03-29")).toEqual(["2027-03-27", "2027-03-28", "2027-03-29"]);
  });

  it("set_budget fills the Budget page rows with a why, and keeps what it isn't told (Muse's $0 Montreal budget)", async () => {
    const r = await call("set_budget", { trip_id: "tus", flight_per_person: 478, nightly_rate: 1050, car_day_rate: 58, why: { flights: "Porter Basic YTZ-YUL, $2,388 for 5", accommodation: "Sommet des Neiges 2BR" } });
    expect(r.json).toMatchObject({ ok: true, people: 5, nights: 2, flight_per_person: 478, nightly_rate: 1050, car: 58 });
    const row = db.tables.trip_budgets.find((b) => b.trip_id === "tus")!;
    expect(row).toMatchObject({ user_id: "brennan", fx_to_cad: expect.any(Number), basis: { flights: "Porter Basic YTZ-YUL, $2,388 for 5" } });
    await call("set_budget", { trip_id: "tus", groceries_per_day: 90 });
    expect(db.tables.trip_budgets.find((b) => b.trip_id === "tus")!.assumptions).toMatchObject({ flightPerPerson: 478, groceriesPerDay: 90, carEnabled: true });
    expect((await call("set_budget", { trip_id: "theirs", nightly_rate: 1 })).isError).toBe(true);
  });

  it("prices land where the budget reads them: an activity's cost, what a booking paid", async () => {
    const r = await call("add_places", { trip_id: "tus", places: [{ query: "Uffizi", date: "2027-08-28", cost: 25, cost_per: "person", currency: "eur" }] });
    expect(db.tables.cards.find((c) => c.id === r.json.added[0].card_id)!.details).toMatchObject({ budget: { amount: 25, per: "person", currency: "EUR" } });
    await call("update_card", { card_id: "c-vivoli", paid_total: 32, currency: "EUR" });
    expect(db.tables.cards.find((c) => c.id === "c-vivoli")!.details).toMatchObject({ paid_total: 32, paid_currency: "EUR" });
  });

  describe("the planner's feedback (28 Nov 2026)", () => {
    it("1. travel Google has no route for: your own mode and length make the card anyway", async () => {
      const r = await call("add_travel", { trip_id: "tus", date: "2027-08-28", start_time: "08:00", from: "Villa Zambaldi", to: "Uffizi", mode: "train", minutes: 90 });
      const card = db.tables.cards.find((c) => c.id === r.json.card_id)!;
      expect(card).toMatchObject({ day_id: "d28", start_time: "08:00:00", end_time: "09:30:00", details: { mode: "train", way: "transit" } });
      const no = await call("add_travel", { trip_id: "tus", date: "2027-08-28", start_time: "08:00", from: "Villa Zambaldi", to: "Uffizi", way: "transit" });
      expect(no.isError).toBe(true);
      expect(no.text).toContain("Give mode and minutes");
    });
    it("5. no end time: the app's usual length; a note takes an end time; warnings come back", async () => {
      const r = await call("add_places", { trip_id: "tus", places: [{ query: "Uffizi", date: "2027-08-28", start_time: "14:15" }] });
      expect(r.json.added[0].time).toBe("14:15–15:45");
      expect(r.json.added[0].warnings).toEqual(expect.arrayContaining([expect.stringContaining("Overlaps Vivoli")]));
      const n = await call("add_note", { trip_id: "tus", user_asked: true, title: "Siesta", date: "2027-08-27", time: "13:00", end_time: "15:00" });
      expect(db.tables.cards.find((c) => c.id === n.json.card_id)).toMatchObject({ start_time: "13:00:00", end_time: "15:00:00" });
    });
    it("4. date null takes a card off its day and back to the map; duplicates are listed", async () => {
      await call("update_card", { card_id: "c-vivoli", date: null });
      expect(db.tables.cards.find((c) => c.id === "c-vivoli")).toMatchObject({ day_id: null, status: "on_map", start_time: null });
      await call("add_places", { trip_id: "tus", places: [{ google_place_id: "g-vivoli", date: "2027-08-29", again: true }] });
      const t = (await call("get_trip", { trip_id: "tus" })).json;
      expect(t.map_places.map((c: { card_id: string }) => c.card_id)).toContain("c-vivoli");
      expect(t.duplicates[0]).toMatchObject({ place: "Vivoli" });
      expect(t.duplicates[0].card_ids).toHaveLength(2);
    });
    it("a note made into its real place: it gets the place, the old title moves to the notes", async () => {
      const n = await call("add_note", { trip_id: "tus", user_asked: true, title: "Dinner at Uffizi", date: "2027-08-28", time: "19:00" });
      const r = await call("update_card", { card_id: n.json.card_id, place_query: "Uffizi Gallery" });
      expect(r.json.place).toBe("Uffizi Gallery");
      const card = db.tables.cards.find((c) => c.id === n.json.card_id)!;
      expect(card.place_id).toBeTruthy();
      expect(card.details).toMatchObject({ notes: "Dinner at Uffizi" });
      expect((card.details as Record<string, unknown>).title).toBeUndefined();
    });
    it("6. a flight the day before the trip stretches the trip to include its day", async () => {
      const r = await call("add_flight", { trip_id: "tus", date: "2027-08-26", from_airport: "YYZ", to_airport: "PSA", depart_time: "19:00", arrive_time: "09:30" });
      expect(r.json.note).toContain("2027-08-26 to 2027-08-29");
      expect(db.tables.trips.find((t) => t.id === "tus")!.start_date).toBe("2027-08-26");
      expect(db.tables.days.filter((d) => d.trip_id === "tus").sort((x, y) => String(x.date).localeCompare(String(y.date))).map((d) => d.day_number)).toEqual([1, 2, 3, 4]);
      expect((await call("add_flight", { trip_id: "tus", date: "2027-08-10", from_airport: "YYZ", to_airport: "PSA", depart_time: "19:00", arrive_time: "09:30" })).isError).toBe(true);
    });
    it("a flight for two is one card with one boarding pass each", async () => {
      const r = await call("add_flight", { trip_id: "tus", date: "2027-08-27", from_airport: "YYZ", to_airport: "PSA", depart_time: "19:00", arrive_time: "09:30", confirmation: "AGXL4Z", passengers: [{ name: "Ira Direnfeld", seat: "19A" }, { name: "Arlene Direnfeld", seat: "19C" }] });
      const d = db.tables.cards.find((c) => c.id === r.json.card_id)!.details as Record<string, unknown>;
      expect(d).toMatchObject({ passenger: "Ira Direnfeld", seat: "19A", confirmation: "AGXL4Z" });
      expect(d.travellers).toEqual([{ name: "Ira Direnfeld" }, { name: "Arlene Direnfeld", seat: "19C", confirmation: "AGXL4Z", notes: null }]);
      await call("update_card", { card_id: r.json.card_id, passengers: [{ name: "Ira Direnfeld", seat: "18G" }, { name: "Arlene Direnfeld", seat: "18F" }] });
      const d2 = db.tables.cards.find((c) => c.id === r.json.card_id)!.details as Record<string, unknown>;
      expect([d2.seat, (d2.travellers as Record<string, unknown>[])[1].seat]).toEqual(["18G", "18F"]);
    });
    it("share_trip emails each address the trip's link and records it; only when the user asked", async () => {
      const sends: { to: string[]; text: string }[] = [];
      vi.stubEnv("RESEND_API_KEY", "test-key");
      vi.stubGlobal("fetch", async (_u: string, init: { body: string }) => { sends.push(JSON.parse(init.body)); return new Response("{}", { status: 200 }); });
      try {
        expect((await call("share_trip", { trip_id: "tus", emails: ["isha@example.com"] })).isError).toBe(true);
        expect((await call("share_trip", { trip_id: "theirs", emails: ["isha@example.com"], user_asked: true })).isError).toBe(true);
        expect((await call("share_trip", { trip_id: "tus", emails: ["isha"], user_asked: true })).isError).toBe(true);
        const r = await call("share_trip", { trip_id: "tus", emails: ["isha@example.com", "ISHA@example.com", "sai@example.com"], user_asked: true });
        expect(r.json.sent).toEqual(["isha@example.com", "sai@example.com"]);
        const token = db.tables.trips.find((t) => t.id === "tus")!.share_token as string;
        expect(token).toBeTruthy();
        expect(r.json.link).toContain(`/journey/${token}`);
        expect(sends.map((m) => m.to[0])).toEqual(["isha@example.com", "sai@example.com"]);
        expect(sends[0].text).toContain(`/journey/${token}`);
        expect((db.tables.trip_invites ?? []).map((i) => i.email).sort()).toEqual(["isha@example.com", "sai@example.com"]);
        const g = await call("get_sharing", { trip_id: "tus" });
        expect(g.json.invited.map((i: { email: string }) => i.email).sort()).toEqual(["isha@example.com", "sai@example.com"]);
      } finally { vi.unstubAllEnvs(); vi.unstubAllGlobals(); }
    });
    it("a flight's new times reach its pass too (times live twice)", async () => {
      const r = await call("add_flight", { trip_id: "tus", date: "2027-08-28", from_airport: "PSA", to_airport: "YYZ", depart_time: "16:00", arrive_time: "20:50" });
      await call("update_card", { card_id: r.json.card_id, start_time: "16:05", end_time: "21:00" });
      expect(db.tables.cards.find((c) => c.id === r.json.card_id)!.details).toMatchObject({ departure_time: "16:05", arrival_time: "21:00" });
    });
    it("a confirmation number goes on the card", async () => {
      await call("update_card", { card_id: "c-vivoli", confirmation: "B24EDV" });
      expect(db.tables.cards.find((c) => c.id === "c-vivoli")!.details).toMatchObject({ confirmation: "B24EDV" });
    });
  });

  it("moving the start back drops the empty day even when an archived card still points at it (Japan Apr 1, 28 Nov 2026)", async () => {
    db.tables.cards.push({ id: "c-gone", trip_id: "tus", day_id: "d27", place_id: null, status: "in_itinerary", archived: true, details: { title: "test flight" } });
    db.tables.cards.splice(0, db.tables.cards.length, ...db.tables.cards.filter((c) => c.day_id !== "d27" || c.archived));
    const r = await call("update_trip", { trip_id: "tus", start_date: "2027-08-28" });
    expect(r.isError).toBe(false);
    expect(db.tables.days.filter((d) => d.trip_id === "tus").map((d) => d.date).sort()).toEqual(["2027-08-28", "2027-08-29"]);
    expect(db.tables.cards.find((c) => c.id === "c-gone")!.day_id).toBeNull();
  });

  it("costs read back in get_trip, and cost null clears one (28 Nov 2026 feedback)", async () => {
    await call("update_card", { card_id: "c-vivoli", cost: 12, currency: "EUR", paid_total: 12, confirmation: "V1" });
    let card = (await call("get_trip", { trip_id: "tus" })).json.days[1].cards[0];
    expect(card).toMatchObject({ cost: 12, cost_per: "party", currency: "EUR", paid_total: 12, confirmation: "V1" });
    const r = await call("update_card", { card_id: "c-vivoli", cost: null });
    expect(r.isError).toBe(false);
    card = (await call("get_trip", { trip_id: "tus" })).json.days[1].cards[0];
    expect(card.cost).toBeUndefined();
  });

  it("a place already in the trip points at its card instead of adding a second (28 Nov 2026 feedback)", async () => {
    const r = await call("add_places", { trip_id: "tus", places: [{ google_place_id: "g-vivoli", date: "2027-08-29" }] });
    expect(r.json.added).toHaveLength(0);
    expect(r.json.failed[0]).toMatchObject({ existing_card_id: "c-vivoli" });
    expect(r.json.failed[0].reason).toContain("Already in this trip");
    expect(db.tables.cards.filter((c) => c.place_id === "p-vivoli")).toHaveLength(1);
  });


  describe("29 Nov 2026 feedback", () => {
    it("a wrong value or a setting the tool doesn't have is refused before anything runs", async () => {
      const f = vi.mocked(fetch);
      f.mockClear();
      const r = await call("add_travel", { trip_id: "tus", date: "2027-08-28", start_time: "09:00", from: "Lucca", to: "Pisa", way: "train" });
      expect(r.isError).toBe(true);
      expect(r.text).toBe('way can\'t be "train". Allowed: drive, transit, mix.');
      expect(f).not.toHaveBeenCalled();
      const u = await call("add_note", { trip_id: "tus", user_asked: true, title: "x", colour: "red" });
      expect(u.isError).toBe(true);
      expect(u.text).toContain("Unknown setting colour");
      expect((await call("set_budget", { trip_id: "tus", totals: { hotel: 5 } })).text).toContain("Unknown setting totals.hotel");
    });
    it("a travel card reads logistics/transit whatever it ends at; the place's own kind rides alongside", async () => {
      db.tables.cards.push({ id: "c-leg", trip_id: "tus", day_id: "d28", place_id: "p-vivoli", status: "in_itinerary", start_time: "09:00:00", end_time: "10:00:00", position: 1, details: { from: { title: "Lucca", lat: 43.84, lng: 10.5 }, mode: "train" }, confirmed: false });
      const t = (await call("get_trip", { trip_id: "tus" })).json;
      const leg = t.days[1].cards.find((c: { card_id: string }) => c.card_id === "c-leg");
      expect(leg).toMatchObject({ kind: "logistics/transit", place_kind: "food/dessert" });
      expect(t.days[1].cards.find((c: { card_id: string }) => c.card_id === "c-vivoli").kind).toBe("food/dessert");
    });
    it("set_budget totals: a known figure sets the row to exactly that; 0 clears it (Mont-Tremblant's own car)", async () => {
      const r = await call("set_budget", { trip_id: "tus", car_day_rate: 58, totals: { accommodation: 2787, car: 0 } });
      expect(r.json).toMatchObject({ ok: true, nights: 2, nightly_rate: 1393.5, car: null });
      const a = db.tables.trip_budgets.find((b) => b.trip_id === "tus")!.assumptions as Record<string, unknown>;
      expect(a).toMatchObject({ nightlyRate: 1393.5, carEnabled: false });
    });
  });

  describe("undo: restore_card and the activity log (29 Nov 2026 scale brief)", () => {
    it("a removed card comes back on its day and time", async () => {
      expect((await call("remove_card", { card_id: "c-vivoli" })).json).toMatchObject({ ok: true, restore: "restore_card c-vivoli" });
      expect((await call("get_trip", { trip_id: "tus" })).json.days[1].cards).toHaveLength(0);
      expect((await call("restore_card", { card_id: "c-vivoli" })).json).toMatchObject({ ok: true, restored: true });
      expect((await call("get_trip", { trip_id: "tus" })).json.days[1].cards[0]).toMatchObject({ card_id: "c-vivoli", time: "14:10–14:40" });
    });
    it("a card deleted outright is rebuilt from the log; its day gone, it returns as an idea", async () => {
      const row = { ...db.tables.cards.find((r) => r.id === "c-vivoli")! };
      db.tables.cards = db.tables.cards.filter((r) => r.id !== "c-vivoli");
      db.tables.trip_activity = [{ trip_id: "tus", entity: "card", entity_id: "c-vivoli", action: "delete", source: "app", before: { ...row, day_id: "gone-day" }, after: null, created_at: "2026-11-29T10:00:00Z" }];
      const r = await call("restore_card", { card_id: "c-vivoli" });
      expect(r.json).toMatchObject({ ok: true, restored: true, note: expect.stringContaining("idea") });
      expect(db.tables.cards.find((x) => x.id === "c-vivoli")).toMatchObject({ day_id: null, status: "interested", archived: false });
    });
    it("someone else's card is never restored, and the log reads newest first with who did it", async () => {
      db.tables.cards.find((r) => r.id === "c-theirs")!.archived = true;
      expect((await call("restore_card", { card_id: "c-theirs" })).isError).toBe(true);
      expect(db.tables.cards.find((r) => r.id === "c-theirs")!.archived).toBe(true);
      db.tables.trip_activity = [
        { trip_id: "tus", entity: "card", entity_id: "c-vivoli", action: "remove", source: "mcp", client_id: "roam_muse", actor_id: "brennan", before: { archived: false }, after: { archived: true }, created_at: "2026-11-29T10:00:00Z" },
        { trip_id: "tus", entity: "card", entity_id: "c-vivoli", action: "update", source: "app", actor_id: "isha", before: { start_time: "14:00:00", details: { title: "Vivoli" } }, after: { start_time: "14:10:00", details: { title: "Vivoli" } }, created_at: "2026-11-29T11:00:00Z" },
        { trip_id: "theirs", entity: "card", entity_id: "c-theirs", action: "create", source: "app", before: null, after: {}, created_at: "2026-11-29T12:00:00Z" },
      ];
      const log = (await call("list_activity", { trip_id: "tus" })).json.activity;
      expect(log).toHaveLength(2);
      expect(log[0]).toMatchObject({ action: "update", by: "app", person: "isha", changed: ["start_time"], label: "Vivoli" });
      expect(log[1]).toMatchObject({ action: "remove", by: "connector (roam_muse)" });
      expect(log[1].person).toBeUndefined();
      expect((await call("list_activity", { trip_id: "theirs" })).isError).toBe(true);
    });
  });

  describe("write conflicts (29 Nov 2026 scale brief)", () => {
    it("two updates against the same version: the first lands, the second is refused as a conflict", async () => {
      const v = db.tables.cards.find((r) => r.id === "c-vivoli")!;
      v.version = 3;
      expect((await call("get_trip", { trip_id: "tus" })).json.days[1].cards[0].version).toBe(3);
      const first = await call("update_card", { card_id: "c-vivoli", version: 3, notes: "Pistachio" });
      expect(first.isError).toBe(false);
      v.version = 4; // what the database's trigger does on every change (migration 028)
      const second = await call("update_card", { card_id: "c-vivoli", version: 3, notes: "Lemon" });
      expect(second.isError).toBe(true);
      expect(second.text).toContain("Conflict");
      expect(second.text).toContain("version 4");
      expect((v.details as { notes?: string }).notes).toBe("Pistachio");
      expect((await call("remove_card", { card_id: "c-vivoli", version: 3 })).isError).toBe(true);
      expect(v.archived).not.toBe(true);
    });
    it("a change that lands between this call's read and its write is not eaten either", async () => {
      const v = db.tables.cards.find((r) => r.id === "c-vivoli")!;
      v.version = 7;
      const orig = db.from.bind(db);
      let reads = 0;
      (db as unknown as { from: (t: string) => unknown }).from = (t: string) => {
        // Someone else edits it just after ownCard read it: a new row at version 8 (the fake hands back row objects, so replace, not mutate).
        if (t === "cards" && ++reads === 2) db.tables.cards = db.tables.cards.map((r) => (r.id === "c-vivoli" ? { ...r, version: 8 } : r));
        return orig(t);
      };
      const r = await call("update_card", { card_id: "c-vivoli", notes: "Late" });
      expect(r.isError).toBe(true);
      expect(r.text).toContain("Conflict");
    });
  });

  describe("the trip's app link (29 Nov 2026 onboarding brief)", () => {
    it("list_trips, get_trip and create_trip hand back the link that opens the trip in the app", async () => {
      expect((await call("list_trips", {})).json.trips[0].app_url).toBe("https://roam-roan.vercel.app/trips/tus");
      expect((await call("get_trip", { trip_id: "tus" })).json.app_url).toBe("https://roam-roan.vercel.app/trips/tus");
      const made = (await call("create_trip", { title: "Lisbon", destination: "Lisbon, Portugal", start_date: "2027-05-01", end_date: "2027-05-03" })).json;
      expect(made.app_url).toBe(`https://roam-roan.vercel.app/trips/${made.trip_id}`);
    });
    it("uses the address the connector was reached on, and never a made-up one", async () => {
      const local = await callTool({ ...ctx(), origin: "http://localhost:3217" }, "get_trip", { trip_id: "tus" });
      expect(JSON.parse(local.text).app_url).toBe("http://localhost:3217/trips/tus");
      const odd = await callTool({ ...ctx(), origin: "https://evil.example/x?y" }, "get_trip", { trip_id: "tus" });
      expect(JSON.parse(odd.text).app_url).toBe("https://roam-roan.vercel.app/trips/tus");
    });
  });

  describe("the paywall through the connector (30 Nov 2026)", () => {
    it("a second trip with nothing bought gets the pass link for the AI to hand over, and nothing is created", async () => {
      db.tables.users = [{ id: "brennan", has_paid: false, trip_credits: 0, pass_until: null }];
      const before = db.tables.trips.length;
      const r = await callTool({ ...ctx(), origin: "https://roam-roan.vercel.app" }, "create_trip", { title: "Montreal", destination: "Montreal", start_date: "2027-03-01", end_date: "2027-03-04" });
      expect(r.isError).toBe(true);
      expect(r.text).toContain("https://roam-roan.vercel.app/pass");
      expect(r.text).toContain("$29.95");
      expect(r.text).toContain("$70");
      expect(db.tables.trips.length).toBe(before);
    });
    it("a journey bought, or a year pass running, lets it through", async () => {
      db.tables.users = [{ id: "brennan", has_paid: false, trip_credits: 1, pass_until: null }];
      expect((await call("create_trip", { title: "Montreal", destination: "Montreal", start_date: "2027-03-01", end_date: "2027-03-04" })).isError).toBe(false);
      db.tables.users = [{ id: "brennan", has_paid: false, trip_credits: 0, pass_until: "2099-01-01T00:00:00Z" }];
      expect((await call("create_trip", { title: "Quebec", destination: "Quebec City", start_date: "2027-04-01", end_date: "2027-04-02" })).isError).toBe(false);
    });
  });
});

describe("get_today (4 Dec 2026): what an AI reminds the user of during a trip", () => {
  it("finds the trip that is on, and gives today's plan and tomorrow's heads-up", async () => {
    const r = await call("get_today", { date: "2027-08-28" });
    expect(r.json).toMatchObject({ underway: true, trip: { id: "tus", title: "Tuscany" } });
    expect(r.json.today).toMatchObject({ date: "2027-08-28", day: 2, plan: [{ card_id: "c-vivoli", time: "14:10", title: "Vivoli" }] });
    expect(r.json.tomorrow).toMatchObject({ date: "2027-08-29", plan: [], heads_up: ["Tomorrow is the last day of the trip."] });
  });

  it("before the trip it says when it starts; another person's trip is refused", async () => {
    expect((await call("get_today", { date: "2027-08-20" })).json).toMatchObject({ underway: false, trip: { id: "tus" }, starts_in_days: 7 });
    expect((await call("get_today", { trip_id: "theirs", date: "2027-01-01" })).isError).toBe(true);
    expect((await call("get_today", { date: "2028-01-01" })).json).toMatchObject({ underway: false, message: "No trip is on today and none is coming up." });
  });
});

describe("guides through the connector (6 Dec 2026)", () => {
  const GUIDE = { good: [{ t: "Book 48 hours ahead", s: "" }], places: [
    { name: "Portofino", date: "2027-08-28", hours: "8:00 AM to 6:00 PM", near: "Portofino, Italy", groups: [{ label: "Highlight experiences", kind: "tour", items: [{ name: "Castle walk", sub: "2 hr", detail: "Up to Castello Brown." }, { name: "Boat to San Fruttuoso", sub: "3 hr", card_id: "c-x", where: "on Sat 28 Aug" }] }] },
    { name: "Livorno", date: "2027-08-29", hours: null, near: "Livorno, Italy", groups: [{ label: "Eat", kind: "place", items: [{ name: "Cantina Nardi", sub: "Lunch only" }] }] },
  ] };
  beforeEach(() => {
    db.tables.trip_guides = [
      { id: "g1", trip_id: "tus", title: "Silversea tour booklet", content: GUIDE, created_at: "2026-12-06T00:00:00Z" },
      { id: "g-theirs", trip_id: "theirs", title: "Secret guide", content: GUIDE, created_at: "2026-12-06T00:00:00Z" },
    ];
  });
  it("get_trip lists the trip's guides as one short line per tip, never another trip's", async () => {
    const t = (await call("get_trip", { trip_id: "tus" })).json;
    expect(t.guides).toEqual([{ guide_id: "g1", title: "Silversea tour booklet", good: ["Book 48 hours ahead"], places: [
      { place: "Portofino", date: "2027-08-28", tips: ["tour: Castle walk · 2 hr", "tour: Boat to San Fruttuoso · 3 hr · already on the trip"] },
      { place: "Livorno", date: "2027-08-29", tips: ["place: Cantina Nardi · Lunch only"] },
    ] }]);
  });
  it("get_guide gives one port in full, with the call that adds each tip the way the app's + does", async () => {
    const g = (await call("get_guide", { trip_id: "tus", guide_id: "g1", place: "portofino" })).json;
    expect(g.places).toHaveLength(1);
    const [walk, boat] = g.places[0].groups[0].tips;
    expect(walk).toMatchObject({ name: "Castle walk", detail: "Up to Castello Brown.", add: { tool: "add_tour", args: { trip_id: "tus", title: "Castle walk", date: "2027-08-28" } } });
    expect(boat).toMatchObject({ on_trip: "on Sat 28 Aug" });
    expect(boat.add).toBeUndefined();
    const r = await call(walk.add.tool, walk.add.args);
    expect(r.isError).toBe(false);
    expect((await call("get_guide", { trip_id: "tus", guide_id: "g1", place: "Naples" })).text).toMatch(/It has: Portofino, Livorno/);
  });
  it("get_guide refuses another trip's guide, even through your own trip", async () => {
    expect((await call("get_guide", { trip_id: "tus", guide_id: "g-theirs" })).isError).toBe(true);
    expect((await call("get_guide", { trip_id: "theirs", guide_id: "g-theirs" })).isError).toBe(true);
  });
  it("add_guide refuses another person's trip and says when reading isn't set up", async () => {
    expect((await call("add_guide", { trip_id: "theirs", text: "Hi" })).isError).toBe(true);
    const key = process.env.ANTHROPIC_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
    try { expect((await call("add_guide", { trip_id: "tus", text: "Massage €90" })).text).toBe("Reading guides isn't set up."); }
    finally { if (key !== undefined) process.env.ANTHROPIC_API_KEY = key; }
    expect(db.tables.trip_guides).toHaveLength(2);
  });
  it("add_guide reads a pasted message into a guide on the trip", async () => {
    anthropic.reply = JSON.stringify({ title: "Villa host message", good: [{ t: "Check-out 10am" }], places: [{ name: "Villa", groups: [{ label: "At the house", kind: "service", items: [{ name: "Massage", sub: "€90 an hour" }] }] }] });
    process.env.ANTHROPIC_API_KEY = "test";
    try {
      const r = (await call("add_guide", { trip_id: "tus", text: "Hi! We can arrange a massage, €90 an hour. Check-out is 10am." })).json;
      expect(r).toMatchObject({ title: "Villa host message", tips: "1 tip", places: [{ place: "Villa", tips: ["service: Massage · €90 an hour"] }] });
      expect(db.tables.trip_guides.find((g) => g.id === r.guide_id)).toMatchObject({ trip_id: "tus", user_id: "brennan", source: "text" });
    } finally { delete process.env.ANTHROPIC_API_KEY; }
  });
});

describe("get_booking_links (8 Dec 2026): the app's real Kayak searches, links only", () => {
  it("is offered whether or not the KAYAK sandbox search is on, and takes trip_id plus the overrides", () => {
    const tool = toolList().find((t) => t.name === "get_booking_links")!;
    expect(tool).toBeTruthy();
    expect((tool.inputSchema as { required: string[] }).required).toEqual(["trip_id"]);
    expect(Object.keys((tool.inputSchema as { properties: object }).properties)).toEqual(["trip_id", "from", "to", "depart_date", "return_date", "pickup", "pickup_date", "dropoff_date", "min_seats", "adults", "child_ages"]);
  });
  it("gives your own trip's flights, cars, hotels and tours as production links with their criteria", async () => {
    const r = await call("get_booking_links", { trip_id: "tus" });
    expect(r.isError).toBe(false);
    for (const k of ["flights", "cars", "hotels"]) expect(r.json[k]).toMatchObject({ provider: "kayak", mode: "production" });
    expect(r.json.tours).toMatchObject({ provider: "viator", mode: "production" });
    expect(r.json.flights.criteria).toMatchObject({ depart_date: expect.any(String), travellers: 5 });
    expect(r.text).not.toMatch(/sandbox-clickout/);
  });
  it("refuses another person's trip, and bad overrides by name", async () => {
    const theirs = await call("get_booking_links", { trip_id: "theirs" });
    expect(theirs.isError).toBe(true);
    expect(theirs.text).toContain("No trip of yours");
    const bad = await call("get_booking_links", { trip_id: "tus", from: "Toronto" });
    expect(bad).toMatchObject({ isError: true });
    expect(bad.text).toContain("from must be a three-letter IATA");
  });
  it("applies an override to the link", async () => {
    const r = await call("get_booking_links", { trip_id: "tus", from: "YHM", to: "FLR", depart_date: "2027-08-26" });
    expect(r.json.flights.url).toMatch(/\/flights\/YHM-FLR\/2027-08-26\/2027-08-29\//);
  });
});

describe("the world map through the connector (9 Dec 2026)", () => {
  const world = () => {
    db.tables.users[0] = { ...db.tables.users[0], home_lat: 43.7, home_lng: -79.4 };
    db.tables.trips.push({ id: "pc", user_id: "brennan", title: "Punta Cana", destination: "Punta Cana, Dominican Republic", destination_lat: 18.6, destination_lng: -68.4, start_date: "2024-03-01", end_date: "2024-03-08", party_size: 5 });
    db.tables.been_places = [
      { id: "b-lis", user_id: "brennan", name: "Lisbon", lat: 38.7, lng: -9.1, year: 2016 },
      { id: "b-theirs", user_id: "stranger", name: "Secret", lat: 1, lng: 1, year: 2020 },
    ];
    db.tables.wishlist_destinations = [
      { id: "w-kyo", user_id: "brennan", name: "Kyoto", location: "Japan", lat: 35, lng: 135.7, why: "Temples", place_id: null },
      { id: "w-theirs", user_id: "stranger", name: "Hidden", location: null, lat: 2, lng: 2, why: null, place_id: null },
    ];
  };

  it("get_world_map reads booked, been and wishlist pins, only the user's own", async () => {
    world();
    const m = (await call("get_world_map", {})).json;
    expect(m.counts).toEqual({ booked: 1, been: 2, wishlist: 1 });
    expect(m.booked[0]).toMatchObject({ trip_id: "tus", name: "Tuscany" });
    expect(m.been).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: "journey", trip_id: "pc", name: "Punta Cana", year: 2024 }),
      expect.objectContaining({ kind: "place", been_id: "b-lis", name: "Lisbon", year: 2016 }),
    ]));
    expect(m.wishlist).toEqual([expect.objectContaining({ wishlist_id: "w-kyo", name: "Kyoto", why: "Temples" })]);
    expect(JSON.stringify(m)).not.toMatch(/Secret|Hidden/);
    expect(m.map_url).toMatch(/\/world$/);
  });

  it("add_to_wishlist saves a Google place once; a second ask points at the first", async () => {
    world();
    const r = (await call("add_to_wishlist", { query: "Uffizi", why: "Botticelli" })).json;
    expect(r.ok).toBe(true);
    const row = db.tables.wishlist_destinations.find((w) => w.id === r.wishlist_id)!;
    expect(row).toMatchObject({ user_id: "brennan", why: "Botticelli", source: "connector" });
    expect(row.lat).not.toBeNull();
    const again = (await call("add_to_wishlist", { query: "Uffizi" })).json;
    expect(again.already).toBeTruthy();
    expect(db.tables.wishlist_destinations.filter((w) => w.user_id === "brennan")).toHaveLength(2);
  });

  it("remove_from_wishlist removes only the user's own", async () => {
    world();
    expect((await call("remove_from_wishlist", { wishlist_id: "w-theirs" })).isError).toBe(true);
    expect((await call("remove_from_wishlist", { wishlist_id: "w-kyo" })).json.removed).toBe("Kyoto");
    expect(db.tables.wishlist_destinations.map((w) => w.id)).toEqual(["w-theirs"]);
  });

  it("add_been_place and set_been_year: a Been pin with its year; a bad year or someone else's place is refused", async () => {
    world();
    const r = (await call("add_been_place", { query: "Uffizi", year: 2015 })).json;
    expect(db.tables.been_places.find((b) => b.id === r.been_id)).toMatchObject({ user_id: "brennan", year: 2015, source: "connector" });
    expect((await call("add_been_place", { query: "Uffizi", year: 3000 })).isError).toBe(true);
    expect((await call("set_been_year", { been_id: "b-lis", year: 2017 })).json.year).toBe(2017);
    expect((await call("set_been_year", { been_id: "b-theirs", year: 2017 })).isError).toBe(true);
    expect(db.tables.been_places.find((b) => b.id === "b-theirs")!.year).toBe(2020);
  });
});

describe("the seven connector fixes (12 Dec 2026)", () => {
  // The Uffizi is open Mondays only here, so it is closed on Friday 27 Aug.
  const mondaysOnly = () => vi.stubGlobal("fetch", vi.fn(async (u: string | URL) => {
    const url = String(u);
    const q = new URL(url).searchParams.get("query") ?? "";
    if (url.includes("/textsearch/")) {
      const id = q.toLowerCase().includes("uffizi") ? "g-uffizi" : q.toLowerCase().includes("pitti") ? "g-pitti" : "g-dest";
      return new Response(JSON.stringify({ status: "OK", results: [{ place_id: id, name: q, formatted_address: `${q}, Italy`, geometry: { location: { lat: 43.8, lng: 10.5 } } }] }));
    }
    if (url.includes("/details/")) {
      const id = new URL(url).searchParams.get("place_id");
      return new Response(JSON.stringify({ status: "OK", result: { name: id === "g-pitti" ? "Palazzo Pitti" : "Uffizi Gallery", formatted_address: "Firenze", types: ["museum"], geometry: { location: { lat: 43.7, lng: 11.2 } }, ...(id === "g-uffizi" ? { opening_hours: { periods: [{ open: { day: 1, time: "0900" }, close: { day: 1, time: "1800" } }] } } : {}) } }));
    }
    return new Response("{}", { status: 404 });
  }));

  it("add_places warns that a place is closed that weekday even with no time, and names the card it overlaps", async () => {
    mondaysOnly();
    const r = await call("add_places", { trip_id: "tus", places: [{ query: "Uffizi", date: "2027-08-27" }, { query: "Palazzo Pitti", date: "2027-08-28", start_time: "14:00" }] });
    expect(r.json.added[0].warnings).toEqual(["Closed on Friday (2027-08-27)"]);
    expect(r.json.added[1].warnings).toEqual(["Overlaps Vivoli (14:10–14:40, card c-vivoli)"]);
  });

  it("traveller history: an earlier trip's place is shown in get_trip and refused by add_places unless revisit", async () => {
    mondaysOnly();
    db.tables.trips.push({ id: "tus25", user_id: "brennan", title: "Tuscany 2025", destination: "Tuscany, Italy", destination_lat: 43.81, destination_lng: 10.52, start_date: "2025-07-01", end_date: "2025-07-05" });
    db.tables.days.push({ id: "old1", trip_id: "tus25", date: "2025-07-02", day_number: 2 });
    db.tables.places.push({ id: "p-uff-old", user_id: "brennan", google_place_id: "g-uffizi", title: "Uffizi Gallery", type: "activity", sub_type: "self_directed" });
    db.tables.cards.push({ id: "c-old", trip_id: "tus25", day_id: "old1", place_id: "p-uff-old", status: "in_itinerary", details: {}, confirmed: false });
    const no = await call("add_places", { trip_id: "tus", places: [{ query: "Uffizi", date: "2027-08-28" }] });
    expect(no.json.added).toEqual([]);
    expect(no.json.failed[0].reason).toMatch(/went on Tuscany 2025 \(2025-07-02\).*revisit: true/);
    const yes = await call("add_places", { trip_id: "tus", places: [{ query: "Uffizi", date: "2027-08-28", revisit: true }] });
    expect(yes.json.added).toHaveLength(1);
    const trip = await call("get_trip", { trip_id: "tus" });
    expect(trip.json.been_before.places).toEqual([{ place: "Uffizi Gallery", kind: "activity/self_directed", trip: "Tuscany 2025", date: "2025-07-02" }]);
    expect(trip.json.repeats.map((x: { card_id: string }) => x.card_id)).toEqual([yes.json.added[0].card_id]);
    const hist = await call("get_travel_history", { trip_id: "tus" });
    expect(hist.json.trips[0].title).toBe("Tuscany 2025");
  });

  it("get_trip's pace flags empty half-days and light days", async () => {
    const r = await call("get_trip", { trip_id: "tus" });
    expect(r.json.pace.map((p: { date: string; empty_half_days: string[]; light: boolean }) => [p.date, p.empty_half_days, p.light])).toEqual([
      ["2027-08-27", ["morning", "afternoon"], true],
      ["2027-08-28", ["morning"], true],
      ["2027-08-29", ["morning", "afternoon"], true],
    ]);
  });

  it("add_event makes an event card with dates, venue, a projected schedule and ticket status; update_card moves the tickets on", async () => {
    const r = await call("add_event", { trip_id: "tus", title: "Palio Week", venue: "Piazza del Campo, Siena", start_date: "2027-08-27", end_date: "2027-08-29", start_time: "10:00", end_time: "18:00", tickets: "on_sale", schedule_basis: "Projected from the 2026 programme", schedule: [{ date: "2027-08-28", time: "19:00", title: "The race" }, { date: "2027-08-27", time: "10:00", title: "Trial run" }] });
    expect(r.isError).toBe(false);
    const card = db.tables.cards.find((c) => c.id === r.json.card_id)!;
    expect(card).toMatchObject({ day_id: "d27", confirmed: false, start_time: "10:00:00" });
    expect(db.tables.places.find((p) => p.id === card.place_id)).toMatchObject({ type: "activity", sub_type: "event", google_place_id: null, title: "Palio Week" });
    const got = (await call("get_trip", { trip_id: "tus" })).json.days[0].cards.find((c: { card_id: string }) => c.card_id === r.json.card_id);
    expect(got).toMatchObject({ kind: "event", event: { dates: "Aug 27 – 29", tickets: "on_sale", schedule: ["2027-08-27 10:00 Trial run", "2027-08-28 19:00 The race"], schedule_basis: "Projected from the 2026 programme" } });
    await call("update_card", { card_id: r.json.card_id, tickets: "booked" });
    const after = db.tables.cards.find((c) => c.id === r.json.card_id)!;
    expect(after.confirmed).toBe(true);
    expect((after.details as { event: { tickets: string; schedule: unknown[] } }).event).toMatchObject({ tickets: "booked", schedule: expect.arrayContaining([expect.objectContaining({ title: "The race" })]) });
    expect((await call("update_card", { card_id: "c-vivoli", tickets: "booked" })).text).toMatch(/event card/);
  });

  it("add_flight: a flight that isn't bought is indicative, a booked one isn't, and booking it ends indicative", async () => {
    const plan = await call("add_flight", { trip_id: "tus", date: "2027-08-27", from_airport: "YYZ", to_airport: "PSA", depart_time: "18:00", arrive_time: "08:00", booked: false });
    const bought = await call("add_flight", { trip_id: "tus", date: "2027-08-29", from_airport: "PSA", to_airport: "YYZ", depart_time: "11:00", arrive_time: "15:00", booked: true, confirmation: "ABC123" });
    expect(plan.json.status).toMatch(/^indicative/);
    expect(bought.json.status).toBe("booked");
    const card = (id: string) => db.tables.cards.find((c) => c.id === id)!;
    expect(card(plan.json.card_id).details).toMatchObject({ indicative: true });
    expect(card(bought.json.card_id).details).not.toHaveProperty("indicative");
    const days = (await call("get_trip", { trip_id: "tus" })).json.days;
    expect(days[0].cards.find((c: { card_id: string }) => c.card_id === plan.json.card_id).indicative).toBe(true);
    expect((await call("add_flight", { trip_id: "tus", date: "2027-08-27", from_airport: "YYZ", to_airport: "PSA", depart_time: "18:00", arrive_time: "08:00", indicative: true, confirmation: "X" })).isError).toBe(true);
    await call("update_card", { card_id: plan.json.card_id, booked: true, confirmation: "QWE987" });
    expect(card(plan.json.card_id).details).not.toHaveProperty("indicative");
  });

  it("set_budget counts the nights from the stay's dates, not the 2 nights it saved before the start moved", async () => {
    db.tables.trip_budgets = [{ trip_id: "tus", user_id: "brennan", assumptions: { people: 2, nights: 1, days: 1, nightlyRate: 400 }, basis: {}, fx_to_cad: 1.5 }];
    db.tables.cards.push({ id: "c-stay", trip_id: "tus", day_id: "d27", place_id: null, status: "in_itinerary", details: { check_out: "2027-08-29" }, confirmed: false });
    const r = await call("set_budget", { trip_id: "tus", totals: { accommodation: 900 } });
    expect(r.json).toMatchObject({ nights: 2, nightly_rate: 450, nights_from: "the stays' check-in and check-out dates" });
  });

  it("get_booking_links fills a missing destination airport once and gives the party with its children's ages", async () => {
    anthropic.reply = '{"airports":["PSA","FLR"]}';
    db.tables.users[0] = { ...db.tables.users[0], home_airport: "YYZ" };
    db.tables.trips[0] = { ...db.tables.trips[0], party_ages: [10, 8, 5] };
    process.env.ANTHROPIC_API_KEY = "test";
    try {
      const r = await call("get_booking_links", { trip_id: "tus" });
      expect(r.json.flights.criteria).toMatchObject({ from: "YYZ", to: ["PSA", "FLR"], adults: 2, child_ages: [10, 8, 5], route_complete: true });
      expect(r.json.party).toMatchObject({ adults: 2, child_ages: [10, 8, 5], from: "the ages saved on the trip" });
      expect(r.json.warnings.join(" ")).toMatch(/pass child_ages/);
      const o = await call("get_booking_links", { trip_id: "tus", child_ages: [11, 8, 5] });
      expect(o.json.flights.url).toContain("/2adults/children-11-8-5");
      // Birthdates for everyone: ages on the first day, no warning.
      await call("update_trip", { trip_id: "tus", travellers: [{ name: "Brennan", birthdate: "1984-04-03" }, { name: "Isha", birthdate: "1986-12-01" }, { name: "Sai", birthdate: "2017-07-14" }, { name: "Mia", birthdate: "2019-08-07" }, { name: "Bodhi", birthdate: "2022-08-31" }] });
      const b = await call("get_booking_links", { trip_id: "tus" });
      expect(b.json.party).toMatchObject({ adults: 2, child_ages: [10, 8, 4], from: "the travellers' birthdates (ages on 2027-08-27)" });
      expect(b.json.warnings).toBeUndefined();
    } finally { delete process.env.ANTHROPIC_API_KEY; }
  });
});

describe("red-eyes and the nights they cover (13 Dec 2026: a demo YYZ → LHR read 18:30–06:30 with no dates)", () => {
  it("add_flight stores both dates, get_trip shows both ends and a night in transit, and nothing is flagged", async () => {
    const f = await call("add_flight", { trip_id: "tus", date: "2027-08-27", from_airport: "YYZ", to_airport: "PSA", depart_time: "18:30", arrive_time: "08:45" });
    expect(f.isError).toBeFalsy();
    expect(f.json).toMatchObject({ flight: "Departs Fri Aug 27, 6:30pm YYZ → Arrives Sat Aug 28, 8:45am PSA (+1 day)", departs: "2027-08-27", arrives: "2027-08-28" });
    expect(f.json.note).toMatch(/night of Fri Aug 27 is a night in transit/);
    expect(db.tables.cards.find((x) => x.id === f.json.card_id)!.details).toMatchObject({ departure_date: "2027-08-27", arrival_date: "2027-08-28", departure_tz: "America/Toronto", arrival_tz: "Europe/Rome" });
    // No stay yet for the 28th: that night is the gap.
    expect(f.json.warnings).toEqual(["No stays on this trip yet: the night of Sat Aug 28 has nowhere to sleep. Add a stay for each night (add_stay), or the flight if they spend a night in the air."]);
    const s = await call("add_stay", { trip_id: "tus", query: "Villa Zambaldi", check_in_date: "2027-08-28", check_out_date: "2027-08-29" });
    expect(s.json.warnings).toBeUndefined();
    const g = await call("get_trip", { trip_id: "tus" });
    expect(g.json.warnings).toEqual([]);
    expect(g.json.days[0].night).toBe("Night in transit (lands PSA Sat Aug 28, 8:45am)");
    expect(g.json.days[1].night).toBe("Villa Zambaldi");
    const fl = g.json.days[0].cards.find((x: { card_id: string }) => x.card_id === f.json.card_id);
    expect(fl).toMatchObject({ time: "18:30", depart: { date: "2027-08-27", time: "18:30", airport: "YYZ", tz: "America/Toronto" }, arrive: { date: "2027-08-28", time: "08:45", airport: "PSA", tz: "Europe/Rome" }, arrives_days_later: 1 });
  });
  it("add_flight refuses an arrival date the clocks contradict, before writing anything", async () => {
    const r = await call("add_flight", { trip_id: "tus", date: "2027-08-27", from_airport: "YYZ", to_airport: "PSA", depart_time: "18:30", arrive_time: "08:45", arrive_date: "2027-08-27" });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/lands Sat Aug 28/);
  });
  it("create_trip says a new trip has no stays yet", async () => {
    const r = await call("create_trip", { title: "London", destination: "London, UK", start_date: "2027-03-13", end_date: "2027-03-15" });
    expect(r.json.warnings).toEqual([expect.stringMatching(/^No stays on this trip yet: the nights of Sat Mar 13 to Sun Mar 14 \(2 nights\)/)]);
  });
  it("update_card moving a flight's times keeps its dates true, and refuses a contradiction", async () => {
    const f = await call("add_flight", { trip_id: "tus", date: "2027-08-27", from_airport: "YYZ", to_airport: "PSA", depart_time: "08:00", arrive_time: "22:00" });
    expect(f.json.arrives).toBe("2027-08-27");
    const u = await call("update_card", { card_id: f.json.card_id, start_time: "18:30", end_time: "08:45" });
    expect(u.json.flight).toBe("Departs Fri Aug 27, 6:30pm YYZ → Arrives Sat Aug 28, 8:45am PSA (+1 day)");
    const bad = await call("update_card", { card_id: f.json.card_id, overnight: false, arrive_date: "2027-08-27" });
    expect(bad.isError).toBe(true);
  });
});
