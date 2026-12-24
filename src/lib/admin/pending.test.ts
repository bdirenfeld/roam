import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pendingNote, takeAiNote } from "./pending";

const ID = "11111111-1111-4111-8111-111111111111", TRIP = "22222222-2222-4222-8222-222222222222";
type Row = Record<string, unknown>;
let t: Record<string, Row[]>, asked: string[], broken: string | null;
/** The rows a query would return, with every filter it was given applied. */
function db() {
  const from = (name: string) => {
    let rows = t[name] ?? [], patch: Row | null = null;
    const done = () => { asked.push(name); if (patch) rows.forEach((r) => Object.assign(r, patch)); return { data: rows, error: broken === name ? { message: "down" } : null }; };
    const q: Record<string, unknown> = {
      select: () => q, order: () => q, limit: () => q, gt: (k: string, v: string) => { rows = rows.filter((r) => String(r[k]) > v); return q; },
      eq: (k: string, v: unknown) => { rows = rows.filter((r) => r[k] === v); return q; }, is: (k: string, v: unknown) => { rows = rows.filter((r) => (r[k] ?? null) === v); return q; },
      update: (p: Row) => { patch = p; return q; }, maybeSingle: async () => { const d = done(); return { ...d, data: d.data[0] ?? null }; },
      then: (f: (v: unknown) => unknown) => Promise.resolve(done()).then(f),
    };
    return q;
  };
  return { from } as unknown as Parameters<typeof pendingNote>[0];
}
beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-24T17:00:00Z") }); asked = []; broken = null;
  t = {
    admin_messages: [{ id: ID, user_id: "me", trip_id: TRIP, step: "Plan", channel: "ai", body: "14 days to Rome. https://planwithroam.com/trips/new", button: null, link: null, created_at: "2026-12-23T17:00:00Z", read_at: null }],
    trips: [{ id: TRIP, user_id: "me", title: "Rome", start_date: "2027-01-06", end_date: "2027-01-09", created_at: "2026-12-01T00:00:00Z" }], cards: [], trip_members: [],
  };
});
afterEach(() => { vi.useRealTimers(); });

describe("a message through the AI someone connected", () => {
  it("is handed over once, with today's countdown and its link", async () => {
    expect(await takeAiNote(db(), "me")).toBe("13 days to Rome. https://planwithroam.com/trips/new");
    expect(await takeAiNote(db(), "me")).toBeNull();
  });
  it("goes to nobody else, and never shows inside Roam as well", async () => {
    expect(await takeAiNote(db(), "you")).toBeNull();
    expect(await pendingNote(db(), "me", "app")).toBeNull();
  });
  it("waits, unread, while they are away, once they've carried on, or when Roam can't be sure", async () => {
    t.trip_members = [{ user_id: "me", trips: { start_date: "2026-12-20", end_date: "2026-12-28" } }];
    expect(await takeAiNote(db(), "me")).toBeNull();
    t.trip_members = []; t.cards = [{ id: "c", trip_id: TRIP, created_at: "2026-12-24T01:00:00Z" }];
    expect(await takeAiNote(db(), "me")).toBeNull();
    t.cards = []; broken = "trips";
    expect(await takeAiNote(db(), "me")).toBeNull();
    expect(t.admin_messages[0].read_at).toBeNull();
  });
  it("reads nothing else when there is no message, and never breaks their request", async () => {
    t.admin_messages = [];
    expect(await takeAiNote(db(), "me")).toBeNull();
    expect(asked).toEqual(["admin_messages"]);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await takeAiNote({ from: () => { throw new Error("down"); } } as unknown as Parameters<typeof takeAiNote>[0], "me")).toBeNull();
    log.mockRestore();
  });
});
