import { describe, expect, it, vi } from "vitest";
import { mailRows, ownWords, readMailbox, rolesOf } from "./mailbox";

const graph = { value: [
  { id: "A1", subject: "Re: Your trip is waiting", receivedDateTime: "2026-12-28T15:00:00Z", isRead: false, from: { emailAddress: { address: "Pat@Example.com", name: "Pat Example" } }, body: { content: "Thanks, I'll look tonight.\r\n\r\nOn Mon, 28 Dec 2026 at 09:00, Roam <admin@planwithroam.com> wrote:\r\n> Your trip is waiting" } },
  { id: "A2", subject: "", receivedDateTime: "2026-12-27T15:00:00Z", isRead: true, from: { emailAddress: { address: "sam@example.com" } }, bodyPreview: "Hello" },
  { id: "A3", subject: "Bounce", receivedDateTime: "2026-12-27T15:00:00Z", from: { emailAddress: { address: "admin@planwithroam.com" } }, body: { content: "x" } },
  { id: "A4", subject: "No sender", receivedDateTime: "2026-12-27T15:00:00Z", from: null },
] };

describe("ownWords", () => {
  it("drops the quoted email under a reply", () => {
    expect(ownWords("Thanks!\n\nOn Mon, 28 Dec 2026 at 09:00, Roam <a@b.c> wrote:\n> hello")).toBe("Thanks!");
    expect(ownWords("Got it.\n________________________________\nFrom: Roam\nSent: Monday")).toBe("Got it.");
    expect(ownWords("Sure\n-----Original Message-----\nFrom: Roam")).toBe("Sure");
  });
  it("keeps an email that is nothing but a quote, and one with no quote", () => {
    expect(ownWords("On the way to Rome we wrote:\nmore")).toBe("On the way to Rome we wrote:\nmore");
    expect(ownWords("Just this.")).toBe("Just this.");
  });
});

describe("mailRows", () => {
  it("reads sender, subject, words and whether it was opened", () => {
    const r = mailRows(graph);
    expect(r).toHaveLength(2);
    expect(r[0]).toEqual({ id: "mail-A1", from: "pat@example.com", name: "Pat Example", subject: "Re: Your trip is waiting", body: "Thanks, I'll look tonight.", at: "2026-12-28T15:00:00Z", read: false });
    expect(r[1]).toMatchObject({ from: "sam@example.com", name: "sam@example.com", subject: "(no subject)", body: "Hello", read: true });
  });
  it("is empty for anything that is not Microsoft's list", () => {
    expect(mailRows(null)).toEqual([]);
    expect(mailRows({ error: "x" })).toEqual([]);
  });
});

describe("readMailbox", () => {
  const set = { tenant: "t", client: "c", secret: "s" };
  const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as Response;
  it("asks nothing when the settings are missing", async () => {
    const get = vi.fn();
    expect(await readMailbox({ tenant: "t" }, get as unknown as typeof fetch)).toEqual([]);
    expect(get).not.toHaveBeenCalled();
  });
  it("signs in, then reads only the admin mailbox's Inbox, never from a saved copy", async () => {
    const get = vi.fn().mockResolvedValueOnce(ok({ access_token: "tok" })).mockResolvedValueOnce(ok(graph));
    const r = await readMailbox(set, get as unknown as typeof fetch);
    expect(r).toHaveLength(2);
    expect(get.mock.calls[0][0]).toBe("https://login.microsoftonline.com/t/oauth2/v2.0/token");
    expect(get.mock.calls[1][0]).toContain("/users/admin%40planwithroam.com/mailFolders/inbox/messages");
    expect(get.mock.calls[1][1].headers.Authorization).toBe("Bearer tok");
    expect(get.mock.calls[0][1].cache).toBe("no-store");
    expect(get.mock.calls[1][1].cache).toBe("no-store");
  });
  it("is null, not empty, when Microsoft refuses or the network fails", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await readMailbox(set, vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({}) }) as unknown as typeof fetch)).toBeNull();
    expect(await readMailbox(set, vi.fn().mockResolvedValueOnce(ok({ access_token: "tok" })).mockResolvedValueOnce({ ok: false, status: 403, json: async () => ({}) }) as unknown as typeof fetch)).toBeNull();
    expect(await readMailbox(set, vi.fn().mockRejectedValue(new Error("down")) as unknown as typeof fetch)).toBeNull();
    err.mockRestore();
  });
});

describe("rolesOf", () => {
  const tok = (o: unknown) => `h.${Buffer.from(JSON.stringify(o)).toString("base64url")}.s`;
  it("reads what the sign-in allows, and nothing from a token it can't read", () => {
    expect(rolesOf(tok({ roles: ["Mail.Read"] }))).toEqual(["Mail.Read"]);
    expect(rolesOf(tok({}))).toEqual([]);
    expect(rolesOf("tok")).toEqual([]);
  });
});
