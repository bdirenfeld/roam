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
  it("comes back to the same list after opening a trip", () => {
    show(); fireEvent.click(screen.getByRole("button", { name: "Trips" }));
    cleanup(); show();
    expect(screen.getByRole("button", { name: "Trips" }).getAttribute("aria-pressed")).toBe("true");
  });
});
