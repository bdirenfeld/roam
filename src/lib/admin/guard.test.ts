import { describe, it, expect, vi, beforeEach } from "vitest";
import { ADMIN_USER_IDS } from "@/lib/adminView";

const s = vi.hoisted(() => ({ user: null as string | null, calls: [] as unknown[][], fail: false, blocked: [] as string[], had: [] as { user_id: string; step: string }[] }));
vi.mock("@/lib/api/guard", async () => {
  const { NextResponse } = await import("next/server");
  return { requireUser: async () => (s.user ? { user: { id: s.user }, supabase: {} } : { response: NextResponse.json({}, { status: 401 }) }) };
});
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => {
  const read = (t: string): Record<string, unknown> => { const q: Record<string, unknown> = {}; for (const k of ["select", "in", "not", "gte"]) q[k] = () => q; q.then = (f: (v: unknown) => unknown) => Promise.resolve({ data: t === "admin_people" ? s.blocked.map((user_id) => ({ user_id })) : s.had, error: s.fail ? { message: "x" } : null }).then(f); return q; };
  const done = () => Promise.resolve({ data: [], error: s.fail ? { message: "x" } : null });
  const chain = (t: string, op: string): Record<string, unknown> => ({ eq: (...a: unknown[]) => { s.calls.push([t, op, "eq", ...a]); return chain(t, op); }, then: (f: (v: unknown) => unknown) => done().then(f) });
  return { from: (t: string) => ({ select: () => read(t), upsert: (v: unknown) => { s.calls.push([t, "upsert", v]); return done(); }, delete: () => chain(t, "delete") }), auth: { admin: { updateUserById: (...a: unknown[]) => { s.calls.push(["ban", ...a]); return done(); } } } };
} }));
import { requireAdmin } from "./guard";
import { POST as person } from "@/app/api/admin/person/route";
import { POST as message } from "@/app/api/admin/message/route";
import { POST as cost } from "@/app/api/admin/cost/route";
import { GET as trip } from "@/app/api/admin/trip/[tripId]/route";

const ME = ADMIN_USER_IDS[0], THEM = "11111111-1111-4111-8111-111111111111";
const req = (b: unknown) => new Request("http://x", { method: "POST", body: JSON.stringify(b) }) as never;
beforeEach(() => { s.user = ME; s.calls = []; s.fail = false; s.blocked = []; s.had = []; });

describe("the admin routes", () => {
  it("are a 404 for anyone else and touch nothing", async () => {
    s.user = THEM;
    expect("response" in (await requireAdmin())).toBe(true);
    const got = [await person(req({ id: THEM, action: "block" })), await cost(req({ month: "2026-12", what: "x", amount: 1 })), await trip(req({}), { params: Promise.resolve({ tripId: THEM }) })];
    expect(got.map((r) => r.status)).toEqual([404, 404, 404]);
    s.user = null;
    expect((await person(req({ id: THEM, action: "block" }))).status).toBe(401);
    expect(s.calls).toEqual([]);
  });
  it("block ends sign-in and the connected AI, then records it", async () => {
    expect((await person(req({ id: THEM, action: "block" }))).status).toBe(200);
    expect(s.calls[0]).toEqual(["ban", THEM, { ban_duration: "876000h" }]);
    expect(s.calls[1]).toEqual(["mcp_tokens", "delete", "eq", "user_id", THEM]);
    expect(s.calls[2]).toMatchObject(["admin_people", "upsert", { user_id: THEM, blocked_at: expect.any(String) }]);
    s.calls = [];
    await person(req({ id: THEM, action: "unblock" }));
    expect(s.calls).toMatchObject([["ban", THEM, { ban_duration: "none" }], ["admin_people", "upsert", { blocked_at: null }]]);
  });
  it("never blocks Brennan, and never says saved when it wasn't", async () => {
    expect((await person(req({ id: ME, action: "block" }))).status).toBe(404);
    expect(s.calls).toEqual([]);
    s.fail = true;
    expect((await person(req({ id: THEM, action: "block" }))).status).toBe(503);
    expect((await person(req({ id: THEM, action: "note", value: "hi" }))).status).toBe(503);
  });
  it("changes only what was asked", async () => {
    await person(req({ id: THEM, action: "note", value: "  " }));
    expect(s.calls[0][2]).toEqual({ user_id: THEM, note: null, updated_at: expect.any(String) });
    expect((await person(req({ id: THEM, action: "skip", value: "Nonsense" }))).status).toBe(404);
    expect((await person(req({ id: THEM, action: "delete" }))).status).toBe(404);
  });
  describe("sending a message", () => {
    const M = { id: "22222222-2222-4222-8222-222222222222", userId: THEM, tripId: null, step: "First trip", body: "Hi Ana, pick a place: https://planwithroam.com/trips/new" };
    it("saves the words without the link, as a button", async () => {
      expect(await (await message(req({ messages: [M] }))).json()).toEqual({ sent: [M.id] });
      expect(s.calls[0]).toMatchObject(["admin_messages", "upsert", [{ user_id: THEM, channel: "app", body: "Hi Ana, pick a place.", link: "/trips/new", button: "Plan a journey", status: "sent" }]]);
    });
    it("reaches nobody blocked, and nobody twice about the same thing", async () => {
      s.blocked = [THEM];
      expect((await message(req({ messages: [M] }))).status).toBe(409);
      s.blocked = []; s.had = [{ user_id: THEM, step: "First trip" }];
      expect((await message(req({ messages: [M] }))).status).toBe(409);
      expect(s.calls).toEqual([]);
      expect(await (await message(req({ messages: [{ ...M, step: "Note" }] }))).json()).toEqual({ sent: [M.id] });
    });
    it("is refused for anyone else, for Brennan, for no words and for a made-up step; a failure is not a send", async () => {
      expect((await message(req({ messages: [] }))).status).toBe(400);
      expect((await message(req({ messages: [{ ...M, userId: ME }] }))).status).toBe(400);
      expect((await message(req({ messages: [M, { ...M, body: " " }] }))).status).toBe(400);
      expect((await message(req({ messages: [{ ...M, step: "Hello" }] }))).status).toBe(400);
      s.fail = true; expect((await message(req({ messages: [M] }))).status).toBe(503);
      s.fail = false; s.user = THEM; expect((await message(req({ messages: [M] }))).status).toBe(404);
      expect(s.calls).toEqual([]);
    });
  });
  it("takes a bill in cents, and 0 removes it", async () => {
    expect((await cost(req({ month: "2026-13", what: "x", amount: 100 }))).status).toBe(400);
    expect((await cost(req({ month: "2026-12", what: "Hosting", amount: 1.5 }))).status).toBe(400);
    await cost(req({ month: "2026-12", what: " Hosting ", amount: 2800 }));
    expect(s.calls[0]).toEqual(["admin_costs", "upsert", { month: "2026-12-01", what: "Hosting", amount: 2800, currency: "cad" }]);
    await cost(req({ month: "2026-12", what: "Hosting", amount: 0 }));
    expect(s.calls.slice(1)).toEqual([["admin_costs", "delete", "eq", "month", "2026-12-01"], ["admin_costs", "delete", "eq", "what", "Hosting"]]);
  });
});
