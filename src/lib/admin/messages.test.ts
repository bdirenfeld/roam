import { describe, expect, it } from "vitest";
import { madeUp } from "@/components/admin/fixture";
import { buildModel, type Snapshot } from "./model";
import { needsAttention } from "./kinds";
import { COLS_FROM, FILTERS, FILTER_BREAKS, MSG_LISTS, UNDER_SENT, convKey, convOf, allMessages, canReply, countOf, isChat, isMailIn, groupOf, inMsgList, listWidth, mailHtml, msgRows, noteOf, outcomeOf, passes, secondTab, seenOf, sourceOf, subjectLine, threadOf, waiting, whenShort, type Msg, type Shown } from "./messages";

const T = "2026-12-24", base = madeUp(120, T), inn = base.people.filter((p) => p.in);
const [A, B, C] = inn, at = (ago: number, hour = 15) => new Date(Date.parse(`${T}T${String(hour).padStart(2, "0")}:00:00Z`) - ago * 86_400_000).toISOString();
const sent = (id: string, user: string, o: Partial<Snapshot["messages"][number]> = {}): Snapshot["messages"][number] => ({ id, user, trip: null, step: "Plan", channel: "app", body: `Hi, ${id}`, status: "sent", on: at(2).slice(0, 10), at: at(2), read: false, ...o });
const snap: Snapshot = {
  ...base, tracked: true,
  messages: [
    sent("m-app", A.id, { read: true, from: at(2), back: at(1) }),
    sent("m-mail", A.id, { channel: "email", subject: "Zebra crossing", on: at(9).slice(0, 10), at: at(9) }),
    sent("m-bounce", B.id, { channel: "email", subject: "Hello", mail: "bounced" }),
    sent("m-ai", C.id, { channel: "ai", on: T, at: at(0) }),
  ],
  help: [
    { id: "h1", user: A.id, trip: null, admin: false, body: "The map won't load", at: at(0, 14) },
    { id: "h2", user: B.id, trip: null, admin: false, body: "Thanks, that fixed it.", at: at(3, 14) },
    { id: "h3", user: B.id, trip: null, admin: true, body: "Glad to hear it.", at: at(3, 20), read: true },
    { id: "h4", user: C.id, trip: "t-one", admin: false, body: "About this trip", at: at(1, 14) },
    { id: "h5", user: C.id, trip: null, admin: true, body: "About something else", at: at(1, 20) },
  ],
  invites: [{ id: "i1", trip: "nope", email: "friend@example.com", by: A.id, at: at(4), joined: null }, { id: "i2", trip: "nope", email: B.email!, by: A.id, at: at(5), joined: at(4) }],
};
const m = buildModel(snap, T, []), all = allMessages(m, snap), get = (id: string) => all.find((x) => x.id === id)!;
const shown = (o: Partial<Shown> = {}): Shown => ({ list: "Inbox", filter: "All messages", second: false, lower: "", by: "date", oldest: false, cols: false, tracked: true, ...o });
const ids = (r: Msg[]) => r.map((x) => x.id);

describe("the Messages page", () => {
  it("the Help chat: what they wrote waits until he answers in the same thread", () => {
    expect(get("h1")).toMatchObject({ kind: "in", unread: true, answered: null });
    expect(get("h2")).toMatchObject({ kind: "in", unread: false, answered: at(3, 20) });
    // His answer in the general thread is not an answer to what was asked about a trip.
    expect(get("h4").unread).toBe(true);
    expect(countOf(all, "Inbox")).toBe(2);
    expect(get("h3")).toMatchObject({ kind: "sent", reply: true });
    expect(MSG_LISTS.filter((k) => inMsgList(get("h3"), k))).toEqual(["Sent", "In Roam"]);
  });
  it("each message is in its folders, and only Drafts hold what has not gone", () => {
    const where = (id: string) => MSG_LISTS.filter((k) => inMsgList(get(id), k));
    expect(where("h1")).toEqual(["Inbox"]);
    expect(where("m-app")).toEqual(["Sent", "In Roam"]);
    expect(where("m-mail")).toEqual(["Sent", "Email"]);
    expect(where("m-ai")).toEqual(["Sent", "AI"]);
    expect(where("m-bounce")).toEqual(["Sent", "Email", "Bounced"]);
    expect(where("i1")).toEqual(["Sent", "Trip invites"]);
    for (const k of UNDER_SENT) expect(MSG_LISTS).toContain(k);
    const drafts = waiting(m);
    expect(drafts.length).toBeGreaterThan(0);
    for (const d of drafts) { expect(MSG_LISTS.filter((k) => inMsgList(d, k))).toEqual(["Drafts"]); expect(needsAttention(d.who!, T)).toBe(true); expect(d.body).toBeTruthy(); }
    expect(countOf(all, "Drafts")).toBe(drafts.length);
    // Listed as they come: whoever was in Roam most lately first, not by id.
    expect(ids(msgRows(all, shown({ list: "Drafts" })))).toEqual(ids(drafts));
    expect(countOf(all, "Bounced")).toBe(1);
    expect(countOf(all, "Sent")).toBe(0);
  });
  it("says Read and Not read, never for an email, and names the furthest thing that happened", () => {
    expect(seenOf(get("m-app"))).toBe("Yes");
    expect(seenOf(get("m-mail"))).toBe("");
    expect(outcomeOf(get("m-app"), true)).toBe("Came back");
    expect(outcomeOf(get("m-app"), false)).toBe("Read");
    expect(outcomeOf(get("m-ai"), true)).toBe("Not read");
    expect(outcomeOf(get("m-bounce"), true)).toBe("");
    expect(outcomeOf(get("h2"), true)).toBe("Replied");
    expect(outcomeOf(get("i2"), true)).toBe("Joined");
    expect(outcomeOf(get("i1"), true)).toBe("Not joined");
    expect(noteOf(get("m-app"), true)!.text).toMatch(/^Read · Came back/);
    expect(noteOf(get("m-ai"), true)!.text).toMatch(/^Not read yet/);
    expect(noteOf(get("m-bounce"), true)).toEqual({ text: "This email did not arrive.", bad: true });
    expect(noteOf(get("h1"), true)!.text).toBe("You have not replied.");
    for (const x of all) expect(`${noteOf(x, true)?.text} ${outcomeOf(x, true)}`).not.toMatch(/seen/i);
  });
  it("the Filter menu: every break is a filter, and each one keeps only its own", () => {
    for (const b of FILTER_BREAKS) expect(FILTERS).toContain(b);
    const kept = (f: (typeof FILTERS)[number]) => ids(all.filter((x) => x.kind !== "waiting" && passes(x, f, true))).sort();
    expect(kept("Unread")).toEqual(["h1", "h4"]);
    expect(kept("Read by them")).toEqual(["h3", "m-app"]);
    expect(kept("Came back")).toEqual(["m-app"]);
    expect(kept("Replied")).toEqual(["h2"]);
    expect(kept("Bounced")).toEqual(["m-bounce"]);
    expect(kept("Help chat")).toEqual(["h1", "h2", "h4"]);
    expect(kept("AI")).toEqual(["m-ai"]);
    expect(sourceOf(get("i1"))).toBe("Email");
  });
  it("a folder's rows: newest first, the second tab, a search across every folder, and columns that sort with blanks last", () => {
    expect(ids(msgRows(all, shown()))).toEqual(["h1", "h4", "h2"]);
    expect(ids(msgRows(all, shown({ oldest: true })))).toEqual(["h2", "h4", "h1"]);
    expect(secondTab("Inbox")).toBe("Unread");
    expect(secondTab("Sent")).toBe("Not read");
    expect(ids(msgRows(all, shown({ second: true })))).toEqual(["h1", "h4"]);
    expect(ids(msgRows(all, shown({ list: "In Roam", second: true })))).toEqual(["h5"]);
    // In the Inbox, and it still finds a sent email by its subject.
    expect(ids(msgRows(all, shown({ lower: "zebra" })))).toEqual(["m-mail"]);
    const byWhat = msgRows(all, shown({ list: "Sent", by: "what", cols: true })).map((x) => outcomeOf(x, true));
    expect(byWhat.filter(Boolean)).toEqual(byWhat.filter(Boolean).slice().sort());
    expect(byWhat.indexOf("")).toBe(byWhat.filter(Boolean).length);
    // Narrow, there are no headings to sort by: the order is by date whatever was chosen before.
    expect(ids(msgRows(all, shown({ list: "Sent", by: "what", cols: false })))).toEqual(ids(msgRows(all, shown({ list: "Sent" }))));
  });
  it("dates read as Outlook's: a time today, a weekday this week, the day before that", () => {
    expect(whenShort(get("m-ai"), T)).toMatch(/^\d{1,2}:\d\d (AM|PM)$/);
    expect(whenShort(get("m-app"), T)).toMatch(/^Tue \d{1,2}:\d\d (AM|PM)$/);
    expect(whenShort(get("m-mail"), T)).toBe("15 Dec");
    expect(whenShort(waiting(m)[0], T)).toBe("");
    expect(groupOf(get("m-ai"), T)).toBe("Today");
    expect(groupOf(get("h4"), T)).toBe("Yesterday");
    expect(groupOf(get("m-app"), T)).toBe("This week");
    expect(groupOf(get("m-mail"), T)).toBe("Last week");
    expect(groupOf(waiting(m)[0], T)).toBe("Not sent");
  });
  it("a conversation is everything else with the same person, without drafts", () => {
    expect(ids(threadOf(all, get("h1"))).sort()).toEqual(["m-app", "m-mail"]);
    expect(ids(threadOf(all, get("h2"))).sort()).toEqual(["h3", "i2", "m-bounce"]);
    // An invite to someone who is not in Roam is on its own.
    expect(threadOf(all, get("i1"))).toEqual([]);
  });
  it("an email opens as the email that was sent; anything else has no email to show", () => {
    expect(subjectLine(get("m-mail"))).toBe("Zebra crossing");
    expect(subjectLine(get("m-app"))).toBe("Plan");
    expect(subjectLine(get("h1"))).toBe("Help chat");
    expect(mailHtml(get("m-mail"))).toContain("Hi, m-mail");
    expect(mailHtml(get("i1"))).toContain("A trip");
    expect(mailHtml(get("m-app"))).toBeNull();
    expect(mailHtml(get("h1"))).toBeNull();
  });
  it("the list's width: his own when he dragged it, never under 300 or over what leaves the open message room", () => {
    expect(listWidth(null, 1500, true)).toBe(640);
    expect(listWidth(null, 1100, false)).toBe(390);
    expect(listWidth(120, 1500, true)).toBe(300);
    expect(listWidth(2000, 1500, true)).toBe(960);
    expect(listWidth(null, 1500, true)).toBeGreaterThanOrEqual(COLS_FROM);
    expect(listWidth(null, 1100, false)).toBeLessThan(COLS_FROM);
  });
});

describe("email sent to admin@planwithroam.com", () => {
  const mail = [
    { id: "mail-1", from: A.email!.toUpperCase().toLowerCase(), name: "Typed Name", subject: "Re: Zebra crossing", body: "Thanks!", at: at(8), read: false },
    { id: "mail-2", from: A.email!, name: "x", subject: "Before", body: "Earlier", at: at(12), read: false },
    { id: "mail-3", from: "stranger@example.com", name: "A Stranger", subject: "Partnership", body: "Hello", at: at(1), read: false },
    { id: "mail-4", from: "seen@example.com", name: "Seen", subject: "Opened in Outlook", body: "Hello", at: at(1), read: true },
  ];
  const s2 = { ...snap, help: [], mail }, m2 = buildModel(s2, T, []), all2 = allMessages(m2, s2), g = (id: string) => all2.find((x) => x.id === id)!;
  it("lands in the Inbox as an email from the person with that address", () => {
    expect(g("mail-1")).toMatchObject({ kind: "in", channel: "email", unread: true, answered: null });
    expect(g("mail-1").who?.id).toBe(A.id);
    expect(inMsgList(g("mail-1"), "Inbox")).toBe(true);
    expect(subjectLine(g("mail-1"))).toBe("Re: Zebra crossing");
    expect(sourceOf(g("mail-1"))).toBe("Email");
    expect(isChat(g("mail-1"))).toBe(false);
    expect(passes(g("mail-1"), "Email", true)).toBe(true);
    expect(passes(g("mail-1"), "Help chat", true)).toBe(false);
  });
  it("is answered by his next email to them, and cleared by opening it in Outlook", () => {
    // m-mail went 9 days ago: after mail-2 (12 days), before mail-1 (8 days).
    expect(g("mail-2")).toMatchObject({ unread: false, answered: at(9) });
    expect(g("mail-4").unread).toBe(false);
    expect(countOf(all2, "Inbox")).toBe(2);
  });
  it("someone with no account can be read, and answered from the mailbox", () => {
    expect(g("mail-3")).toMatchObject({ who: null, name: "A Stranger", email: "stranger@example.com" });
    expect(canReply(g("mail-3"))).toBe(true);
    expect(canReply(g("mail-1"))).toBe(true);
    expect(noteOf(g("mail-3"), true)?.text).toBe("You have not replied.");
    expect(isMailIn(g("mail-3"))).toBe(true);
    expect(mailHtml(g("mail-1"))).toBeNull();
  });
});

describe("his replies under an email (1 Jan 2027)", () => {
  const T0 = at(1, 14), r1 = at(1, 16), r2 = at(0, 9);
  const mail = [
    { id: "mail-x", from: A.email!.toLowerCase(), name: "A", subject: "Re: Your trip is waiting", body: "Can I add a hotel?", at: T0, read: true, answered: r1, replies: [{ at: r1, body: "Yes, upload it." }, { at: r2, body: "Did that work?" }] },
    // A second email of theirs in the same thread carries the same answers.
    { id: "mail-y", from: A.email!.toLowerCase(), name: "A", subject: "Re: Your trip is waiting", body: "One more thing", at: at(1, 15), read: true, answered: r1, replies: [{ at: r1, body: "Yes, upload it." }, { at: r2, body: "Did that work?" }] },
    { id: "mail-z", from: "stranger@example.com", name: "Stranger", subject: "Hello", body: "Do you have an agent plan?", at: T0, read: true, answered: r1, replies: [{ at: r1, body: "Not yet." }] },
  ];
  // One of the answers to A went out through Roam and is already kept as a message of his.
  const s3 = { ...snap, help: [], mail, messages: [...snap.messages, sent("kept", A.id, { channel: "email", step: "Note", subject: "Re: Your trip is waiting", body: "Did that work?", on: r2.slice(0, 10), at: new Date(Date.parse(r2) + 20_000).toISOString() })] };
  const m3 = buildModel(s3, T, []), all3 = allMessages(m3, s3), one = (id: string) => all3.find((x) => x.id === id);

  it("each reply is a sent email in the same conversation, said once", () => {
    const fromBox = all3.filter((x) => x.fromBox);
    expect(fromBox.map((x) => [x.email, x.body])).toEqual(expect.arrayContaining([[A.email!.toLowerCase(), "Yes, upload it."], ["stranger@example.com", "Not yet."]]));
    expect(fromBox.length).toBe(2);
    expect(fromBox.every((x) => x.kind === "sent" && x.channel === "email" && /^re:/i.test(x.subject ?? ""))).toBe(true);
  });
  it("shows under the email it answers, for someone with an account and for a stranger", () => {
    expect(threadOf(all3, one("mail-x")!).map((x) => x.body)).toEqual(expect.arrayContaining(["Yes, upload it.", "Did that work?"]));
    expect(threadOf(all3, one("mail-z")!).map((x) => x.body)).toEqual(["Not yet."]);
  });
  it("is listed in Sent, and is drawn as its own words, not as a Roam email", () => {
    const r = all3.find((x) => x.fromBox)!;
    expect(inMsgList(r, "Sent")).toBe(true);
    expect(mailHtml(r)).toBeNull();
  });
});

describe("which conversation a message belongs to (1 Jan 2027)", () => {
  const mail = [
    { id: "c1", from: A.email!.toLowerCase(), name: "A", subject: "RE: Fw: Your trip is waiting", body: "One", at: at(1, 14), read: true, answered: at(1, 16), replies: [{ at: at(1, 16), body: "Answer" }] },
    { id: "c2", from: A.email!.toLowerCase(), name: "A", subject: "Something else", body: "Two", at: at(1, 15), read: true },
    { id: "c3", from: B.email!.toLowerCase(), name: "B", subject: "Your trip is waiting", body: "Three", at: at(1, 15), read: true },
  ];
  const s4 = { ...snap, mail }, m4 = buildModel(s4, T, []), all4 = allMessages(m4, s4), one = (id: string) => all4.find((x) => x.id === id)!;
  it("one person's emails on one subject, whatever Re: or Fw: is in front", () => {
    expect(convOf(all4, one("c1")).map((x) => x.body)).toEqual(["Answer"]);
    expect(convKey(one("c1"))).not.toBe(convKey(one("c2")));
    expect(convKey(one("c1"))).not.toBe(convKey(one("c3")));
  });
  it("a Help chat is one conversation per person and trip; a message in Roam, an invite and a draft stand alone", () => {
    expect(convOf(all4, one("h2")).map((x) => x.id)).toEqual(["h3"]);
    expect(convKey(one("h4"))).not.toBe(convKey(one("h5")));
    expect(convOf(all4, one("m-app"))).toEqual([]);
    expect(convOf(all4, one("i1"))).toEqual([]);
    const draft = all4.find((x) => x.kind === "waiting")!;
    expect(convKey(draft)).toBe(draft.id);
  });
});
