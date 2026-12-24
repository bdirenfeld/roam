import { describe, it, expect, vi, beforeEach } from "vitest";
import { ADMIN_USER_IDS } from "@/lib/adminView";

const s = vi.hoisted(() => ({ user: "", linked: [] as string[], fail: "", saved: [] as Record<string, unknown>[], old: false }));
vi.mock("@/lib/api/guard", () => ({ requireUser: async () => ({ user: { id: s.user }, supabase: {} }) }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ from: (t: string) => {
  const q: Record<string, unknown> = {}; for (const k of ["select", "in", "not", "gte", "limit"]) q[k] = () => q;
  q.then = (f: (v: unknown) => unknown) => Promise.resolve({ data: t === "mcp_tokens" ? s.linked.map((user_id) => ({ user_id })) : [], error: s.fail === t ? {} : null }).then(f);
  q.upsert = async (v: Record<string, unknown>[]) => { if (s.old && "wording" in v[0]) return { error: { code: "PGRST204" } }; s.saved.push(...v); return { error: null }; };
  return q;
} }) }));
import { POST } from "./route";

const A = "11111111-1111-4111-8111-111111111111", B = "33333333-3333-4333-8333-333333333333", TEXT = "13 days to Rome: https://planwithroam.com/trips/new";
const m = (userId: string) => ({ id: userId.replace(/^./, "2"), userId, tripId: null, step: "Plan", body: TEXT });
const send = (o: object) => POST(new Request("http://x", { method: "POST", body: JSON.stringify(o) }) as never);
beforeEach(() => { Object.assign(s, { user: ADMIN_USER_IDS[0], linked: [], fail: "", saved: [], old: false }); });

describe("a message from the admin, inside Roam or through their AI", () => {
  it("inside Roam the link is a button; their AI gets the words with the link in them", async () => {
    s.linked = [A];
    expect((await send({ messages: [m(A)] })).status).toBe(200);
    expect((await send({ messages: [m(A)], by: "ai" })).status).toBe(200);
    expect(s.saved).toMatchObject([{ channel: "app", body: "13 days to Rome.", button: "Plan a journey", link: "/trips/new" }, { channel: "ai", body: TEXT, button: null, link: "/trips/new" }]);
  });
  it("through AI, nothing is saved unless everyone on the list has connected one", async () => {
    s.linked = [A];
    expect((await send({ messages: [m(A), m(B)], by: "ai" })).status).toBe(409);
    s.fail = "mcp_tokens"; expect((await send({ messages: [m(A)], by: "ai" })).status).toBe(503);
    expect(s.saved).toEqual([]);
  });
  it("keeps which wording it was, and still sends before the database can", async () => {
    await send({ messages: [{ ...m(A), wording: "B" }] }); await send({ messages: [{ ...m(A), wording: "Z" }] });
    expect(s.saved.map((x) => x.wording)).toEqual(["B", null]);
    Object.assign(s, { old: true, saved: [] });
    expect((await send({ messages: [{ ...m(A), wording: "B" }] })).status).toBe(200);
    expect(s.saved).toHaveLength(1); expect(s.saved[0]).not.toHaveProperty("wording");
  });
  it("is Brennan's alone", async () => {
    s.user = A; expect((await send({ messages: [m(B)] })).status).toBe(404);
    expect(s.saved).toEqual([]);
  });
});
