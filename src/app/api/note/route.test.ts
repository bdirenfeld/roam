import { describe, it, expect, vi, beforeEach } from "vitest";

const ME = "11111111-1111-4111-8111-111111111111", TRIP = "33333333-3333-4333-8333-333333333333", ID = "22222222-2222-4222-8222-222222222222";
const s = vi.hoisted(() => ({ user: null as string | null, tables: {} as Record<string, { data: unknown; error: unknown }>, asked: [] as { t: string; eq: Record<string, unknown>; update?: unknown }[] }));
vi.mock("@/lib/api/guard", () => ({ requireUser: async () => (s.user ? { user: { id: s.user } } : { response: new Response("{}", { status: 401 }) }) }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (t: string) => {
      const call: (typeof s.asked)[number] = { t, eq: {} }; s.asked.push(call);
      const q: Record<string, unknown> = {};
      for (const k of ["select", "is", "gt", "order", "limit", "maybeSingle"]) q[k] = () => q;
      q.eq = (c: string, v: unknown) => { call.eq[c] = v; return q; };
      q.update = (v: unknown) => { call.update = v; return q; };
      q.then = (f: (v: unknown) => unknown) => Promise.resolve(s.tables[t] ?? { data: null, error: null }).then(f);
      return q;
    },
  }),
}));
import { GET, POST } from "./route";
import type { NextRequest } from "next/server";

const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString();
const post = (body: unknown) => POST(new Request("http://x/api/note", { method: "POST", body: JSON.stringify(body) }) as unknown as NextRequest);
beforeEach(() => {
  s.user = ME; s.asked = [];
  s.tables = {
    admin_messages: { data: { id: ID, trip_id: TRIP, step: "Plan", body: "Two days are open.", button: "Plan my trip", link: `/trips/${TRIP}/map?plan=1`, created_at: day(-1) }, error: null },
    trips: { data: [{ id: TRIP, title: "Tuscany", start_date: day(20).slice(0, 10), end_date: day(30).slice(0, 10), created_at: day(-60) }], error: null },
    cards: { data: [], error: null },
    trip_members: { data: [], error: null },
  };
});

describe("a person's message", () => {
  it("is theirs only", async () => {
    expect((await (await GET()).json()).note).toMatchObject({ id: ID, body: "Two days are open." });
    expect(s.asked.filter((c) => c.t !== "cards").every((c) => c.eq.user_id === ME)).toBe(true);
    s.user = null; expect((await GET()).status).toBe(401);
  });
  it("waits when they carried on, or when it can't tell", async () => {
    s.tables.cards = { data: [{ id: "c" }], error: null }; expect((await (await GET()).json()).note).toBeNull();
    s.tables.cards = { data: null, error: { message: "x" } }; expect((await (await GET()).json()).note).toBeNull();
    s.tables.admin_messages = { data: null, error: null }; expect((await (await GET()).json()).note).toBeNull();
  });
  it("waits while they are a guest on a trip under way", async () => {
    s.tables.trip_members = { data: [{ trips: { start_date: day(-3).slice(0, 10), end_date: day(3).slice(0, 10) } }], error: null };
    expect((await (await GET()).json()).note).toBeNull();
  });
  it("is closed for them alone", async () => {
    expect((await post({ id: ID })).status).toBe(200);
    expect(s.asked).toMatchObject([{ t: "admin_messages", eq: { user_id: ME } }]);
    expect((await post({ id: "x" })).status).toBe(404);
    s.tables.admin_messages = { data: null, error: { message: "x" } }; expect((await post({ id: ID })).status).toBe(503);
  });
});
