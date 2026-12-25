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
  it("sends a step once: a year later is still no, another trip or another step is yes", async () => {
    const T1 = "44444444-4444-4444-8444-444444444444", T2 = "55555555-5555-4555-8555-555555555555";
    s.tables.admin_messages = [{ user_id: A, step: "Plan", trip_id: T1, created_at: "2025-12-01T00:00:00Z" }, { user_id: A, step: "First trip", trip_id: T1, created_at: "2025-11-01T00:00:00Z" }];
    expect(await sendNotes(fakeDb(s), [m(A, { tripId: T1 })], "app")).toMatchObject({ status: 409 });
    expect(await sendNotes(fakeDb(s), [m(A, { tripId: T2 })], "app")).toEqual({ sent: [m(A).id] });
    expect(await sendNotes(fakeDb(s), [m(A, { tripId: T2, step: "First trip" })], "app")).toMatchObject({ status: 409 });
    expect(await sendNotes(fakeDb(s), [m(A, { tripId: T2, step: "Next trip" })], "app")).toEqual({ sent: [m(A).id] });
    expect(await sendEmail(fakeDb(s), ME, m(A, { tripId: T1 }))).toMatchObject({ status: 409 });
  });
  it("never emails someone who asked for none, or when it can't tell", async () => {
    s.tables.admin_people = [{ user_id: A, no_email_at: "2026-12-20" }];
    expect(await sendEmail(fakeDb(s), ME, m(A))).toMatchObject({ status: 409, error: "They asked for no emails." });
    s.tables.admin_people = []; s.broken = ["admin_people"];
    expect(await sendEmail(fakeDb(s), ME, m(A))).toMatchObject({ status: 503 });
    expect(mail.to).toEqual([]);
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
