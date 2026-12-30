// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { Activity, Faults, type ActivityDoor } from "./Activity";
import type { RawActivity } from "@/lib/admin/activity";

afterEach(cleanup);
const now = Date.now(), ago = (days: number, mins = 0) => new Date(now - days * 86400000 - mins * 60000).toISOString();
const add = (at: string) => ({ trip: "it", action: "create", source: "app", at, status: "in_itinerary", d1: "x" });
const sameDay = (at: string) => new Date(at).toDateString() === new Date(now).toDateString();
// Seven separate things today (an hour apart), then one a day for four more days.
const raw: RawActivity = {
  trips: { it: { title: "Italy 2027", owner: null } }, made: [], uploads: [], shares: [{ trip: "it", at: ago(2, 30) }], buys: [], opens: [], joined: null,
  changes: [...Array.from({ length: 7 }, (_, i) => add(ago(0, i * 60))).filter((c) => sameDay(c.at)), ...[2, 3, 4, 5].map((d) => add(ago(d)))],
};
const door = (o: Partial<ActivityDoor> = {}): ActivityDoor => ({ days: async () => raw, items: async () => [], errors: async () => [], ...o });

describe("Recent activity in a person's window", () => {
  it("shows the newest days, and Show earlier brings the rest", async () => {
    render(<Activity userId="u1" door={door()} />);
    await waitFor(() => expect(screen.getByRole("region", { name: "Recent activity" })).toBeTruthy());
    const days = () => document.querySelectorAll(".ac-day").length;
    expect(days()).toBe(3);
    fireEvent.click(screen.getByRole("button", { name: "Show earlier" }));
    expect(days()).toBe(5);
    expect(screen.queryByRole("button", { name: "Show earlier" })).toBeNull();
  });
  it("a long day shows four lines, and the rest on a tap", async () => {
    const today = raw.changes.filter((c) => sameDay(c.at)).length;
    if (today < 6) return; // run just after midnight: today has too few to cut
    render(<Activity userId="u1" door={door()} />);
    const more = await screen.findByRole("button", { name: `${today - 4} more today` });
    const first = () => document.querySelector(".ac-bx")!.querySelectorAll(".ac-w").length;
    expect(first()).toBe(4);
    fireEvent.click(more);
    expect(first()).toBe(today);
  });
  it("a planning line opens to its stops, read once and only when opened; a line with nothing behind it doesn't open", async () => {
    const items = vi.fn(async () => [{ what: "Added", name: "Pitons hike", note: "" }, { what: "Moved", name: "Snorkel tour", note: "9:00 am → 1:00 pm" }]);
    render(<Activity userId="u1" door={door({ items })} />);
    const line = (await screen.findAllByRole("button", { name: /Planned Italy 2027/ })).at(-1)!;
    expect(items).not.toHaveBeenCalled();
    fireEvent.click(line);
    expect(await screen.findByText("Pitons hike")).toBeTruthy();
    expect(screen.getByText("9:00 am → 1:00 pm")).toBeTruthy();
    expect(items.mock.calls[0]).toEqual(["u1", expect.objectContaining({ trip: "it", ai: false })]);
    fireEvent.click(line); expect(screen.queryByText("Pitons hike")).toBeNull();
    fireEvent.click(line); expect(screen.getByText("Pitons hike")).toBeTruthy();
    expect(items).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: /Shared Italy 2027/ })).toBeNull();
    expect(screen.getByText(/Shared Italy 2027 with 1 person/)).toBeTruthy();
  });
  it("says so when a line's stops can't be read", async () => {
    render(<Activity userId="u1" door={door({ items: async () => null })} />);
    fireEvent.click((await screen.findAllByRole("button", { name: /Planned Italy 2027/ })).at(-1)!);
    expect(await screen.findByText("Couldn't load that.")).toBeTruthy();
  });
  it("draws nothing when there is nothing, or it can't be read", async () => {
    const { container } = render(<><Activity userId="u1" door={door({ days: async () => null })} /><Activity userId="u2" door={door({ days: async () => ({ ...raw, changes: [], shares: [] }) })} /><Activity userId="u3" door={door({ days: async () => { throw new Error("down"); } })} /></>);
    await new Promise((r) => setTimeout(r, 30));
    expect(container.innerHTML).toBe("");
  });
});

describe("what went wrong for a person", () => {
  it("lists each error with its screen, and says so when it can't be read", async () => {
    render(<Faults userId="u1" door={door({ errors: async () => [{ at: ago(1), message: "ChunkLoadError: Loading chunk 12 failed.", screen: "/trips/…/map" }] })} />);
    expect(await screen.findByText("ChunkLoadError: Loading chunk 12 failed.")).toBeTruthy();
    expect(screen.getByText(/\/trips\/…\/map/)).toBeTruthy();
    cleanup();
    render(<Faults userId="u1" door={door({ errors: async () => null })} />);
    expect(await screen.findByText("Couldn't load that.")).toBeTruthy();
  });
});
