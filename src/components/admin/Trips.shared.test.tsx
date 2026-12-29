// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { madeUp } from "./fixture";
import { buildModel } from "@/lib/admin/model";
import { TripCard } from "./Trips";

const T = "2026-12-24", m = buildModel(madeUp(60, T), T, []), t = m.trips[0], guest = m.people.find((p) => p !== t.who)!;
afterEach(() => vi.unstubAllGlobals());
const show = (shared: Parameters<typeof TripCard>[0]["shared"], openPerson = vi.fn()) => {
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ days: [], saved: [] }) })));
  render(<TripCard m={m} t={t} openPerson={openPerson} shared={shared} />);
  return openPerson;
};

describe("the trip window's Shared with", () => {
  it("names who joined and who was invited, and a name opens that person", async () => {
    const open = show({ joined: [guest], invited: ["friend@example.com"] });
    const box = within(screen.getByTestId("shared-with"));
    expect(box.getByText(guest.label)).toBeTruthy();
    expect(box.getByText("Joined")).toBeTruthy();
    expect(box.getByText("friend@example.com")).toBeTruthy();
    expect(box.getByText("Invited")).toBeTruthy();
    await userEvent.click(box.getByText(guest.label));
    expect(open).toHaveBeenCalledWith(guest);
  });
  it("says nobody yet for a trip that isn't shared", () => {
    show({ joined: [], invited: [] });
    expect(screen.getByText("Shared with")).toBeTruthy();
    expect(screen.getByText("Nobody yet")).toBeTruthy();
    expect(screen.queryByTestId("shared-with")).toBeNull();
  });
});
