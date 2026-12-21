// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { Card, Day, Trip } from "@/types/database";

const s = vi.hoisted(() => ({ rows: null as unknown, mark: null as string | null, asked: 0, looked: 0, saved: [] as unknown[][], forgot: [] as string[], all: [] as unknown[], user: "me", role: null as string | null }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => {
  const q: Record<string, unknown> = {}; for (const k of ["select", "eq"]) q[k] = () => q;
  q.maybeSingle = async () => ({ data: s.role ? { role: s.role } : null, error: null });
  return { auth: { getSession: async () => ({ data: { session: { user: { id: s.user } } } }) }, from: () => q };
} }));
vi.mock("./loadTrip", () => ({ loadTrip: async () => { s.asked++; return s.rows; } }));
vi.mock("./tripMark", () => ({ markOf: (r: { cards: Card[] }) => r.cards.map((c) => c.start_time).join(), askMark: async () => { s.looked++; return s.mark; } }));
vi.mock("./tripStore", () => ({ readCopy: async () => null, readAllCopies: async () => s.all, saveCopy: async (...a: unknown[]) => { s.saved.push(a); }, forgetCopy: async (_: string, id: string) => { s.forgot.push(id); }, forgetAllCopies: async () => { s.forgot.push("all"); }, readList: async () => null, saveList: async () => {} }));
import { __forgetCopies, forgetEverything, LOOK_MS, seedMap, seedWeek, tripHere, wakeTrips, wholeHere } from "./tripSync";

const trip = { id: "t", user_id: "me", title: "Japan" } as unknown as Trip;
const days = [{ id: "d1" }] as unknown as Day[];
const card = (id: string, o: object = {}) => ({ id, day_id: "d1", status: "in_itinerary", position: 1, start_time: "10:00", ...o }) as unknown as Card;
const rows = (...cards: Card[]) => ({ trip, days, cards });
const settle = () => vi.advanceTimersByTimeAsync(0);
const at = (id: string) => tripHere("t")?.copy.dayCards("d1").find((c) => c.id === id)?.start_time;

beforeEach(() => { vi.useFakeTimers({ now: 1_000_000 }); __forgetCopies(); localStorage.clear(); document.cookie = "roam_admin_trip=; max-age=0"; Object.assign(s, { rows: rows(card("a")), mark: "10:00", asked: 0, looked: 0, saved: [], forgot: [], all: [], user: "me", role: null }); });
afterEach(() => vi.useRealTimers());

describe("a trip kept right while it is on screen", () => {
  it("another person's change arrives by itself, and nothing is fetched while nothing changed", async () => {
    const off = seedMap(rows(card("a")), false, 999_000).attach(() => {});
    await settle();
    const before = s.asked;
    await vi.advanceTimersByTimeAsync(LOOK_MS * 2);
    expect(s.looked).toBe(2);
    expect(s.asked).toBe(before);
    s.rows = rows(card("a", { start_time: "15:00" })); s.mark = "15:00";
    await vi.advanceTimersByTimeAsync(LOOK_MS);
    expect(at("a")).toBe("15:00");
    off();
    const looked = s.looked;
    await vi.advanceTimersByTimeAsync(LOOK_MS * 3);
    expect(s.looked).toBe(looked);
  });

  it("two people change the same stop within seconds: the later one shows here too", async () => {
    const sync = seedMap(rows(card("a")), false, 999_000);
    const off = sync.attach(() => {});
    await settle();
    sync.copy.shownAll(sync.copy.mapCards(), [card("a", { start_time: "12:00" })], Date.now());
    s.rows = rows(card("a", { start_time: "12:30" })); s.mark = "12:30";
    await sync.refresh();
    expect(at("a")).toBe("12:00"); // still held for the edit made here
    await vi.advanceTimersByTimeAsync(LOOK_MS);
    expect(at("a")).toBe("12:30");
    const asked = s.asked;
    await vi.advanceTimersByTimeAsync(LOOK_MS * 2);
    expect(s.asked).toBe(asked);
    off();
  });

  it("a stop changed here and taken off by someone else goes", async () => {
    s.rows = rows(card("a"), card("b"));
    const sync = seedMap(s.rows as never, false, 999_000);
    const off = sync.attach(() => {});
    await settle();
    sync.copy.shownAll(sync.copy.mapCards(), [card("a", { start_time: "12:00" }), sync.copy.mapCards()[1]], Date.now());
    s.rows = rows(card("b")); s.mark = "10:00";
    await sync.refresh();
    expect(at("a")).toBe("12:00");
    await vi.advanceTimersByTimeAsync(LOOK_MS);
    expect(at("a")).toBeUndefined();
    off();
  });

  it("the map's page is the whole trip; the week's is not", () => {
    seedWeek(rows(card("a")), false, 999_000);
    expect(wholeHere("t")).toBeUndefined();
    seedMap(rows(card("a")), false, 999_000);
    expect(wholeHere("t")).toBeDefined();
  });

  it("an edit made here is kept on the phone, with who may change it", async () => {
    const sync = seedMap(rows(card("a")), false, 999_000);
    const off = sync.attach(() => {});
    await settle(); await vi.advanceTimersByTimeAsync(600); s.saved = [];
    sync.copy.shownAll(sync.copy.mapCards(), [card("a", { start_time: "12:00" })], Date.now()); sync.save();
    await vi.advanceTimersByTimeAsync(600);
    expect(s.saved[0]).toMatchObject(["me", "t", { readOnly: false, cards: [{ start_time: "12:00" }] }]);
    off();
  });

  it("a guest reads; a guest let in to edit can edit from the next answer", async () => {
    s.rows = { ...rows(card("a")), trip: { ...trip, user_id: "isha" } };
    const sync = seedMap(s.rows as never, true, 999_000);
    const off = sync.attach(() => {});
    s.role = "guest"; await settle();
    expect(sync.readOnly).toBe(true);
    s.role = "cohost"; await sync.refresh();
    expect(sync.readOnly).toBe(false);
    off();
  });

  it("no longer shared: off the phone, and the screen is told", async () => {
    const gone = vi.fn(); s.rows = "gone";
    const off = seedMap(rows(card("a")), false, 999_000).attach(gone);
    await settle();
    expect(gone).toHaveBeenCalled();
    expect(s.forgot).toEqual(["t"]);
    expect(tripHere("t")).toBeUndefined();
    off();
  });

  it("wakes the kept trips, except one saved before the phone knew who may edit it", async () => {
    s.all = [{ ...rows(card("a")), at: 5, readOnly: true }, { ...rows(card("a")), trip: { ...trip, id: "old" }, at: 5 }];
    await wakeTrips();
    expect(wholeHere("t")!.readOnly).toBe(true);
    expect(tripHere("old")).toBeUndefined();
  });

  it("the admin view keeps and wakes nothing", async () => {
    document.cookie = "roam_admin_trip=66fbb62d-ab1b-4bd4-a6aa-df4ffd3b80cf";
    s.all = [{ ...rows(card("a")), at: 5, readOnly: true }];
    await wakeTrips();
    expect(tripHere("t")).toBeUndefined();
    const off = seedMap(rows(card("a")), false, 999_000).attach(() => {});
    await settle(); await vi.advanceTimersByTimeAsync(600);
    expect(s.saved).toEqual([]);
    off();
  });

  it("the admin view may still edit after the trip is asked for again", async () => {
    document.cookie = "roam_admin_trip=66fbb62d-ab1b-4bd4-a6aa-df4ffd3b80cf";
    s.rows = { ...rows(card("a")), trip: { ...trip, user_id: "a-tester" } };
    const sync = seedMap(s.rows as never, false, 999_000);
    const off = sync.attach(() => {});
    await settle(); await sync.refresh();
    expect(sync.readOnly).toBe(false);
    off();
  });

  it("signing out leaves nothing, and another person signing in never sees the last one's trips", async () => {
    seedMap(rows(card("a")), false, 999_000);
    await forgetEverything();
    expect(tripHere("t")).toBeUndefined();
    expect(s.forgot).toEqual(["all"]);
    const off = seedMap(rows(card("a")), false, 999_000).attach(() => {}); await settle(); off();
    s.user = "someone-else";
    await wakeTrips();
    expect(tripHere("t")).toBeUndefined();
  });
});
