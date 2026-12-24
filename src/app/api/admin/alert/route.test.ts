import { beforeEach, describe, expect, it, vi } from "vitest";
import { ADMIN_USER_IDS } from "@/lib/adminView";

const s = vi.hoisted(() => ({ user: "", open: true, fail: "", calls: [] as string[] }));
vi.mock("@/lib/api/guard", () => ({ requireUser: async () => ({ user: { id: s.user }, supabase: {} }) }));
vi.mock("@/lib/invites/send", async (o) => ({ ...(await o<typeof import("@/lib/invites/send")>()), sendInviteMail: async () => { s.calls.push("mail"); return s.fail === "mail" ? { ok: false, status: 422, detail: "x" } : { ok: true }; } }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({
  auth: { admin: { getUserById: async () => ({ data: { user: { email: "ana@example.com" } }, error: null }) } },
  from: (t: string) => {
    const q: Record<string, unknown> = {}; let out: unknown[] = [];
    for (const k of ["select", "in", "not", "gte", "limit", "eq", "delete"]) q[k] = () => q;
    q.update = (v: { status: string }) => { if (t === "trip_alerts") { const took = v.status !== "sent" || s.open; if (took) { s.calls.push(`alert ${v.status}`); s.open = v.status === "open"; out = [{ id: "x" }]; } } return q; };
    q.upsert = q.insert = async () => { s.calls.push("saved"); return { error: s.fail === "save" ? {} : null }; };
    q.then = (f: (v: unknown) => unknown) => Promise.resolve({ data: out, error: null }).then(f);
    return q;
  },
}) }));
import { POST as skip } from "./route";
import { POST as message } from "../message/route";
import { POST as email } from "../email/route";

const U = "11111111-1111-4111-8111-111111111111", A = "44444444-4444-4444-8444-444444444444", ID = "22222222-2222-4222-8222-222222222222";
const req = (o: object) => new Request("http://x", { method: "POST", body: JSON.stringify(o) }) as never;
const m = { id: ID, userId: U, tripId: null, step: "Note", body: "Hi", alertId: A };
beforeEach(() => { Object.assign(s, { user: ADMIN_USER_IDS[0], open: true, fail: "", calls: [] }); vi.stubEnv("RESEND_API_KEY", "k"); });

describe("a travel warning, approved or not", () => {
  it("in Roam: taken first, saved once, and a second tap sends nothing", async () => {
    expect((await message(req({ messages: [m] }))).status).toBe(200);
    expect((await message(req({ messages: [m] }))).status).toBe(409);
    expect(s.calls).toEqual(["alert sent", "saved"]);
  });
  it("by email the same, and it waits again when the email didn't go", async () => {
    s.fail = "mail";
    expect((await email(req({ ...m, subject: "Hi" }))).status).toBe(502);
    expect(s.calls).toEqual(["alert sent", "saved", "mail", "alert open"]);
    s.fail = ""; s.calls = [];
    expect((await email(req({ ...m, subject: "Hi" }))).status).toBe(200);
    expect((await email(req({ ...m, subject: "Hi" }))).status).toBe(409);
    expect(s.calls).toEqual(["alert sent", "saved", "mail"]);
  });
  it("waits again when the message couldn't be saved", async () => {
    s.fail = "save"; expect((await message(req({ messages: [m] }))).status).toBe(503);
    expect(s.calls).toEqual(["alert sent", "saved", "alert open"]);
  });
  it("is one at a time, and only as his own words", async () => {
    for (const messages of [[{ ...m, step: "Plan" }], [m, { ...m, id: A }], [{ ...m, alertId: "x" }]]) expect((await message(req({ messages }))).status).toBe(400);
    expect((await email(req({ ...m, subject: "Hi", step: "Plan" }))).status).toBe(400);
    expect(s.calls).toEqual([]);
  });
  it("Not now is Brennan's alone, and sends nothing", async () => {
    s.user = U; expect((await skip(req({ id: A }))).status).toBe(404); s.user = ADMIN_USER_IDS[0];
    expect((await skip(req({ id: "x" }))).status).toBe(400);
    expect(s.calls).toEqual([]);
    expect((await skip(req({ id: A }))).status).toBe(200);
    expect(s.calls).toEqual(["alert skipped"]);
  });
});
