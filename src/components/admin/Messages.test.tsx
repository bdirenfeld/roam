// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, within, waitFor } from "@testing-library/react";
import AdminApp from "./AdminApp";
import { madeUp } from "./fixture";
import { buildModel, type Snapshot } from "@/lib/admin/model";
import { waiting } from "@/lib/admin/messages";

const T = "2026-12-24", base = madeUp(120, T), inn = base.people.filter((p) => p.in), NONE: string[] = [];
const at = (ago: number, hour = 15) => new Date(Date.parse(`${T}T${String(hour).padStart(2, "0")}:00:00Z`) - ago * 86_400_000).toISOString();
const snapshot: Snapshot = {
  ...base, tracked: true,
  messages: [{ id: "m1", user: inn[1].id, trip: null, step: "Plan", channel: "email", subject: "Your trip", body: "Hi there", status: "sent", on: at(2).slice(0, 10), at: at(2), read: false }],
  help: [
    { id: "h1", user: inn[0].id, trip: null, admin: false, body: "The map won't load on my phone", at: at(0, 14) },
    { id: "h2", user: inn[1].id, trip: null, admin: false, body: "Thanks, that fixed it.", at: at(3, 14) },
    { id: "h3", user: inn[1].id, trip: null, admin: true, body: "Glad to hear it.", at: at(3, 20), read: true },
  ],
};
const drafts = waiting(buildModel(snapshot, T, []));

let reply: () => Response;
const sent: { url: string; body: Record<string, unknown> }[] = [];
beforeEach(() => {
  sessionStorage.clear(); localStorage.clear(); sent.length = 0; reply = () => new Response("{}");
  window.matchMedia = ((q: string) => ({ matches: window.innerWidth >= Number(/(\d+)px/.exec(q)?.[1] ?? 0), addEventListener() {}, removeEventListener() {} })) as never;
  window.scrollTo = (() => {}) as never;
  vi.stubGlobal("fetch", async (url: string, o?: RequestInit) => { sent.push({ url, body: JSON.parse(String(o?.body ?? "{}")) }); return reply(); });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const show = (width = 1500) => {
  Object.defineProperty(window, "innerWidth", { value: width, configurable: true });
  render(<AdminApp snapshot={snapshot} today={T} leaveOut={NONE} waiting={0} />);
  fireEvent.click(screen.getByRole("button", { name: /^Messages/ }));
};
const el = (q: string) => document.querySelector<HTMLElement>(q), pane = () => within(el(".g-rp")!), bar = () => within(el(".g-rb")!);
const folder = (name: string) => within(el(".g-fp")!).getByRole("button", { name: new RegExp(`^${name}`) });
const write = (text: string) => fireEvent.change(screen.getByRole("textbox", { name: "Message" }), { target: { value: text } });

describe("the Messages page", () => {
  it("the tab counts what waits for an answer; Reply writes in place and Send answers in the Help chat", async () => {
    show();
    const tab = screen.getByRole("button", { name: /^Messages/ });
    expect(tab.querySelector(".g-ct")!.textContent).toBe("1");
    // The newest in the Inbox is open without a click.
    expect(pane().getByText("The map won't load on my phone")).toBeTruthy();
    expect(pane().getByText("You have not replied.")).toBeTruthy();
    fireEvent.click(bar().getByRole("button", { name: "Reply" }));
    expect(el(".g-rp .g-cmp")).toBeTruthy();
    write("Try closing and opening Roam again.");
    fireEvent.click(pane().getByRole("button", { name: "Send" }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0].url).toBe("/api/help/reply");
    expect(sent[0].body).toMatchObject({ userId: inn[0].id, tripId: null, body: "Try closing and opening Roam again." });
    await waitFor(() => expect(pane().getByText(/^You replied/)).toBeTruthy());
    expect(el(".g-cmp")).toBeNull();
    expect(tab.querySelector(".g-ct")).toBeNull();
    // His answer is part of the conversation: its arrow in the list opens it.
    const row = Array.from(document.querySelectorAll<HTMLElement>(".g-cv")).find((d) => d.textContent?.includes("The map won't load"))!;
    fireEvent.click(row.querySelector<HTMLElement>(".g-car")!);
    expect(within(row).getByText("Try closing and opening Roam again.")).toBeTruthy();
  });
  it("a send that fails says so and keeps the words", async () => {
    show();
    reply = () => new Response(JSON.stringify({ error: "Couldn't send that. Try again." }), { status: 503 });
    fireEvent.click(pane().getByRole("button", { name: "Reply" }));
    write("Still here");
    fireEvent.click(pane().getByRole("button", { name: "Send" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Couldn't send that. Try again."));
    expect((screen.getByRole("textbox", { name: "Message" }) as HTMLTextAreaElement).value).toBe("Still here");
    expect(pane().getByText("You have not replied.")).toBeTruthy();
  });
  it("Drafts: Send goes the way the draft says, to that person; Delete sets them aside", async () => {
    show();
    expect(drafts.length).toBeGreaterThan(1);
    expect(folder("Drafts").textContent).toBe(`Drafts${drafts.length}`);
    fireEvent.click(folder("Drafts"));
    const first = drafts[0];
    expect(el(".g-rp h2")!.textContent).toBe(first.subject ?? first.step);
    fireEvent.click(bar().getByRole("button", { name: "Send" }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0].url).toBe(first.channel === "email" ? "/api/admin/email" : "/api/admin/message");
    expect(JSON.stringify(sent[0].body)).toContain(first.user);
    expect(JSON.stringify(sent[0].body)).toContain(first.step);
    await waitFor(() => expect(folder("Drafts").textContent).toBe(`Drafts${drafts.length - 1}`));
    fireEvent.click(bar().getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]).toMatchObject({ url: "/api/admin/person", body: { id: drafts[1].user, action: "skip", value: drafts[1].step } });
    await waitFor(() => expect(folder("Drafts").textContent).toBe(`Drafts${drafts.length - 2}`));
  });
  it("New message: pick a person by name, and it goes as his own words", async () => {
    show();
    fireEvent.click(bar().getByRole("button", { name: "New message" }));
    expect(pane().getByRole("button", { name: "Send" }).hasAttribute("disabled")).toBe(true);
    fireEvent.change(screen.getByRole("textbox", { name: "To" }), { target: { value: inn[2].email } });
    fireEvent.click(within(el(".g-whos")!).getAllByRole("button")[0]);
    expect(within(el(".g-seg")!).getByRole("button", { name: "In Roam" }).getAttribute("aria-pressed")).toBe("true");
    write("A word from me");
    fireEvent.click(pane().getByRole("button", { name: "Send" }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0].url).toBe("/api/admin/message");
    expect((sent[0].body.messages as Record<string, unknown>[])[0]).toMatchObject({ userId: inn[2].id, step: "Note", body: "A word from me", wording: "Own" });
  });
  it("wide, the list is in columns under headings; narrower, each message is stacked and there are none", () => {
    show(1500);
    expect(el(".g-hd5")).toBeTruthy();
    expect(el(".g-mi.g-row")).toBeTruthy();
    cleanup();
    show(1100);
    expect(el(".g-hd5")).toBeNull();
    expect(el(".g-mi")).toBeTruthy();
    expect(el(".g-mi.g-row")).toBeNull();
  });
  it("the Filter menu has a line between its groups, and a filter keeps only its own", () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    expect(document.querySelectorAll(".g-pop hr")).toHaveLength(4);
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Replied" }));
    expect(document.querySelectorAll(".g-mi")).toHaveLength(1);
    expect(el(".g-mi")!.textContent).toContain("Thanks, that fixed it.");
  });
  it("on a phone: the folder is the heading, a message opens over the list, and Reply opens a box at the bottom", () => {
    show(375);
    expect(el(".g-rb")).toBeNull();
    expect(el(".g-fp")).toBeNull();
    expect(screen.getByRole("button", { name: "Inbox" }).getAttribute("aria-haspopup")).toBe("dialog");
    expect(el(".g-sheet")).toBeNull();
    fireEvent.click(document.querySelectorAll<HTMLElement>(".g-mi")[0]);
    expect(within(el(".g-sheet")!).getByText("The map won't load on my phone")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Reply to / }));
    expect(el(".g-qbar textarea")).toBeTruthy();
    expect(el(".g-cmp")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(el(".g-qbar")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(el(".g-sheet")).toBeNull();
    expect(screen.getByRole("button", { name: "New message" }).className).toBe("g-fab");
  });
});

describe("an email from someone with no account", () => {
  it("can be read, and the reply goes out from the mailbox, to nobody Roam chose", async () => {
    Object.defineProperty(window, "innerWidth", { value: 1500, configurable: true });
    const withMail: Snapshot = { ...snapshot, help: [], mail: [{ id: "mail-1", from: "stranger@example.com", name: "A Stranger", subject: "A question", body: "Do you have a version for agents?", at: at(0, 14), read: false }] };
    render(<AdminApp snapshot={withMail} today={T} leaveOut={NONE} waiting={0} />);
    fireEvent.click(screen.getByRole("button", { name: /^Messages/ }));
    fireEvent.click(within(el(".g-mid")!).getByText("A Stranger"));
    expect(pane().getByText("Do you have a version for agents?")).toBeTruthy();
    expect((bar().getByRole("button", { name: "Reply" }) as HTMLButtonElement).disabled).toBe(false);
    const sent: { url: string; body: unknown }[] = [];
    vi.stubGlobal("fetch", async (url: string, init?: { body?: string }) => { sent.push({ url, body: JSON.parse(init?.body ?? "{}") }); return new Response(JSON.stringify({ sent: true })); });
    fireEvent.click(bar().getByRole("button", { name: "Reply" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Message" }), { target: { value: "Yes, write to me." } });
    fireEvent.click(pane().getByRole("button", { name: "Send" }));
    await waitFor(() => expect(sent).toEqual([{ url: "/api/admin/mail-reply", body: { id: "mail-1", body: "Yes, write to me." } }]));
    await waitFor(() => expect(pane().getByText(/^You replied/)).toBeTruthy());
  });
});

describe("conversations in the list, as classic Outlook groups them (1 Jan 2027)", () => {
  const chat = () => Array.from(document.querySelectorAll<HTMLElement>(".g-cv")).find((d) => d.textContent?.includes("Thanks, that fixed it."))!;
  it("a conversation is one row with an arrow; a lone message has none", () => {
    show();
    const arrow = chat().querySelector<HTMLElement>(".g-car")!;
    expect(arrow.getAttribute("aria-expanded")).toBe("false");
    expect(chat().querySelectorAll(".g-kid").length).toBe(0);
    const lone = Array.from(document.querySelectorAll<HTMLElement>(".g-cv")).find((d) => d.textContent?.includes("The map won't load"))!;
    expect(lone.querySelector(".g-car")).toBeNull();
  });
  it("the arrow lists every message under it, his own in the Sent Items style, and a click reads that one", () => {
    show();
    fireEvent.click(chat().querySelector<HTMLElement>(".g-car")!);
    const kids = Array.from(chat().querySelectorAll<HTMLElement>(".g-kid"));
    expect(kids.length).toBe(2);
    expect(kids[0].className).not.toContain("g-away");
    expect(kids[1].className).toContain("g-away");
    expect(within(kids[1]).getByText("Sent Items")).toBeTruthy();
    fireEvent.click(kids[1]);
    expect(pane().getByText("Glad to hear it.")).toBeTruthy();
    // The rest of the conversation sits under the open message as Outlook quotes it: From, Sent, To, Subject, then the words.
    expect(el(".g-th")).toBeNull();
    const quoted = within(el(".g-rp .g-quote")!);
    expect(quoted.getByText("From:")).toBeTruthy();
    expect(quoted.getByText("Subject:")).toBeTruthy();
    expect(quoted.getByText("Thanks, that fixed it.")).toBeTruthy();
    fireEvent.click(chat().querySelector<HTMLElement>(".g-car")!);
    expect(chat().querySelectorAll(".g-kid").length).toBe(0);
  });
  it("Drafts and the phone keep their plain list", () => {
    show();
    fireEvent.click(folder("Drafts"));
    expect(document.querySelector(".g-car")).toBeNull();
    cleanup();
    show(390);
    expect(document.querySelector(".g-car")).toBeNull();
  });
});
