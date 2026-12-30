// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { Activity } from "./Activity";
import type { RawActivity } from "@/lib/admin/activity";

afterEach(cleanup);
const now = Date.now(), ago = (days: number, mins = 0) => new Date(now - days * 86400000 - mins * 60000).toISOString();
// Seven separate things on one day (an hour apart), then one a day for four more days.
const raw: RawActivity = {
  trips: { it: { title: "Italy 2027", owner: null } }, made: [], uploads: [], shares: [], buys: [], opens: [], joined: null,
  changes: [...Array.from({ length: 7 }, (_, i) => ({ trip: "it", action: "create", source: "app", at: ago(0, i * 60), status: "in_itinerary", d1: "x" })).filter((c) => new Date(c.at).toDateString() === new Date(now).toDateString()),
    ...[2, 3, 4, 5].map((d) => ({ trip: "it", action: "create", source: "app", at: ago(d), status: "in_itinerary", d1: "x" }))],
};

describe("Recent activity in a person's window", () => {
  it("shows the newest days, and Show earlier brings the rest", async () => {
    render(<Activity userId="u1" load={async () => raw} />);
    await waitFor(() => expect(screen.getByRole("region", { name: "Recent activity" })).toBeTruthy());
    const days = () => document.querySelectorAll(".ac-day").length;
    expect(days()).toBe(3);
    fireEvent.click(screen.getByRole("button", { name: "Show earlier" }));
    expect(days()).toBe(5);
    expect(screen.queryByRole("button", { name: "Show earlier" })).toBeNull();
  });
  it("a long day shows four lines, and the rest on a tap", async () => {
    const today = raw.changes.filter((c) => new Date(c.at).toDateString() === new Date(now).toDateString()).length;
    if (today < 6) return; // run just after midnight: today has too few to cut
    render(<Activity userId="u1" load={async () => raw} />);
    const more = await screen.findByRole("button", { name: `${today - 4} more today` });
    const first = () => document.querySelector(".ac-bx")!.querySelectorAll(".ac-w").length;
    expect(first()).toBe(4);
    fireEvent.click(more);
    expect(first()).toBe(today);
  });
  it("draws nothing when there is nothing, or it can't be read", async () => {
    const { container } = render(<><Activity userId="u1" load={async () => null} /><Activity userId="u2" load={async () => ({ ...raw, changes: [] })} /><Activity userId="u3" load={async () => { throw new Error("down"); }} /></>);
    await new Promise((r) => setTimeout(r, 30));
    expect(container.innerHTML).toBe("");
  });
});
