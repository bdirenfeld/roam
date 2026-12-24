// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, act } from "@testing-library/react";

let path = "/trips";
vi.mock("next/navigation", () => ({ usePathname: () => path }));
import NoteHost, { NOTE_DELAY_MS } from "./NoteHost";
import { HELP_EVENT } from "@/lib/help/unread";

const posts: unknown[] = [];
let note: unknown;
beforeEach(() => {
  vi.useFakeTimers(); path = "/trips"; posts.length = 0;
  note = { id: "n1", body: "Hi Ana, where to next?", button: "Plan a journey", link: "/trips/new" };
  vi.stubGlobal("fetch", vi.fn(async (_u: string, o?: RequestInit) => { if (o?.method === "POST") posts.push(JSON.parse(String(o.body))); return new Response(JSON.stringify({ note })); }));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });
const open = async () => { const r = render(<NoteHost />); await act(async () => { await vi.advanceTimersByTimeAsync(NOTE_DELAY_MS + 50); }); return r; };

describe("a message in Roam", () => {
  it("shows after the journeys do, and closing it is remembered", async () => {
    render(<NoteHost />);
    expect(fetch).not.toHaveBeenCalled();
    cleanup(); await open();
    expect(screen.getByRole("dialog", { name: "Message from Roam" }).textContent).toContain("where to next?");
    expect(screen.getByRole("link", { name: "Plan a journey" }).getAttribute("href")).toBe("/trips/new");
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(posts).toEqual([{ id: "n1" }]);
  });
  it("Reply opens Help", async () => {
    const heard = vi.fn(); window.addEventListener(HELP_EVENT, heard);
    await open(); fireEvent.click(screen.getByRole("button", { name: "Reply" }));
    expect([heard.mock.calls.length, posts.length]).toEqual([1, 1]);
    window.removeEventListener(HELP_EVENT, heard);
  });
  it("is quiet anywhere else, and with nothing to say", async () => {
    path = "/trips/abc"; await open(); expect(fetch).not.toHaveBeenCalled();
    cleanup(); path = "/trips"; note = null; await open(); expect(screen.queryByRole("dialog")).toBeNull();
  });
});
