import { describe, expect, it, vi } from "vitest";
import { fake, fakeDb } from "@/components/admin/fakeDb";
import { person, snap, trip } from "@/components/admin/fixture";
import { loadAdmin } from "./load";
import { readMailbox } from "./mailbox";

vi.mock("./mailbox", () => ({ readMailbox: vi.fn(async () => []) }));

const help = (user_id: string, from_admin: boolean, created_at: string) => ({ id: created_at, user_id, trip_id: null, from_admin, body: "Hi", created_at });

describe("loading the admin", () => {
  it("reads past the API's 1,000 rows, so person 1,500 still has a home and trip 1,500 a ship", async () => {
    const n = 1500, ids = Array.from({ length: n }, (_, i) => `u${i}`);
    const s = fake({ snapshot: snap([person({ id: "u1499" })], [trip({ id: "t1499", owner: "u1499" })]), tables: {
      users: ids.map((id) => ({ id, home_country: "Canada" })), cards: ids.map((_, i) => ({ id: `c${i}`, trip_id: `t${i}`, status: "in_itinerary", archived: false })),
    } });
    const all = (await loadAdmin(fakeDb(s)))!;
    expect(all.snapshot.people[0].lives?.country).toBe("Canada");
    expect(all.snapshot.trips[0].ship).toBe(true);
    expect(all.missing).toEqual([]);
  });
  it("waits for an answer only when they wrote last", async () => {
    const s = fake({ snapshot: snap([]), tables: { help_messages: [help("a", false, "2026-12-01"), help("b", false, "2026-12-01"), help("b", true, "2026-12-02")] } });
    expect((await loadAdmin(fakeDb(s)))!.waiting.map((c) => c.userId)).toEqual(["a"]);
  });
  it("brings what the Messages page needs: both sides of the Help chat, trip invites, and when each message went", async () => {
    const msg = { id: "m1", user: "p1", trip: null, step: "Plan", channel: "email", body: "Hi", status: "sent", on: "2026-12-20", read: false };
    const s = fake({ snapshot: snap([person()], [], { messages: [msg] }), tables: {
      help_messages: [{ ...help("p1", false, "2026-12-01"), read_at: null }, { ...help("p1", true, "2026-12-02"), read_at: "2026-12-03" }],
      admin_messages: [{ id: "m1", subject: "Your trip", sent_at: "2026-12-20T15:00:00Z", mail_status: "bounced" }],
      trip_invites: [{ id: "i1", trip_id: "t1", email: "friend@example.com", invited_by: "p1", created_at: "2026-12-05", accepted_at: null }],
    } });
    const all = (await loadAdmin(fakeDb(s)))!;
    expect(all.snapshot.help).toEqual([{ id: "2026-12-01", user: "p1", trip: null, admin: false, body: "Hi", at: "2026-12-01", read: false }, { id: "2026-12-02", user: "p1", trip: null, admin: true, body: "Hi", at: "2026-12-02", read: true }]);
    expect(all.snapshot.invites).toEqual([{ id: "i1", trip: "t1", email: "friend@example.com", by: "p1", at: "2026-12-05", joined: null }]);
    expect(all.snapshot.messages[0]).toMatchObject({ subject: "Your trip", at: "2026-12-20T15:00:00Z", mail: "bounced" });
    expect(all.missing).toEqual([]);
  });
  it("says what it couldn't read, and is nothing without the snapshot", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const s = fake({ snapshot: snap([]), broken: ["help_messages", "users"] });
    expect((await loadAdmin(fakeDb(s)))!.missing.sort()).toEqual(["where people live", "who is waiting for an answer"]);
    s.broken = ["admin_snapshot"];
    expect(await loadAdmin(fakeDb(s))).toBeNull();
    log.mockRestore();
  });
  it("brings email sent to admin@, and says so when Microsoft can't be read", async () => {
    const one = { id: "mail-1", from: "pat@example.com", name: "Pat", subject: "Hi", body: "Hello", at: "2026-12-20T15:00:00Z", read: false };
    vi.mocked(readMailbox).mockResolvedValueOnce([one]);
    const ok = (await loadAdmin(fakeDb(fake({ snapshot: snap([person()]) }))))!;
    expect(ok.snapshot.mail).toEqual([one]);
    expect(ok.missing).not.toContain("email sent to admin@planwithroam.com");
    vi.mocked(readMailbox).mockResolvedValueOnce(null);
    const bad = (await loadAdmin(fakeDb(fake({ snapshot: snap([person()]) }))))!;
    expect(bad.snapshot.mail).toEqual([]);
    expect(bad.missing).toContain("email sent to admin@planwithroam.com");
  });
});
