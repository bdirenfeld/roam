import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fake, fakeDb, writes } from "@/components/admin/fakeDb";
import { madeUp } from "@/components/admin/fixture";
import { ADMIN_USER_IDS } from "@/lib/adminView";
import { AWAY_DAYS, EMAILS_A_RUN, WAIT_DAYS, autoList, autoReady, autopilotLast, autopilotOn, autopilotStopped, bestWay, runAutopilot, setAutopilot } from "./autopilot";
import { sendEmail } from "./send";

// No email leaves a test: the one function that sends is stood in for.
vi.mock("./send", async (orig) => ({ ...(await orig<typeof import("./send")>()), sendEmail: vi.fn(async (_db: unknown, _me: string, m: { id?: unknown } | null) => ({ sent: [m!.id as string] })) }));
import { buildModel, ready, type Snapshot } from "./model";
import { daysBetween } from "./period";

const TODAY = "2026-12-24";
/** The made-up people with real-looking ids: what is sent is checked to be one. */
function snap(): Snapshot {
  const s = madeUp(300, TODAY), ids = new Map<string, string>();
  const u = (v: string) => ids.get(v) ?? (ids.set(v, `99999999-9999-4999-8999-${String(ids.size + 1).padStart(12, "0")}`), ids.get(v)!);
  for (const p of s.people) p.id = u(`p ${p.id}`);
  for (const t of s.trips) { t.id = u(`t ${t.id}`); t.owner = u(`p ${t.owner}`); }
  for (const g of s.guests) { g.user = u(`p ${g.user}`); g.trip = u(`t ${g.trip}`); }
  for (const x of s.sales) x.user = u(`p ${x.user}`);
  for (const x of s.messages) { x.user = u(`p ${x.user}`); x.trip = x.trip && u(`t ${x.trip}`); }
  for (const x of s.replies) { x.user = u(`p ${x.user}`); x.trip = x.trip && u(`t ${x.trip}`); }
  return s;
}
let n = 0;
const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
beforeEach(() => { n = 0; vi.mocked(sendEmail).mockClear(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(`${TODAY}T15:00:00Z`)); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe("what autopilot would send", () => {
  it("is only people with something to hear who have been away a few days, one message each", () => {
    const m = buildModel(snap(), TODAY, []), lists = autoList(m, id), all = Object.values(lists).flat();
    expect(all.length).toBeGreaterThan(10);
    expect(new Set(all.map((x) => x.userId)).size).toBe(all.length);
    for (const [step, list] of Object.entries(lists)) for (const x of list) {
      const p = m.byId.get(x.userId as string)!;
      expect(p.why).toBe(step);
      expect(p.skip || !!p.messaged).toBe(false);
      expect(daysBetween(p.last ?? p.joined, TODAY)).toBeGreaterThanOrEqual(WAIT_DAYS);
      expect(x.body).toContain("planwithroam.com");
      expect(x.by).toBe(bestWay(p, TODAY));
      expect(String(x.subject).length).toBeGreaterThan(3);
    }
    // And somebody ready was left alone because they were in Roam this week.
    expect(m.people.some((p) => ready(p, TODAY) && !autoReady(p, TODAY))).toBe(true);
  });
  it("picks the way most likely to reach each person", () => {
    const m = buildModel(snap(), TODAY, []), p = m.people.find((x) => x.in && x.email && !x.ai)!;
    const at = (days: number, more: Partial<typeof p> = {}) => bestWay({ ...p, last: new Date(Date.parse(TODAY) - days * 86400000).toISOString().slice(0, 10), messages: [], ...more }, TODAY);
    expect(at(5)).toBe("app");
    expect(at(AWAY_DAYS)).toBe("email");
    // Left one unread inside Roam: the next one is an email.
    expect(at(5, { messages: [{ id: "m", user: p.id, trip: null, step: "Plan", channel: "app", body: "x", status: "sent", on: "2026-10-01", read: false }] })).toBe("email");
    expect(at(40, { ai: true })).toBe("ai");
    // Asked for no emails: inside Roam is all there is. Never signed in and no emails: nothing.
    expect(at(40, { noEmail: true })).toBe("app");
    expect(at(40, { noEmail: true, in: false })).toBe(null);
    expect(at(40, { in: false })).toBe("email");
  });
  it("never writes to a test account", () => {
    const s = snap(), first = Object.values(autoList(buildModel(s, TODAY, []), id)).flat()[0];
    s.people.find((x) => x.id === first.userId)!.name = "Test Person";
    expect(Object.values(autoList(buildModel(s, TODAY, []), id)).flat().some((x) => x.userId === first.userId)).toBe(false);
  });
  it("leaves a month between two messages to one person, whatever the first was about", () => {
    const s = snap(), first = Object.values(autoList(buildModel(s, TODAY, []), id)).flat()[0];
    const sent = (on: string) => ({ ...s, messages: [...s.messages, { id: "m", user: first.userId as string, trip: null, step: "Own words", channel: "app", body: "x", status: "sent", on, read: false }] });
    const has = (x: typeof s) => Object.values(autoList(buildModel(x, TODAY, []), id)).flat().some((w) => w.userId === first.userId);
    expect(has(sent("2026-12-01T10:00:00Z"))).toBe(false);
    expect(has(sent("2026-11-20T10:00:00Z"))).toBe(true);
  });
  it("never sends the same step twice, however long ago the first one was", () => {
    const s = snap(), first = Object.values(autoList(buildModel(s, TODAY, []), id)).flat();
    s.messages = first.map((x) => ({ id: x.id as string, user: x.userId as string, trip: (x.tripId as string | null) ?? null, step: x.step as string, channel: "app", body: "x", status: "sent", on: "2026-01-02", read: false }));
    const again = Object.values(autoList(buildModel(s, TODAY, []), id)).flat();
    for (const x of first) expect(again.some((y) => y.userId === x.userId && y.step === x.step)).toBe(false);
  });
});

describe("the switch and the daily run", () => {
  it("is off until it is switched on, and off when it can't be read", async () => {
    const s = fake();
    expect(await autopilotOn(fakeDb(s))).toBe(false);
    expect(await setAutopilot(fakeDb(s), true)).toBe(true);
    expect(await autopilotOn(fakeDb(s))).toBe(true);
    s.broken = ["admin_settings"];
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await autopilotOn(fakeDb(s))).toBe(false);
    expect(await setAutopilot(fakeDb(s), false)).toBe(false);
  });
  it("off: reads the switch and sends nothing", async () => {
    const s = fake({ snapshot: snap() });
    expect(await runAutopilot(fakeDb(s))).toEqual({ on: false, sent: {}, failed: [] });
    expect(writes(s)).toEqual([]);
    expect(s.log.some((l) => l[0] === "rpc")).toBe(false);
  });
  it("on: sends each the way that reaches them, never to the owner, and only so many emails a run", async () => {
    const s = fake({ snapshot: snap(), tables: { admin_settings: [{ key: "autopilot", value: true }] } });
    s.snapshot!.people[0].id = ADMIN_USER_IDS[0];
    vi.spyOn(console, "error").mockImplementation(() => {});
    const want = Object.values(autoList(buildModel(s.snapshot!, TODAY, ADMIN_USER_IDS), id)).flat(), ran = await runAutopilot(fakeDb(s));
    const notes = want.filter((x) => x.by !== "email"), mails = want.filter((x) => x.by === "email");
    expect(notes.length).toBeGreaterThan(0);
    expect(mails.length).toBeGreaterThan(EMAILS_A_RUN);
    expect(ran.on).toBe(true);
    expect(ran.failed).toEqual([]);
    expect(Object.values(ran.sent).reduce((a, b) => a + b, 0)).toBe(notes.length + EMAILS_A_RUN);
    const rows = writes(s).filter((l) => l[0] === "upsert" && l[1] === "admin_messages").flatMap((l) => l[2] as { user_id: string; channel: string }[]);
    expect(rows.length).toBe(notes.length);
    expect(rows.every((r) => r.channel === "app" && r.user_id !== ADMIN_USER_IDS[0])).toBe(true);
    const mailed = vi.mocked(sendEmail).mock.calls.map((c) => c[2]!);
    expect(mailed.length).toBe(EMAILS_A_RUN);
    expect(mailed.every((x) => mails.some((y) => y.userId === x.userId) && x.userId !== ADMIN_USER_IDS[0] && !!x.subject)).toBe(true);
    // The day's 50 are whoever was in Roam most lately, whatever step they are at: nobody left for tomorrow was in more lately.
    const m = buildModel(s.snapshot!, TODAY, ADMIN_USER_IDS), seen = (u: unknown) => { const p = m.byId.get(u as string)!; return p.last ?? p.joined; };
    const got = new Set(mailed.map((x) => x.userId)), oldest = mailed.map((x) => seen(x.userId)).sort()[0];
    expect(mails.filter((x) => !got.has(x.userId)).every((x) => seen(x.userId) <= oldest)).toBe(true);
    expect(new Set(mailed.map((x) => x.step)).size).toBeGreaterThan(1);
    // The list he can open before a run is exactly what the run sends.
    const { nextList } = await import("./kinds");
    const told = nextList(m);
    expect(told.filter((x) => x.by === "email").map((x) => x.person.id).sort()).toEqual(mailed.map((x) => x.userId as string).sort());
    expect(told.filter((x) => x.by !== "email").map((x) => x.person.id).sort()).toEqual(rows.map((r) => r.user_id).sort());
    // What it did is kept, for the line under the switch.
    const kept = writes(s).filter((l) => l[1] === "admin_settings").flatMap((l) => l[2] as { key: string; value: unknown }[]).find((r) => r.key === "autopilot_last")!;
    expect(kept.value).toMatchObject({ sent: notes.length + EMAILS_A_RUN, failed: 0 });
    s.tables.admin_settings = [kept];
    expect(await autopilotLast(fakeDb(s))).toMatchObject({ sent: notes.length + EMAILS_A_RUN, failed: 0 });
    expect(await autopilotLast(fakeDb(fake()))).toBeNull();
  });
});

describe("a dud", () => {
  it("is not sent again", () => {
    const s = snap(), m0 = buildModel(s, TODAY, []), had = autoList(m0, id).Plan;
    expect(had.length).toBeGreaterThan(0);
    const others = s.people.filter((p) => p.in && !had.some((x) => x.userId === p.id)).slice(0, 25);
    s.tracked = true;
    s.messages = others.map((p, i) => ({ id: `d${i}`, user: p.id, trip: null, step: "Plan", channel: "email", body: "x", status: "sent", on: "2026-11-20T10:00:00Z", read: false, from: "2026-11-20T10:00:00Z", back: null }));
    const lists = autoList(buildModel(s, TODAY, []), id);
    expect(lists.Plan).toBeUndefined();
    expect(Object.keys(lists).length).toBeGreaterThan(0);
  });
});

describe("the brake", () => {
  it("switches Autopilot off, keeps why, and sends nothing", async () => {
    const snapshot = snap(), who = snapshot.people.filter((p) => p.in).slice(0, 40);
    snapshot.messages = who.map((p, i) => ({ id: `b${i}`, user: p.id, trip: null, step: "Plan", channel: "email", body: "x", status: "sent", on: "2026-12-22T10:00:00Z", read: false }));
    const s = fake({ snapshot, tables: { admin_settings: [{ key: "autopilot", value: true }], admin_people: who.slice(0, 5).map((p) => ({ user_id: p.id, no_email_at: "2026-12-23T10:00:00Z", bounced_at: "2026-12-23T10:00:00Z" })) } });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const ran = await runAutopilot(fakeDb(s));
    expect(ran).toMatchObject({ on: false, sent: {}, stopped: "5 of 40 emails bounced this week" });
    expect(vi.mocked(sendEmail)).not.toHaveBeenCalled();
    expect(writes(s).filter((l) => l[1] === "admin_messages")).toEqual([]);
    const saved = writes(s).filter((l) => l[1] === "admin_settings").flatMap((l) => l[2] as { key: string; value: unknown }[]);
    expect(saved).toMatchObject([{ key: "autopilot", value: false }, { key: "autopilot_stopped", value: { reason: "5 of 40 emails bounced this week" } }]);
  });
  it("says why it stopped until it is switched on again", async () => {
    const s = fake();
    expect(await autopilotStopped(fakeDb(s))).toBeNull();
    await setAutopilot(fakeDb(s), false, "3 of 40 emails bounced this week");
    s.tables.admin_settings = s.tables.admin_settings.filter((r) => r.key === "autopilot_stopped");
    expect(await autopilotStopped(fakeDb(s))).toMatchObject({ reason: "3 of 40 emails bounced this week" });
    s.tables.admin_settings = [];
    await setAutopilot(fakeDb(s), true);
    s.tables.admin_settings = s.tables.admin_settings.filter((r) => r.key === "autopilot_stopped");
    expect(await autopilotStopped(fakeDb(s))).toBeNull();
  });
});
