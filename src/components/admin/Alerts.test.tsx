// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import AdminApp from "./AdminApp";
import { person, snap, trip } from "./fixture";
import type { SnapAlert } from "@/lib/admin/alerts";

const T = "2026-12-24", NONE: string[] = [];
const A: SnapAlert = { id: "a1", user: "p1", trip: "t1", kind: "advisory", source: "ca", country: "IT", before: "Exercise normal security precautions", after: "Avoid non-essential travel", link: "https://travel.gc.ca/destinations/italy" };
const sent: { url: string; body: Record<string, unknown> }[] = [];
beforeEach(() => {
  sessionStorage.clear(); sent.length = 0;
  window.matchMedia = (() => ({ matches: true, addEventListener() {}, removeEventListener() {} })) as never;
  window.scrollTo = (() => {}) as never;
  // Opening a person reads what they did lately; that is a read, not something sent.
  vi.stubGlobal("fetch", async (url: string, o?: RequestInit) => { if (!url.startsWith("/api/admin/activity")) sent.push({ url, body: JSON.parse(String(o?.body ?? "{}")) }); return new Response("{}"); });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const show = (alerts?: SnapAlert[]) => render(<AdminApp snapshot={snap([person({ last: T } as never)], [trip({ title: "Rome with the kids", filled: 8, worked: ["2026-12-01", "2026-12-20"] })], { alerts })} today={T} leaveOut={NONE} waiting={0} />);
const pane = () => within(document.querySelector<HTMLElement>(".pane")!);
const row = () => Array.from(document.querySelectorAll<HTMLElement>(".sk")).find((b) => b.textContent!.startsWith("Travel warning"));

describe("a travel warning in the admin", () => {
  it("isn't there when nobody has one", () => { show(); expect(row()).toBeUndefined(); cleanup(); show([]); expect(row()).toBeUndefined(); });
  it("shows the trip, what changed and the official page, and sends his words once he taps Send", async () => {
    show([A]);
    expect(row()!.querySelector("b")!.textContent).toBe("1");
    fireEvent.click(row()!);
    expect(pane().getByText("Rome with the kids, Italy")).toBeTruthy();
    expect(pane().getByText("Exercise normal security precautions → Avoid non-essential travel")).toBeTruthy();
    expect(pane().getByRole("link", { name: "travel.gc.ca" }).getAttribute("href")).toBe(A.link);
    expect(sent).toEqual([]);
    fireEvent.change(pane().getByLabelText("Message"), { target: { value: "Hi Olivia, have a look." } });
    fireEvent.click(pane().getByRole("button", { name: "Send in Roam" }));
    await waitFor(() => expect(pane().queryByText("Travel warning")).toBeNull());
    expect(sent).toMatchObject([{ url: "/api/admin/message", body: { by: "app", messages: [{ userId: "p1", tripId: "t1", step: "Note", body: "Hi Olivia, have a look.", alertId: "a1" }] } }]);
  });
  it("Not now drops it without a message", async () => {
    show([A]); fireEvent.click(row()!);
    fireEvent.click(pane().getByRole("button", { name: "Not now" }));
    await waitFor(() => expect(pane().queryByText("Travel warning")).toBeNull());
    expect(sent).toEqual([{ url: "/api/admin/alert", body: { id: "a1" } }]);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
