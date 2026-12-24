import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { ADMIN_USER_IDS } from "@/lib/adminView";

const s = vi.hoisted(() => ({ user: null as string | null, calls: [] as unknown[][], fail: "", blocked: false, had: [] as { user_id: string; step: string }[], email: "ana@example.com" as string | undefined, mail: true, old: false, kept: [] as unknown[] }));
vi.mock("@/lib/api/guard", () => ({ requireUser: async () => ({ user: { id: s.user }, supabase: {} }) }));
vi.mock("@/lib/invites/send", async (o) => ({ ...(await o<typeof import("@/lib/invites/send")>()), sendInviteMail: async (_k: string, m: { to: string[] }) => { s.calls.push(["mail", m.to[0]]); return s.mail ? { ok: true } : { ok: false, status: 422, detail: "x" }; } }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({
  auth: { admin: { getUserById: async () => ({ data: { user: { email: s.email } }, error: null }) } },
  from: (t: string) => {
    const q: Record<string, unknown> = {}; for (const k of ["select", "in", "not", "gte"]) q[k] = () => q;
    q.then = (f: (v: unknown) => unknown) => Promise.resolve({ data: t === "admin_people" ? (s.blocked ? [{ user_id: "x" }] : []) : s.had, error: s.fail === "read" ? {} : null }).then(f);
    q.insert = async (v: { status: string; channel: string; wording?: string | null }) => { if (s.old && "wording" in v) return { error: { code: "PGRST204" } }; s.kept.push(v.wording); s.calls.push(["insert", v.channel, v.status]); return { error: s.fail === "insert" ? {} : null }; };
    q.update = (v: { status: string }) => ({ eq: async () => { s.calls.push(["update", v.status]); return { error: null }; } });
    q.delete = () => ({ eq: async () => { s.calls.push(["delete"]); return { error: null }; } });
    return q;
  },
}) }));
import { POST } from "./route";

const ME = ADMIN_USER_IDS[0], THEM = "11111111-1111-4111-8111-111111111111";
const M = { id: "22222222-2222-4222-8222-222222222222", userId: THEM, tripId: null, step: "Sign in", subject: "Your Roam account", body: "Hi" };
const send = (o: object = {}) => POST(new Request("http://x", { method: "POST", body: JSON.stringify({ ...M, ...o }) }) as never);
beforeEach(() => { Object.assign(s, { user: ME, calls: [], fail: "", blocked: false, had: [], email: "ana@example.com", mail: true, old: false, kept: [] }); vi.stubEnv("RESEND_API_KEY", "k"); });
afterEach(() => vi.unstubAllEnvs());

describe("emailing someone from the admin", () => {
  it("goes to the address on their account, whatever the request says, and is saved", async () => {
    expect(await (await send({ to: "evil@example.com" })).json()).toEqual({ sent: [M.id] });
    expect(s.calls).toEqual([["insert", "email", "sending"], ["mail", "ana@example.com"], ["update", "sent"]]);
  });
  it("sends nothing for a stranger, a blank, a made-up step, or with no key", async () => {
    s.user = THEM; expect((await send()).status).toBe(404); s.user = ME;
    for (const bad of [{ body: " " }, { subject: "" }, { step: "Hello" }, { userId: "x" }]) expect((await send(bad)).status).toBe(400);
    vi.stubEnv("RESEND_API_KEY", ""); expect((await send()).status).toBe(503);
    expect(s.calls).toEqual([]);
  });
  it("reaches nobody blocked, nobody twice, and nobody without an address", async () => {
    s.blocked = true; expect((await send()).status).toBe(409); s.blocked = false;
    s.had = [{ user_id: THEM, step: "Sign in" }]; expect((await send()).status).toBe(409); s.had = [];
    s.email = undefined; expect((await send()).status).toBe(409);
    s.fail = "read"; expect((await send()).status).toBe(503);
    s.fail = "insert"; s.email = "a@b.co"; expect((await send()).status).toBe(503);
    expect(s.calls.filter((c) => c[0] === "mail")).toEqual([]);
  });
  it("never says sent when it didn't go, and can be tried again", async () => {
    s.mail = false; expect((await send()).status).toBe(502);
    expect(s.calls[s.calls.length - 1]).toEqual(["delete"]);
  });
  it("keeps which wording it was, and sends once before the database can", async () => {
    await send({ wording: "B" }); expect(s.kept).toEqual(["B"]);
    Object.assign(s, { old: true, calls: [], kept: [] });
    expect((await send({ wording: "B" })).status).toBe(200);
    expect([s.kept, s.calls.filter((c) => c[0] === "mail").length]).toEqual([[undefined], 1]);
  });
  it("lets Brennan email himself a test", async () => { expect((await send({ userId: ME, step: "Note" })).status).toBe(200); });
});
