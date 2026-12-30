import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ADMIN_USER_IDS } from "@/lib/adminView";
import { fake, fakeDb, writes, type FakeDb } from "@/components/admin/fakeDb";
import { person, snap, trip } from "@/components/admin/fixture";

const mail = vi.hoisted(() => ({ to: [] as string[] }));
vi.mock("@/lib/invites/send", async (o) => ({ ...(await o<typeof import("@/lib/invites/send")>()), sendInviteMail: async (_k: string, m: { to: string[] }) => { mail.to.push(m.to[0]); return { ok: true }; } }));
vi.mock("./mailbox", () => ({ readMailbox: async () => [] }));
import { autoList, kindOf, runAutopilot } from "./autopilot";
import { decide } from "./decide";
import { loadAdmin } from "./load";
import { IGNORED, buildModel, inList, nextStep, numbers, ready, stateOf, type SnapPerson } from "./model";
import { sendEmail, sendNotes } from "./send";
import { approvable, waysTo } from "./shown";

const T = "2026-12-24", ME = ADMIN_USER_IDS[0], A = "11111111-1111-4111-8111-111111111111", B = "33333333-3333-4333-8333-333333333333";
// Both made a trip in November, planned one day of five, leave in January and haven't been back for weeks: stuck at Plan.
const stuck = (id: string, name: string, o: Partial<SnapPerson> = {}) => person({ id, name, email: `${name.toLowerCase()}@example.com`, joined: "2026-11-01", active: ["2026-11-02"], ...o });
const plan = (id: string, owner: string) => trip({ id, owner, title: `Trip of ${owner.slice(0, 2)}`, start: "2027-01-10", end: "2027-01-14", made: "2026-11-02", days: 5, filled: 1, worked: ["2026-11-02"] });
const world = (o: Partial<SnapPerson> = {}) => snap([person({ id: ME, name: "Owner" }), stuck(A, "Ana", o), stuck(B, "Bo")], [plan("a2222222-2222-4222-8222-222222222222", A), plan("b2222222-2222-4222-8222-222222222222", B)]);
const model = (o: Partial<SnapPerson> = {}) => buildModel(world(o), T, ADMIN_USER_IDS);

describe("an ignored person (30 Dec 2026)", () => {
  it("without the flag both are stuck with a message ready: the test would pass for the wrong reason otherwise", () => {
    const m = model(), a = m.byId.get(A)!;
    expect([a.why, ready(a, T), kindOf(a, T)]).toEqual(["Plan", true, "Stuck"]);
    expect(Object.values(autoList(m, () => "x")).flat().map((x) => x.userId).sort()).toEqual([A, B]);
  });
  it("is stuck nowhere, has no message, and is on the Ignored list and no other", () => {
    const m = model({ ignored: "2026-12-20T00:00:00Z", ignoreReason: "test account" }), a = m.byId.get(A)!;
    expect([a.why, nextStep(a, T), ready(a, T), waysTo(a)]).toEqual(["Ignored", null, false, []]);
    expect(stateOf(a)).toEqual({ text: "Ignored: test account", act: false });
    expect(["Everyone", "Plan", "New sign-ups", "Paying", IGNORED].filter((l) => inList(a, l, T))).toEqual([IGNORED]);
    expect(inList(m.byId.get(B)!, IGNORED, T)).toBe(false);
    expect(approvable(m.people, "Plan", T).map((p) => p.id)).toEqual([B]);
  });
  it("counts in no sign-up or usage number, and Autopilot never picks them", () => {
    const m = model({ ignored: "2026-12-20T00:00:00Z" }), n = numbers(m, "2026-11", "Everyone");
    expect([n.joined.map((p) => p.id), n.used.map((p) => p.id)]).toEqual([[B], [B]]);
    expect(kindOf(m.byId.get(A)!, T)).toBe("Not a customer");
    expect(Object.values(autoList(m, () => "x")).flat().map((x) => x.userId)).toEqual([B]);
  });
  it("someone who wrote in Help while ignored isn't waiting on the owner", () => {
    const s = world({ ignored: "2026-12-20T00:00:00Z" }); s.replies = [{ user: A, trip: null, body: "hi", at: "2026-12-22T00:00:00Z" }, { user: B, trip: null, body: "hi", at: "2026-12-22T00:00:00Z" }];
    const m = buildModel(s, T, ADMIN_USER_IDS);
    expect([m.byId.get(A)!.wrote, m.byId.get(B)!.wrote]).toEqual([false, true]);
  });
});

describe("ignoring in the database", () => {
  let s: FakeDb;
  const note = (userId: string, o: object = {}) => ({ id: userId.replace(/^./, "2"), userId, tripId: null, step: "Plan", subject: "Rome", body: "Hi", ...o });
  beforeEach(() => { s = fake({ emails: { [A]: "ana@example.com", [B]: "bo@example.com" } }); mail.to = []; vi.stubEnv("RESEND_API_KEY", "k"); vi.useFakeTimers({ now: new Date(`${T}T17:00:00Z`), toFake: ["Date"] }); });
  afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });

  it("ignore saves when and why and leaves the note alone; unignore clears both; never the owner's own account", async () => {
    expect(await decide(fakeDb(s), A, "ignore", "  test account  ")).toEqual({ saved: true });
    expect(writes(s)).toEqual([["upsert", "admin_people", expect.objectContaining({ user_id: A, ignored_at: expect.any(String), ignore_reason: "test account" })]]);
    expect(Object.keys(writes(s)[0][2] as object)).not.toContain("note");
    await decide(fakeDb(s), A, "ignore");
    expect(writes(s)[1][2]).toMatchObject({ ignore_reason: null });
    await decide(fakeDb(s), A, "unignore");
    expect(writes(s)[2][2]).toMatchObject({ ignored_at: null, ignore_reason: null });
    expect(await decide(fakeDb(s), ME, "ignore")).toMatchObject({ status: 404 });
  });
  it("the admin reads it onto the person", async () => {
    s.snapshot = world(); s.tables.admin_people = [{ user_id: A, ignored_at: "2026-12-20T00:00:00Z", ignore_reason: "family" }];
    const all = (await loadAdmin(fakeDb(s)))!, got = all.snapshot.people.map((p) => [p.id, p.ignored ?? null, p.ignoreReason ?? null]);
    expect(got).toEqual([[ME, null, null], [A, "2026-12-20T00:00:00Z", "family"], [B, null, null]]);
  });
  it("nothing is sent to them: left out of a list, refused alone, by email too, his own words included", async () => {
    s.tables.admin_people = [{ user_id: A, ignored_at: "2026-12-20T00:00:00Z" }];
    expect(await sendNotes(fakeDb(s), [note(A), note(B)], "app")).toEqual({ sent: [note(B).id] });
    expect(await sendNotes(fakeDb(s), [note(A)], "app")).toMatchObject({ status: 409, error: "They're ignored. Stop ignoring them first." });
    expect(await sendNotes(fakeDb(s), [note(A, { step: "Note" })], "app")).toMatchObject({ status: 409 });
    expect(await sendEmail(fakeDb(s), ME, note(A))).toMatchObject({ status: 409, error: "They're ignored. Stop ignoring them first." });
    expect(mail.to).toEqual([]);
    expect((s.tables.admin_messages ?? []).map((r) => r.user_id)).toEqual([B]);
  });
  it("a whole Autopilot run writes to the other person only", async () => {
    s.snapshot = world(); s.tables.admin_people = [{ user_id: A, ignored_at: "2026-12-20T00:00:00Z" }]; s.tables.admin_settings = [{ key: "autopilot", value: true }];
    const run = await runAutopilot(fakeDb(s));
    expect(run.on).toBe(true);
    expect((s.tables.admin_messages ?? []).map((r) => r.user_id)).toEqual([B]);
    expect(mail.to).toEqual(["bo@example.com"]);
  });
  it("stop ignoring, and they are stuck with a message ready again", async () => {
    s.snapshot = world(); s.tables.admin_people = [];
    const m = buildModel((await loadAdmin(fakeDb(s)))!.snapshot, T, ADMIN_USER_IDS);
    expect(approvable(m.people, "Plan", T).map((p) => p.id).sort()).toEqual([A, B]);
    expect(await sendNotes(fakeDb(s), [note(A)], "app")).toEqual({ sent: [note(A).id] });
  });
});
