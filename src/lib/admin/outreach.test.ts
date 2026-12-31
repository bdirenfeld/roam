import { beforeEach, describe, expect, it } from "vitest";
import { fake, fakeDb, writes, type FakeDb } from "@/components/admin/fakeDb";
import type { MailIn, NewMail } from "./mailbox";
import { MESSAGE_MOST, OPT_OUT_LINE, cleanEmail, keepNos, readLog, readOne, saidNo, sendOutreach, sortOut, withFooter, type LogRow } from "./outreach";

const mail = (from: string, body: string, o: Partial<MailIn> = {}): MailIn => ({ id: `mail-${from}`, from, name: from, subject: "RE: Roam", body, at: "2026-12-28T10:00:00Z", read: false, ...o });
const row = (email: string, o: Partial<LogRow> = {}): LogRow => ({ email, name: null, subject: "Roam", wave: "beta-wave-1", status: "sent", sent_at: "2026-12-20T15:00:00Z", opted_out_at: null, opted_out_why: null, ...o });
const one = (email: string, o: object = {}) => ({ email, name: "Kim", subject: "A trip planner for your followers", message: "Hi Kim, would you try Roam?", ...o });

describe("reading one entry", () => {
  it("cleans the address and keeps his words; says what is missing", () => {
    expect(readOne(one("  Kim@Example.COM "))).toEqual({ email: "kim@example.com", name: "Kim", subject: "A trip planner for your followers", message: "Hi Kim, would you try Roam?" });
    expect(readOne(one("kim@example.com", { name: undefined }))).toMatchObject({ name: null });
    for (const [bad, why] of [[one("kim@"), "Not a valid email address"], [one("a b@x.com"), "Not a valid email address"], [one("k@x..com"), "Not a valid email address"], [null, "Not a valid email address"], [one("k@x.com", { subject: " " }), "No subject"], [one("k@x.com", { message: "" }), "No message"], [one("k@x.com", { message: "x".repeat(MESSAGE_MOST + 1) }), "Message is over 4,000 characters"]] as const) expect(readOne(bad)).toMatchObject({ why });
    expect(cleanEmail("A@B.co")).toBe("a@b.co");
  });
  it("every email ends with the way to say no", () => {
    expect(withFooter("Hi Kim.  ")).toBe(`Hi Kim.\n\n${OPT_OUT_LINE}`);
  });
});

describe("who said no", () => {
  const sent = new Set(["kim@example.com", "lee@example.com", "max@example.com"]);
  it("a no from someone written to, in the words people use, and an email that came back", () => {
    const got = saidNo([mail("kim@example.com", "No thanks!"), mail("lee@example.com", "Please unsubscribe me."), mail("postmaster@planwithroam.com", "Delivery has failed to these recipients: max@example.com", { subject: "Undeliverable: Roam" })], sent);
    expect(Array.from(got.entries())).toEqual([["kim@example.com", { at: "2026-12-28T10:00:00Z", why: "Replied no thanks" }], ["lee@example.com", { at: "2026-12-28T10:00:00Z", why: "Replied no thanks" }], ["max@example.com", { at: "2026-12-28T10:00:00Z", why: "The email bounced" }]]);
  });
  it("a yes, a question, or a stranger's no is not an opt-out", () => {
    expect(saidNo([mail("kim@example.com", "Yes please, thanks! No problem at all."), mail("lee@example.com", "What does it cost?"), mail("stranger@else.org", "not interested"), mail("postmaster@planwithroam.com", "Delivery has failed: someone@else.org")], sent).size).toBe(0);
  });
});

describe("who can be written to", () => {
  it("everyone else comes back with the reason", () => {
    const log = new Map([["old@example.com", row("old@example.com")], ["gone@example.com", row("gone@example.com", { opted_out_at: "2026-12-22T00:00:00Z", opted_out_why: "Replied no thanks" })], ["half@example.com", row("half@example.com", { status: "sending", sent_at: null, wave: null })]]);
    const got = sortOut([one("new@example.com"), one("NEW@example.com"), one("user@example.com"), one("old@example.com"), one("gone@example.com"), one("half@example.com"), one("no@example.com"), one("bad")], new Set(["user@example.com"]), log, new Map([["no@example.com", { at: "2026-12-28T10:00:00Z", why: "The email bounced" }]]));
    expect(got.to.map((w) => w.email)).toEqual(["new@example.com"]);
    expect(got.cannot.map((x) => [x.email, x.why_not])).toEqual([
      ["new@example.com", "On this list twice"], ["user@example.com", "Already has a Roam account"], ["old@example.com", "Already contacted on 2026-12-20 (beta-wave-1)"],
      ["gone@example.com", "Opted out on 2026-12-22: Replied no thanks"], ["half@example.com", "Already contacted on an earlier try"], ["no@example.com", "Opted out on 2026-12-28: The email bounced"], ["bad", "Not a valid email address"],
    ]);
  });
});

describe("sending and the log", () => {
  let s: FakeDb;
  beforeEach(() => { s = fake(); });
  const ME = "99999999-9999-4999-8999-999999999999";
  it("claims each address first, sends each by itself with the footer, and marks it sent with the wave", async () => {
    const out: NewMail[][] = [], to = [readOne(one("kim@example.com")), readOne(one("lee@example.com", { name: "Lee", message: "Hi Lee." }))] as never[];
    const went = await sendOutreach(fakeDb(s), ME, to, "beta-wave-1", async (ms) => { out.push(ms); return ms.map(() => null); });
    expect(went).toEqual([{ email: "kim@example.com", name: "Kim", sent: true }, { email: "lee@example.com", name: "Lee", sent: true }]);
    expect(out[0].map((m) => [m.to, m.text.endsWith(OPT_OUT_LINE)])).toEqual([["kim@example.com", true], ["lee@example.com", true]]);
    // What goes out (31 Dec 2026): his words, his signature, and the way to say no under the signature.
    for (const m of out[0]) {
      const h = m.html ?? "";
      expect(h).toContain("https://planwithroam.com/mail/roam-icon.png");
      expect(h.indexOf("Best regards,")).toBeGreaterThan(0);
      expect(h.indexOf("Not interested?")).toBeGreaterThan(h.indexOf("Founder, Roam"));
    }
    expect(out[0][1].html).toContain("Hi Lee.");
    // The record kept of it is the words alone, as before.
    expect(writes(s).filter((x) => x[0] === "insert").every((x) => !String((x[2] as { body: string }).body).includes("<"))).toBe(true);
    const w = writes(s);
    expect(w.slice(0, 2).map((x) => [x[0], (x[2] as { email: string; wave: string; status: string; sent_by: string }).email, (x[2] as { wave: string }).wave, (x[2] as { status: string }).status])).toEqual([["insert", "kim@example.com", "beta-wave-1", "sending"], ["insert", "lee@example.com", "beta-wave-1", "sending"]]);
    expect(w.slice(2).map((x) => [x[0], (x[2] as { status: string }).status, typeof (x[2] as { sent_at: string }).sent_at])).toEqual([["update", "sent", "string"], ["update", "sent", "string"]]);
  });
  it("one that didn't go is given back so it can be tried again; without a record nothing is sent", async () => {
    const went = await sendOutreach(fakeDb(s), ME, [readOne(one("kim@example.com")), readOne(one("lee@example.com"))] as never[], null, async (ms) => ms.map((m) => (m.to === "lee@example.com" ? "Couldn't send that. Try again." : null)));
    expect(went.map((x) => [x.email, x.sent, x.problem])).toEqual([["kim@example.com", true, undefined], ["lee@example.com", false, "Couldn't send that. Try again."]]);
    expect(writes(s).map((x) => x[0])).toEqual(["insert", "insert", "update", "delete"]);
    s = fake({ broken: ["admin_outreach"] });
    let called = 0;
    const none = await sendOutreach(fakeDb(s), ME, [readOne(one("kim@example.com"))] as never[], null, async (ms) => { called++; return ms.map(() => null); });
    expect([none[0].sent, called]).toEqual([false, 0]);
    expect(await readLog(fakeDb(s))).toBeNull();
  });
  it("a no read from the mailbox is kept on the log, once", async () => {
    s.tables.admin_outreach = [{ ...row("kim@example.com") }, { ...row("lee@example.com", { opted_out_at: "2026-12-22T00:00:00Z" }) }];
    const log = (await readLog(fakeDb(s)))!;
    await keepNos(fakeDb(s), log, new Map([["kim@example.com", { at: "2026-12-28T10:00:00Z", why: "Replied no thanks" }], ["lee@example.com", { at: "2026-12-28T10:00:00Z", why: "Replied no thanks" }]]));
    expect(writes(s)).toEqual([["update", "admin_outreach", { opted_out_at: "2026-12-28T10:00:00Z", opted_out_why: "Replied no thanks" }]]);
  });
});
