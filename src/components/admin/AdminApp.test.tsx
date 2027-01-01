// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, within, waitFor } from "@testing-library/react";
import AdminApp from "./AdminApp";
import { madeUp } from "./fixture";

const T = "2026-12-24", snapshot = madeUp(120, T), NONE: string[] = [];
let reply: () => Response;
const sent: { url: string; body: Record<string, unknown> }[] = [];
beforeEach(() => {
  sessionStorage.clear(); sent.length = 0; reply = () => new Response("{}");
  window.matchMedia = (() => ({ matches: true, addEventListener() {}, removeEventListener() {} })) as never;
  window.scrollTo = (() => {}) as never;
  vi.stubGlobal("fetch", async (url: string, o?: RequestInit) => {
    if (!o?.body) return new Response(JSON.stringify({ days: [], saved: [] }));
    sent.push({ url, body: JSON.parse(String(o.body)) });
    return reply();
  });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const show = () => render(<AdminApp snapshot={snapshot} today={T} leaveOut={NONE} waiting={2} />);
const pane = () => within(document.querySelector<HTMLElement>(".pane")!);
const rows = () => document.querySelectorAll("tbody tr").length;

describe("the admin", () => {
  it("opens on the dashboard, and Stuck at opens that many people", () => {
    show();
    const plan = Array.from(document.querySelectorAll<HTMLElement>(".sk")).find((b) => b.textContent!.startsWith("Plan"))!;
    const n = Number(plan.querySelector("b")!.textContent);
    expect(n).toBeGreaterThan(0);
    fireEvent.click(plan);
    expect(rows()).toBe(Math.min(n, 60));
    expect(screen.getByRole("link", { name: "Feedback · 2" }).getAttribute("href")).toBe("/admin/feedback");
  });
  it("Autopilot is one switch on Stuck at: saved when flipped, and put back when the save fails", async () => {
    show();
    const sw = within(document.querySelector<HTMLElement>("#need")!).getByRole("switch", { name: "Autopilot" });
    expect(sw.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(sw);
    expect(sw.getAttribute("aria-checked")).toBe("true");
    await waitFor(() => expect(sent).toEqual([{ url: "/api/admin/autopilot", body: { on: true } }]));
    reply = () => new Response(JSON.stringify({ error: "no" }), { status: 503 });
    fireEvent.click(sw);
    await waitFor(() => expect(sent.length).toBe(2));
    await waitFor(() => expect(sw.getAttribute("aria-checked")).toBe("true"));
    cleanup();
    render(<AdminApp snapshot={snapshot} today={T} leaveOut={NONE} waiting={0} autopilot />);
    expect(screen.getByRole("switch", { name: "Autopilot" }).getAttribute("aria-checked")).toBe("true");
  });
  it("says why Autopilot stopped itself, until it is switched on", () => {
    render(<AdminApp snapshot={snapshot} today={T} leaveOut={NONE} waiting={0} stopped={{ reason: "3 of 40 emails bounced this week", at: "2026-12-23T14:00:00Z" }} />);
    const box = within(document.querySelector<HTMLElement>("#need")!);
    expect(box.getByText("Autopilot stopped itself 23 Dec: 3 of 40 emails bounced this week")).toBeTruthy();
    fireEvent.click(box.getByRole("switch", { name: "Autopilot" }));
    expect(box.queryByText(/stopped itself/)).toBeNull();
  });
  it("on, one row says when the next run is and how many it writes to, and opens every message of it; off, there is no row", () => {
    render(<AdminApp snapshot={snapshot} today={T} leaveOut={NONE} waiting={0} autopilot next="2026-12-26T14:00:00.000Z" last={{ at: "2026-12-25T14:03:00Z", sent: 12, failed: 1 }} />);
    const box = within(document.querySelector<HTMLElement>("#need")!), row = box.getByRole("button", { name: /^Next run 26 Dec, 9–10 am/ });
    const n = +row.querySelector("b")!.textContent!.replace(",", "");
    expect(n).toBeGreaterThan(0);
    expect(document.querySelector<HTMLElement>("#need .ak.on")!.textContent).toBe("Last run 25 Dec: 12 sent, 1 didn’t go");
    fireEvent.click(row);
    const list = within(screen.getByRole("dialog", { name: "Next run 26 Dec, 9–10 am" })), rows = Array.from(document.querySelectorAll<HTMLElement>(".over button.rw.msg"));
    // One row for each message, however many people: how many, how they go, and the words once.
    expect(rows.length).toBeGreaterThan(1);
    expect(rows.length).toBeLessThanOrEqual(8);
    const count = (r: HTMLElement) => +r.querySelector("span")!.textContent!.match(/· ([\d,]+) (person|people)/)![1].replace(",", "");
    expect(rows.reduce((a, r) => a + count(r), 0)).toBe(n);
    for (const r of rows) {
      const [how, words] = Array.from(r.querySelectorAll("em")).map((e) => e.textContent!);
      expect(how).toMatch(/^[\d,]+ (by email|in Roam|through their AI)( · [\d,]+ (by email|in Roam|through their AI))*$/);
      expect((how.match(/[\d,]+/g) ?? []).reduce((a, x) => a + +x.replace(",", ""), 0)).toBe(count(r));
      // Nobody's name, trip, numbers or link in the words: a blank where they change.
      expect(words).toMatch(/^Hi \[first name\], /);
      expect(words).not.toMatch(/\d|https?:/);
    }
    // No names until a row is opened; then that row's, forty at most and how many more.
    expect(document.querySelectorAll(".over .rw.nm").length).toBe(0);
    const big = [...rows].sort((a, b) => count(b) - count(a))[0];
    fireEvent.click(big);
    expect(big.getAttribute("aria-expanded")).toBe("true");
    expect(document.querySelectorAll(".over .rw.nm").length).toBe(Math.min(count(big), 40));
    if (count(big) > 40) expect(list.getByText(`and ${count(big) - 40} more`)).toBeTruthy();
    // A name opens that person's box over the list; closing it leaves the list as it was.
    const one = document.querySelector<HTMLElement>(".over button.rw.nm")!, who = one.querySelector("span:not(.av)")!.textContent!;
    fireEvent.click(one);
    const card = screen.getByRole("dialog", { name: who });
    expect(within(card).getAllByText(who).length).toBeGreaterThan(0);
    fireEvent.click(within(card).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog", { name: who })).toBeNull();
    expect(big.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(big);
    expect(document.querySelectorAll(".over .rw.nm").length).toBe(0);
    fireEvent.click(list.getByRole("button", { name: "Close" }));
    fireEvent.click(screen.getByRole("switch", { name: "Autopilot" }));
    expect(box.queryByRole("button", { name: /^Next run/ })).toBeNull();
  });
  it("switched on, says straight away when it first runs", () => {
    show();
    const box = within(document.querySelector<HTMLElement>("#need")!);
    expect(box.queryByRole("button", { name: /^Next run/ })).toBeNull();
    fireEvent.click(screen.getByRole("switch", { name: "Autopilot" }));
    expect(box.getByRole("button", { name: /^Next run \d+ \w+, \d+( am)?–\d+ [ap]m/ })).toBeTruthy();
  });
  it("a list opened from the Dashboard has a way back to it: a button, and the phone's own Back", async () => {
    show();
    const pressed = () => screen.getAllByRole("button", { pressed: true }).map((b) => b.textContent).filter((t) => ["Dashboard", "People"].includes(t ?? ""));
    expect(screen.queryByRole("button", { name: "Back to Dashboard" })).toBeNull();
    fireEvent.click(within(document.querySelector<HTMLElement>("#need")!).getByRole("button", { name: /^Plan/ }));
    expect(pressed()).toEqual(["People"]);
    expect(screen.getByRole("button", { name: "Back to Dashboard" })).toBeTruthy();
    // The phone's Back button, or the one on the page (which presses it).
    fireEvent.click(screen.getByRole("button", { name: "Back to Dashboard" }));
    await waitFor(() => expect(pressed()).toEqual(["Dashboard"]));
    // Going to People by the tab is not coming from the Dashboard: no Back.
    fireEvent.click(screen.getByRole("button", { name: "People" }));
    expect(screen.queryByRole("button", { name: "Back to Dashboard" })).toBeNull();
  });
  it("counts who Autopilot would write to, leave alone and never write to", () => {
    show();
    const line = document.querySelector<HTMLElement>("#need .ak")!.textContent!, n = line.match(/[\d,]+/g)!.map((x) => +x.replace(",", ""));
    expect(line).toMatch(/^Write to [\d,]+Leave alone [\d,]+Not a customer [\d,]+$/);
    expect(n.reduce((a, b) => a + b, 0)).toBe(snapshot.people.length);
  });
  it("a swipe or an arrow key turns a tile's view to the next tile, and the dots say which", () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: /^New sign-ups/ }));
    const card = () => within(document.querySelector<HTMLElement>(".over")!), on = () => card().getAllByRole("button", { pressed: true }).map((b) => b.getAttribute("aria-label")).filter((x) => ["New sign-ups", "Active users", "Came back", "New customers"].includes(x ?? ""));
    expect(on()).toEqual(["New sign-ups"]);
    const sw = document.querySelector<HTMLElement>(".over .card")!;
    fireEvent.touchStart(sw, { touches: [{ clientX: 300, clientY: 200 }] });
    fireEvent.touchEnd(sw, { changedTouches: [{ clientX: 120, clientY: 210 }] });
    expect(on()).toEqual(["Active users"]);
    // Scrolling the list is not a swipe.
    fireEvent.touchStart(sw, { touches: [{ clientX: 300, clientY: 400 }] });
    fireEvent.touchEnd(sw, { changedTouches: [{ clientX: 220, clientY: 100 }] });
    expect(on()).toEqual(["Active users"]);
    fireEvent.keyDown(document, { key: "ArrowLeft" });
    expect(on()).toEqual(["New sign-ups"]);
    fireEvent.click(card().getByRole("button", { name: "New customers" }));
    expect(on()).toEqual(["New customers"]);
  });
  it("Not now is saved, and stays put when the save fails", async () => {
    show();
    fireEvent.click(Array.from(document.querySelectorAll<HTMLElement>(".sk")).find((b) => b.textContent!.startsWith("Plan"))!);
    reply = () => new Response(JSON.stringify({ error: "Couldn't save that. Try again." }), { status: 503 });
    fireEvent.click(pane().getByRole("button", { name: "Not now" }));
    expect((await pane().findByRole("alert")).textContent).toBe("Couldn't save that. Try again.");
    expect(pane().queryByRole("button", { name: "Bring this back" })).toBeNull();
    reply = () => new Response("{}");
    fireEvent.click(pane().getByRole("button", { name: "Not now" }));
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1].body).toMatchObject({ action: "skip", value: "Plan" });
  });
  const openPlan = () => fireEvent.click(Array.from(document.querySelectorAll<HTMLElement>(".sk")).find((b) => b.textContent!.startsWith("Plan"))!);
  it("sends the words on screen, once, and keeps them in the history", async () => {
    show(); openPlan();
    fireEvent.change(pane().getByLabelText("Message"), { target: { value: "Hi, Plan my trip can help: https://planwithroam.com/trips/new" } });
    fireEvent.click(pane().getByRole("button", { name: "Preview" }));
    expect(pane().getByRole("dialog", { name: "Message from Roam" }).textContent).toContain("Hi, Plan my trip can help.");
    fireEvent.click(pane().getByRole("button", { name: "Send in Roam" }));
    expect(await pane().findByText("✓ Sent 24 Dec")).toBeTruthy();
    expect(document.querySelector(".pane .msg")!.textContent).toBe("Hi, Plan my trip can help.24 Dec");
    expect(pane().queryByRole("button", { name: "Send in Roam" })).toBeNull();
    expect(sent[0]).toMatchObject({ url: "/api/admin/message", body: { messages: [{ step: "Plan", body: "Hi, Plan my trip can help: https://planwithroam.com/trips/new", wording: "Own" }] } });
  });
  it("never says sent when it wasn't", async () => {
    show(); openPlan();
    reply = () => new Response(JSON.stringify({ error: "Couldn't send that. Try again." }), { status: 503 });
    fireEvent.click(pane().getByRole("button", { name: "Send in Roam" }));
    expect((await pane().findByRole("alert")).textContent).toBe("Couldn't send that. Try again.");
    expect(pane().getByRole("button", { name: "Send in Roam" })).toBeTruthy();
  });
  it("emails someone who never signed in, and anyone else on request", async () => {
    show();
    fireEvent.click(Array.from(document.querySelectorAll<HTMLElement>(".sk")).find((b) => b.textContent!.startsWith("Sign in"))!);
    expect(pane().queryByRole("button", { name: /In Roam|Send in Roam|Preview|Copy/ })).toBeNull();
    expect((pane().getByLabelText("Subject") as HTMLInputElement).value).toBe("Daniel, your Roam account is ready");
    fireEvent.click(pane().getByRole("button", { name: "Send email" }));
    expect(await pane().findByText("✓ Sent 24 Dec")).toBeTruthy();
    expect(sent[0]).toMatchObject({ url: "/api/admin/email", body: { step: "Sign in", subject: "Daniel, your Roam account is ready", body: expect.stringContaining("https://planwithroam.com"), wording: expect.stringMatching(/^[AB]$/) } });
    expect(document.querySelector(".pane .msg em")!.textContent).toBe("24 Dec · Email");
    fireEvent.click(Array.from(document.querySelectorAll<HTMLElement>(".rail button")).find((b) => b.textContent!.startsWith("First trip"))!);
    fireEvent.click(pane().getByRole("button", { name: "Email" }));
    fireEvent.change(pane().getByLabelText("Subject"), { target: { value: " " } });
    expect((pane().getByRole("button", { name: "Send email" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(pane().getByRole("button", { name: "In Roam" }));
    fireEvent.click(pane().getByRole("button", { name: "Send in Roam" }));
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1].url).toBe("/api/admin/message");
  });
  it("offers their AI only to someone who connected one, and keeps the words when switching", async () => {
    const seen = new Set<string>();
    show(); openPlan();
    for (const row of Array.from(document.querySelectorAll<HTMLElement>("table.pt tbody tr")).slice(0, 60)) {
      fireEvent.click(row);
      const has = !!pane().queryByText("AI connected"), ai = pane().queryByRole("button", { name: "AI" });
      expect(!!ai).toBe(has);
      expect(pane().getByRole("button", { name: "In Roam" }).getAttribute("aria-pressed")).toBe("true");
      seen.add(String(has));
      if (!ai) continue;
      fireEvent.change(pane().getByLabelText("Message"), { target: { value: "13 days to Rome: https://planwithroam.com/trips/new" } });
      fireEvent.click(ai);
      expect(pane().queryByLabelText("Subject")).toBeNull();
      expect((pane().getByLabelText("Message") as HTMLTextAreaElement).value).toContain("13 days to Rome");
      fireEvent.click(pane().getByRole("button", { name: "Send to their AI" }));
      await waitFor(() => expect(sent).toHaveLength(1));
      expect(sent[0]).toMatchObject({ url: "/api/admin/message", body: { by: "ai", messages: [{ step: "Plan" }] } });
      expect(document.querySelector(".pane .msg")!.textContent).toBe("13 days to Rome: https://planwithroam.com/trips/new24 Dec · AI");
      break;
    }
    expect(seen).toEqual(new Set(["true", "false"]));
  });
  it("Approve all asks first, then sends one each", async () => {
    show(); openPlan();
    const n = Number(/^(\d+) messages ready$/.exec(document.querySelector(".bt span")!.textContent!)![1]);
    // One box, not two: a shared key once drew it twice.
    expect(document.querySelectorAll(".bt")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Approve all" }));
    expect(sent).toHaveLength(0);
    expect(document.querySelector(".bt span")!.textContent).toBe(`Send ${n} now?`);
    fireEvent.click(screen.getByRole("button", { name: "Yes, send" }));
    await waitFor(() => expect(document.querySelector(".bt")).toBeNull());
    const list = sent[0].body.messages as { userId: string; wording: string }[];
    // The second wording is off until Brennan approves it.
    expect(new Set(list.map((x) => x.wording))).toEqual(new Set(["A"]));
    expect([sent.length, list.length, new Set(list.map((x) => x.userId)).size]).toEqual([1, n, n]);
  });
  it("filters people by where they live, and says who's on a trip", () => {
    show(); openPlan();
    const everyone = () => document.querySelector<HTMLElement>(".rail button:last-child")!;
    fireEvent.click(everyone());
    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    fireEvent.change(screen.getByLabelText("City"), { target: { value: "London, Ontario" } });
    const n = Number(/^Show ([\d,]+) /.exec(screen.getByRole("button", { name: /^Show / }).textContent!)![1].replace(",", ""));
    fireEvent.click(screen.getByRole("button", { name: /^Show / }));
    expect(n).toBeGreaterThan(0);
    expect(everyone().querySelector("small")!.textContent).toBe(String(n));
    expect(pane().getByText("London, Ontario, Canada")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Filter · 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    fireEvent.click(screen.getByRole("button", { name: "On a trip now" }));
    fireEvent.click(screen.getByRole("button", { name: /^Show / }));
    expect(pane().getByText(/^until /)).toBeTruthy();
  });
  it("filters people by where they came from, and says so on the card", () => {
    show(); fireEvent.click(screen.getByRole("button", { name: "People" }));
    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    fireEvent.change(screen.getByLabelText("Source"), { target: { value: "instagram-dm" } });
    fireEvent.click(screen.getByRole("button", { name: /^Show / }));
    expect(document.querySelector(".rail button:last-child small")!.textContent).toBe(String(snapshot.people.filter((p) => p.source === "instagram-dm").length));
    expect(pane().getByText("Instagram DM")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Filter · 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.getByRole("button", { name: /^Show 120 / })).toBeTruthy();
  });
  it("counts what happened after a message, by wording, only once that is known", () => {
    const p = snapshot.people.find((x) => x.in)!, base = { user: p.id, trip: null, step: "Plan", channel: "email", body: "Second words", status: "sent", on: "2026-12-01", read: false };
    const messages = [{ ...base, id: "m1", wording: "B", from: "2026-12-01T15:00:00Z", back: "2026-12-03T15:00:00Z", did: null }];
    const { unmount } = render(<AdminApp snapshot={{ ...snapshot, messages }} today={T} leaveOut={NONE} waiting={0} />); openPlan();
    expect(screen.queryByText(/^After a message/)).toBeNull(); unmount(); sessionStorage.clear();
    render(<AdminApp snapshot={{ ...snapshot, messages, tracked: true }} today={T} leaveOut={NONE} waiting={0} />); openPlan();
    const line = screen.getByRole("button", { name: /^Wording B/ });
    expect(line.textContent).toBe("Wording B · Email1 sent · 1 came back · 0 planned something");
    fireEvent.click(line); expect(line.textContent).toContain("Second words");
  });
  it("Block asks first", async () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "People" }));
    fireEvent.click(pane().getByRole("button", { name: "Flag as suspicious" }));
    fireEvent.click(await pane().findByRole("button", { name: "Block" }));
    expect(sent.map((x) => x.body.action)).toEqual(["flag"]);
    fireEvent.click(pane().getByRole("button", { name: /^Yes, block/ }));
    expect(await pane().findByRole("button", { name: "Unblock" })).toBeTruthy();
    expect(sent.map((x) => x.body.action)).toEqual(["flag", "block"]);
  });
  it("a bill is added in cents", async () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Money" }));
    fireEvent.click(screen.getByRole("button", { name: "Add a bill" }));
    fireEvent.change(screen.getByLabelText("What for"), { target: { value: "Hosting" } });
    fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "$1,028.50" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(await screen.findByText("Hosting")).toBeTruthy();
    expect(sent[0].body).toEqual({ month: "2026-12", what: "Hosting", amount: 102850 });
  });
  it("filters trips with one menu each, and offers only what the list has", () => {
    show(); fireEvent.click(screen.getByRole("button", { name: "Trips" }));
    const go = () => document.querySelector<HTMLElement>(".over .go")!, n = () => Number(/[\d,]+/.exec(go().textContent!)![0].replace(",", ""));
    const count = (l: string) => Number(Array.from(document.querySelectorAll(".rail button")).find((b) => b.textContent!.startsWith(l))!.querySelector("small")!.textContent!.replace(",", ""));
    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    const all = n();
    fireEvent.change(screen.getByLabelText("Missing"), { target: { value: "Flights" } });
    const some = n();
    expect(some).toBeGreaterThan(0); expect(some).toBeLessThan(all);
    fireEvent.change(screen.getByLabelText("Sort by"), { target: { value: "Trip date" } });
    fireEvent.click(go());
    expect(count("Upcoming")).toBe(some);
    fireEvent.click(Array.from(document.querySelectorAll<HTMLElement>(".rail button")).find((b) => b.textContent!.startsWith("Past"))!);
    fireEvent.click(screen.getByRole("button", { name: /^Filter/ }));
    expect(screen.queryByLabelText("Missing")).toBeNull();
    expect(screen.queryByLabelText("Leaves")).toBeNull();
    expect(n()).toBe(count("Past"));
  });
  it("comes back to the same list after opening a trip", () => {
    show(); fireEvent.click(screen.getByRole("button", { name: "Trips" }));
    cleanup(); show();
    expect(screen.getByRole("button", { name: "Trips" }).getAttribute("aria-pressed")).toBe("true");
  });
});

// The buttons on People are the stages, everyone counted once: the same word each row says (Brennan, 28 Dec 2026).
describe("the People buttons are the stages", () => {
  const open = () => { show(); fireEvent.click(screen.getByRole("button", { name: "People" })); };
  const rail = () => Array.from(document.querySelectorAll<HTMLElement>(".rail button"));
  const n = (b: HTMLElement) => Number(b.querySelector("small")!.textContent);
  const STAGE = ["Sign in", "First trip", "Plan", "Travel", "Next trip"];
  const stages = () => rail().filter((b) => STAGE.some((s) => b.textContent === `${s}${n(b)}`));

  it("each button's number is everyone whose row says that word, and together they are everyone", () => {
    open();
    expect(document.querySelector(".rail h3")!.textContent).toBe("Stage");
    expect(stages().reduce((sum, b) => sum + n(b), 0)).toBe(n(rail().find((b) => b.textContent!.startsWith("Everyone"))!));
    expect(stages().map((b) => b.textContent!.replace(/\d+$/, ""))).toContain("Travel");
    for (const label of stages().map((b) => b.textContent!.replace(/\d+$/, ""))) {
      const b = rail().find((x) => x.textContent!.replace(/\d+$/, "") === label)!;
      fireEvent.click(b);
      const said = Array.from(document.querySelectorAll("table.pt tbody tr")).map((r) => r.children[2].textContent);
      expect(said.length).toBe(Math.min(n(b), 60));
      expect(new Set(said)).toEqual(new Set([label]));
    }
  });
  it("a Dashboard row opens only its stuck people, under its own name, and can still be approved", () => {
    show();
    const plan = Array.from(document.querySelectorAll<HTMLElement>(".sk")).find((b) => b.textContent!.startsWith("Plan"))!, stuck = Number(plan.querySelector("b")!.textContent);
    fireEvent.click(plan);
    const mine = rail().find((b) => b.getAttribute("aria-pressed") === "true")!;
    expect(mine.textContent).toBe(`Stuck at Plan${stuck}`);
    expect(n(rail().find((b) => b.textContent!.startsWith("Plan"))!)).toBeGreaterThan(stuck);
    expect(screen.getByRole("button", { name: "Approve all" })).toBeTruthy();
  });
});
