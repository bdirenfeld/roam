import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { fake, fakeDb, writes } from "@/components/admin/fakeDb";
import { CHECK_MOST, checkBounces } from "./bounces";

const NOW = "2026-12-24T15:00:00.000Z";
const mail = (n: number, o: object = {}) => ({ id: `m${n}`, user_id: `u${n}`, channel: "email", mail_id: `re_${n}`, mail_status: null, sent_at: "2026-12-23T10:00:00Z", ...o });
/** The mail service's answer for each id. */
const service = (last: Record<string, string>) => vi.fn(async (url: string) => ({ ok: true, json: async () => ({ last_event: last[url.split("/").pop()!] ?? "sent" }) }));
beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(NOW)); });
afterEach(() => vi.useRealTimers());

describe("what became of each email", () => {
  it("a bounce or a spam complaint means that person is never emailed again", async () => {
    const s = fake({ tables: { admin_messages: [mail(1), mail(2), mail(3), mail(4)] } }), ask = service({ re_1: "bounced", re_2: "delivered", re_3: "complained" });
    expect(await checkBounces(fakeDb(s), "key", ask, 0)).toEqual({ checked: 4, bounced: 2 });
    expect(ask.mock.calls.map((c) => c[0])).toEqual([1, 2, 3, 4].map((n) => `https://api.resend.com/emails/re_${n}`));
    const stopped = writes(s).filter((l) => l[0] === "upsert" && l[1] === "admin_people").map((l) => l[2] as { user_id: string; bounced_at: string; no_email_at: string });
    expect(stopped.map((r) => r.user_id)).toEqual(["u1", "u3"]);
    expect(stopped.every((r) => r.bounced_at === NOW && r.no_email_at === NOW)).toBe(true);
    // An answer is kept, so it isn't asked again; "sent" is asked again tomorrow.
    expect(writes(s).filter((l) => l[0] === "update").map((l) => (l[2] as { mail_status: string }).mail_status)).toEqual(["bounced", "delivered", "complained"]);
  });
  it("asks only about emails with an id, no answer yet, from this week, and only so many", async () => {
    const rows = [mail(1, { mail_id: null }), mail(2, { mail_status: "delivered" }), mail(3, { sent_at: "2026-12-01T10:00:00Z" }), mail(4, { channel: "app" }), ...Array.from({ length: CHECK_MOST + 5 }, (_, i) => mail(i + 10))];
    const ask = service({});
    expect((await checkBounces(fakeDb(fake({ tables: { admin_messages: rows } })), "key", ask, 0)).checked).toBe(CHECK_MOST);
    expect(ask.mock.calls.some((c) => /re_[1-4]$/.test(c[0]))).toBe(false);
  });
  it("does nothing without the mail service, when it can't read, or when the mail service is down", async () => {
    const s = fake({ tables: { admin_messages: [mail(1)] } }), ask = service({ re_1: "bounced" });
    expect(await checkBounces(fakeDb(s), undefined, ask, 0)).toEqual({ checked: 0, bounced: 0 });
    expect(await checkBounces(fakeDb({ ...s, broken: ["admin_messages"] }), "key", ask, 0)).toEqual({ checked: 0, bounced: 0 });
    expect(ask).not.toHaveBeenCalled();
    expect(await checkBounces(fakeDb(s), "key", vi.fn(async () => { throw new Error("down"); }), 0)).toEqual({ checked: 1, bounced: 0 });
    expect(writes(s)).toEqual([]);
  });
});
