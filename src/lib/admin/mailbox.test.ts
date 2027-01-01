import { describe, expect, it, vi } from "vitest";
import { graphId, mailRows, ownWords, readMailbox, replyInMailbox, rolesOf, sendFromMailbox } from "./mailbox";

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
    expect(r[0]).toEqual({ id: "mail-A1", from: "pat@example.com", name: "Pat Example", subject: "Re: Your trip is waiting", body: "Thanks, I'll look tonight.", at: "2026-12-28T15:00:00Z", read: false, answered: null });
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

describe("answered in the mailbox", () => {
  const inbox = { value: [
    { id: "B1", conversationId: "c1", subject: "Hi", receivedDateTime: "2026-12-28T15:00:00Z", from: { emailAddress: { address: "pat@example.com" } }, body: { content: "Hi" } },
    { id: "B2", conversationId: "c2", subject: "Yo", receivedDateTime: "2026-12-28T15:00:00Z", from: { emailAddress: { address: "sam@example.com" } }, body: { content: "Yo" } },
  ] };
  it("an email is answered by what the mailbox sent later in the same thread, and by nothing else", () => {
    const sent = { value: [{ conversationId: "c1", sentDateTime: "2026-12-28T14:00:00Z" }, { conversationId: "c1", sentDateTime: "2026-12-29T09:00:00Z" }, { conversationId: "c9", sentDateTime: "2026-12-29T10:00:00Z" }] };
    const r = mailRows(inbox, sent);
    expect(r[0].answered).toBe("2026-12-29T09:00:00Z");
    expect(r[1].answered).toBeNull();
    expect(mailRows(inbox)[0].answered).toBeNull();
  });
});

describe("replyInMailbox", () => {
  const set = { tenant: "t", client: "c", secret: "s" };
  const ok = (body: unknown) => ({ ok: true, status: 202, json: async () => body }) as Response;
  it("replies to that one email, from the admin mailbox, and never names an address itself", async () => {
    const get = vi.fn().mockResolvedValueOnce(ok({ access_token: "tok" })).mockResolvedValueOnce(ok({}));
    expect(await replyInMailbox("mail-AAMkAGI2abcdef=", "  Yes, write to me.  ", set, get as unknown as typeof fetch)).toBeNull();
    expect(get.mock.calls[1][0]).toBe("https://graph.microsoft.com/v1.0/users/admin%40planwithroam.com/messages/AAMkAGI2abcdef%3D/reply");
    expect(get.mock.calls[1][1].method).toBe("POST");
    // His words, then his signature (31 Dec 2026). Never an address: Microsoft works out who it answers.
    const sent = JSON.parse(get.mock.calls[1][1].body) as { message: { body: { contentType: string; content: string }; toRecipients?: unknown }; comment?: string };
    expect([Object.keys(sent), Object.keys(sent.message), sent.message.body.contentType]).toEqual([["message"], ["body"], "HTML"]);
    expect(sent.message.body.content.indexOf("Yes, write to me.")).toBeLessThan(sent.message.body.content.indexOf("Best regards,"));
    expect(sent.message.body.content).toContain("https://planwithroam.com/mail/roam-icon.png");
  });
  it("sends nothing for an id that isn't an email's, an empty reply, or missing settings", async () => {
    const get = vi.fn();
    for (const id of ["A1", "mail-", "mail-../../users/x", "help-123"]) expect(await replyInMailbox(id, "Hi", set, get as unknown as typeof fetch)).toBe("Write a reply first.");
    expect(await replyInMailbox("mail-AAMkAGI2abcdef=", "   ", set, get as unknown as typeof fetch)).toBe("Write a reply first.");
    expect(await replyInMailbox("mail-AAMkAGI2abcdef=", "Hi", { tenant: "t" }, get as unknown as typeof fetch)).toBe("The mailbox isn't connected.");
    expect(get).not.toHaveBeenCalled();
    expect(graphId("mail-AAMkAGI2abcdef=")).toBe("AAMkAGI2abcdef=");
  });
  it("says so when Microsoft won't allow sending yet", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const get = vi.fn().mockResolvedValueOnce(ok({ access_token: "tok" })).mockResolvedValueOnce({ ok: false, status: 403, json: async () => ({ error: { code: "ErrorAccessDenied" } }) });
    expect(await replyInMailbox("mail-AAMkAGI2abcdef=", "Hi", set, get as unknown as typeof fetch)).toBe("Microsoft won't let Roam send from the mailbox yet. Reply from Outlook.");
    err.mockRestore();
  });
});

describe("past the newest hundred (30 Dec 2026)", () => {
  const set = { tenant: "t", client: "c", secret: "s" };
  const ok = (j: unknown) => ({ ok: true, status: 200, json: async () => j });
  const row = (n: number, read: boolean) => ({ id: `AAMkAGI2abcdef${n}`, conversationId: `c${n}`, subject: `S${n}`, receivedDateTime: new Date(Date.UTC(2026, 11, 29) - n * 3600000).toISOString(), isRead: read, from: { emailAddress: { address: `p${n}@example.com`, name: `P${n}` } }, body: { content: "Hi" } });
  it("a full first page means older unread mail is read too, page after page, and the answer is newest first with none twice", async () => {
    const first = Array.from({ length: 100 }, (_, n) => row(n, n > 2)), calls: string[] = [];
    const get = vi.fn(async (url: string) => {
      calls.push(url);
      if (url.includes("login.microsoftonline.com")) return ok({ access_token: "tok" });
      if (url.includes("sentitems")) return ok({ value: [{ conversationId: "c150", sentDateTime: "2026-12-29T12:00:00Z" }] });
      if (url.includes("page2")) return ok({ value: [row(200, false)] });
      if (url.includes("eq%20false")) return ok({ value: [row(2, false), row(150, false)], "@odata.nextLink": "https://graph.microsoft.com/v1.0/page2" });
      return ok({ value: first });
    });
    const r = (await readMailbox(set, get as unknown as typeof fetch))!;
    expect(r.length).toBe(102);
    expect(r.slice(-2).map((x) => x.subject)).toEqual(["S150", "S200"]);
    expect(r.map((x) => x.at)).toEqual(r.map((x) => x.at).slice().sort().reverse());
    // Unread and not answered: the three new ones and the oldest; the one the mailbox answered is not waiting.
    expect(r.filter((x) => !x.read && !x.answered).map((x) => x.subject)).toEqual(["S0", "S1", "S2", "S200"]);
    expect(calls.filter((u) => u.includes("eq%20false") || u.includes("page2")).length).toBe(2);
  });
  it("a short first page asks for nothing more, and a next link that isn't Microsoft's is never followed", async () => {
    const few = vi.fn().mockResolvedValueOnce(ok({ access_token: "tok" })).mockResolvedValueOnce(ok({ value: [row(1, false)] })).mockResolvedValue(ok({ value: [] }));
    expect((await readMailbox(set, few as unknown as typeof fetch))!.length).toBe(1);
    expect(few.mock.calls.some((c) => String(c[0]).includes("eq%20false"))).toBe(false);
    const calls: string[] = [];
    const evil = vi.fn(async (url: string) => { calls.push(url); return url.includes("login") ? ok({ access_token: "tok" }) : url.includes("eq%20false") ? ok({ value: [], "@odata.nextLink": "https://evil.example/steal" }) : url.includes("sentitems") ? ok({ value: [] }) : ok({ value: Array.from({ length: 100 }, (_, n) => row(n, true)) }); });
    await readMailbox(set, evil as unknown as typeof fetch);
    expect(calls.some((u) => u.includes("evil.example"))).toBe(false);
  });
  it("a reply can carry its own subject; without one the thread's is kept", async () => {
    const get = vi.fn().mockResolvedValue(ok({ access_token: "tok" }));
    await replyInMailbox("mail-AAMkAGI2abcdef=", "Hi", set, get as unknown as typeof fetch, "  New subject ");
    await replyInMailbox("mail-AAMkAGI2abcdef=", "Hi", set, get as unknown as typeof fetch);
    const sent = get.mock.calls.filter((c) => String(c[0]).endsWith("/reply")).map((c) => JSON.parse((c[1] as { body: string }).body));
    expect(sent.map((x) => [x.message.subject ?? null, x.comment ?? null, x.message.body.content.includes("Best regards,")])).toEqual([["New subject", null, true], [null, null, true]]);
  });
});

describe("a new email from the mailbox (30 Dec 2026, outreach)", () => {
  const set = { tenant: "t", client: "c", secret: "s" }, ok = (j: unknown) => ({ ok: true, status: 202, json: async () => j });
  it("one email to one address each, from admin@, kept in Sent Items; one that fails doesn't stop the rest", async () => {
    const get = vi.fn(async (url: string, init?: { body?: string }) => (url.includes("login") ? ok({ access_token: "tok" }) : init?.body?.includes("bad@") ? { ok: false, status: 400, json: async () => ({}) } : ok({})));
    const r = await sendFromMailbox([{ to: "kim@example.com", name: "Kim", subject: "Hi", text: "One" }, { to: "bad@example.com", subject: "Hi", text: "Two" }, { to: "lee@example.com", subject: "Hi", text: "Three" }], set, get as unknown as typeof fetch);
    expect(r).toEqual([null, "Couldn't send that. Try again.", null]);
    const sends = get.mock.calls.filter((c) => String(c[0]).endsWith("/users/admin%40planwithroam.com/sendMail")).map((c) => JSON.parse((c[1] as { body: string }).body));
    expect(sends.length).toBe(3);
    // With the signed copy given, that is what goes (31 Dec 2026).
    get.mockClear();
    await sendFromMailbox([{ to: "kim@example.com", subject: "Hi", text: "One", html: "<div>One, signed</div>" }], set, get as unknown as typeof fetch);
    expect(JSON.parse((get.mock.calls.find((c) => String(c[0]).endsWith("/sendMail"))![1] as { body: string }).body).message.body).toEqual({ contentType: "HTML", content: "<div>One, signed</div>" });
    expect(sends[0]).toEqual({ message: { subject: "Hi", body: { contentType: "Text", content: "One" }, toRecipients: [{ emailAddress: { address: "kim@example.com", name: "Kim" } }] }, saveToSentItems: true });
    for (const m of sends) { expect(m.message.toRecipients.length).toBe(1); expect(Object.keys(m.message).some((k) => /cc/i.test(k))).toBe(false); }
    expect(get.mock.calls.filter((c) => String(c[0]).includes("login")).length).toBe(1);
  });
  it("sends nothing without the settings or the sign-in", async () => {
    const get = vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({}) });
    expect(await sendFromMailbox([{ to: "kim@example.com", subject: "Hi", text: "x" }], { tenant: "t" }, get as unknown as typeof fetch)).toEqual(["The mailbox isn't connected."]);
    expect(await sendFromMailbox([{ to: "kim@example.com", subject: "Hi", text: "x" }], set, get as unknown as typeof fetch)).toEqual(["Microsoft refused the sign-in. Try again."]);
    expect(get.mock.calls.some((c) => String(c[0]).includes("sendMail"))).toBe(false);
  });
});

describe("the chain under an email (1 Jan 2027)", () => {
  const inbox = { value: [{ id: "C1", conversationId: "k1", subject: "Re: Your trip", receivedDateTime: "2026-12-30T15:00:00Z", isRead: true, from: { emailAddress: { address: "pat@example.com", name: "Pat" } }, body: { content: "Can I add a hotel?" } },
    { id: "C2", conversationId: "k2", subject: "Other", receivedDateTime: "2026-12-30T16:00:00Z", isRead: false, from: { emailAddress: { address: "sam@example.com" } }, body: { content: "Hi" } }] };
  const sent = { value: [{ conversationId: "k1", sentDateTime: "2026-12-30T18:00:00Z", body: { content: "Second answer." } },
    { conversationId: "k1", sentDateTime: "2026-12-30T15:30:00Z", body: { content: "Yes, upload it.\n\nOn Wed, 30 Dec 2026 at 10:00, Pat <pat@example.com> wrote:\n> Can I add a hotel?" } },
    { conversationId: "k9", sentDateTime: "2026-12-30T17:00:00Z", body: { content: "Someone else's thread" } }] };
  it("carries what the mailbox sent in the same thread, oldest first, without the email quoted underneath", () => {
    const [other, pat] = mailRows(inbox, sent).sort((a, b) => b.at.localeCompare(a.at));
    expect(pat.replies).toEqual([{ at: "2026-12-30T15:30:00Z", body: "Yes, upload it." }, { at: "2026-12-30T18:00:00Z", body: "Second answer." }]);
    expect(pat.answered).toBe("2026-12-30T15:30:00Z");
    expect(other.replies).toBeUndefined();
  });
  it("asks Microsoft for the words of what was sent, as text", async () => {
    const asked: { url: string; prefer?: string }[] = [];
    const get = (async (url: string, o?: RequestInit) => { asked.push({ url: String(url), prefer: (o?.headers as Record<string, string> | undefined)?.Prefer }); return new Response(JSON.stringify(String(url).includes("/token") ? { access_token: "t" } : String(url).includes("sentitems") ? sent : inbox)); }) as typeof fetch;
    const rows = await readMailbox({ tenant: "a", client: "b", secret: "c" }, get);
    const went = asked.find((a) => a.url.includes("sentitems"))!;
    expect(decodeURIComponent(went.url)).toContain("$select=conversationId,sentDateTime,body,bodyPreview");
    expect(went.prefer).toBe('outlook.body-content-type="text"');
    expect(rows?.find((r) => r.from === "pat@example.com")?.replies?.length).toBe(2);
  });
});
