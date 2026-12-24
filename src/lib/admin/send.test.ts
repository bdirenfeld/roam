import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ADMIN_USER_IDS } from "@/lib/adminView";
import { fake, fakeDb, writes, type FakeDb } from "@/components/admin/fakeDb";

const mail = vi.hoisted(() => ({ to: [] as string[] }));
vi.mock("@/lib/invites/send", async (o) => ({ ...(await o<typeof import("@/lib/invites/send")>()), sendInviteMail: async (_k: string, m: { to: string[] }) => { mail.to.push(m.to[0]); return { ok: true }; } }));
import { sendEmail, sendNotes } from "./send";

const A = "11111111-1111-4111-8111-111111111111", B = "33333333-3333-4333-8333-333333333333", ME = ADMIN_USER_IDS[0];
const m = (userId: string, o: object = {}) => ({ id: userId.replace(/^./, "2"), userId, tripId: null, step: "Plan", subject: "Rome", body: "Hi", ...o });
let s: FakeDb;
beforeEach(() => { s = fake({ emails: { [A]: "ana@example.com" } }); mail.to = []; vi.stubEnv("RESEND_API_KEY", "k"); });
afterEach(() => vi.unstubAllEnvs());

// The rest of the rules are tested through the routes (api/admin/message, api/admin/email, lib/admin/guard.test).
describe("sending what was approved", () => {
  it("leaves out the blocked and the already messaged, and says who it reached", async () => {
    s.tables.admin_people = [{ user_id: B, blocked_at: "2026-12-01" }];
    expect(await sendNotes(fakeDb(s), [m(A), m(B)], "app")).toEqual({ sent: [m(A).id] });
    s.tables.admin_messages = [{ user_id: A, step: "Plan", created_at: new Date().toISOString() }];
    expect(await sendNotes(fakeDb(s), [m(A)], "app")).toMatchObject({ status: 409 });
  });
  it("sends 200 at most, and never to the admin's own inbox by mistake", async () => {
    expect(await sendNotes(fakeDb(s), Array.from({ length: 201 }, () => m(A)), "app")).toMatchObject({ status: 400 });
    expect(await sendNotes(fakeDb(s), [m(ME)], "app")).toMatchObject({ status: 400 });
    expect(writes(s)).toEqual([]);
  });
  it("emails the address on the account", async () => {
    expect(await sendEmail(fakeDb(s), ME, m(A))).toEqual({ sent: [m(A).id] });
    expect(mail.to).toEqual(["ana@example.com"]);
  });
});
