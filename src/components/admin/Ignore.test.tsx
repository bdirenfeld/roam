// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
afterEach(cleanup);
import { PeopleList, PersonCard, type Act } from "./People";
import { person, snap, trip } from "./fixture";
import { buildModel } from "@/lib/admin/model";

const T = "2026-12-24";
const world = (ignored: boolean) => buildModel(snap([
  person({ id: "a", name: "Ana Silva", joined: "2026-11-01", active: ["2026-11-02"], note: "IGNORE", ...(ignored ? { ignored: "2026-12-20T00:00:00Z", ignoreReason: "test account" } : {}) }), person({ id: "b", name: "Bo Lund" }),
], [trip({ owner: "a", start: "2027-01-10", end: "2027-01-14", made: "2026-11-02", days: 5, filled: 1, worked: ["2026-11-02"] })]), T, []);
const card = (ignored: boolean, act: Act) => { const m = world(ignored); return render(<PersonCard m={m} p={m.byId.get("a")!} act={act} send={async () => null} skipAlert={async () => null} openTrip={() => {}} />); };

describe("ignoring a person from their window (30 Dec 2026)", () => {
  it("Ignore asks for a reason and sends it; nothing is sent before the second press", async () => {
    const act = vi.fn<Act>(async () => null);
    card(false, act);
    expect(screen.getByText(/Stuck at: Plan/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Ignore" }));
    expect(act).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "test account" } });
    fireEvent.click(screen.getByRole("button", { name: "Ignore Ana Silva" }));
    await waitFor(() => expect(act).toHaveBeenCalledTimes(1));
    expect(act.mock.calls[0].slice(1)).toEqual(["ignore", "test account"]);
  });
  it("an ignored person's window says so, offers Stop ignoring, and has no message to send; the note is still there", async () => {
    const act = vi.fn<Act>(async () => null);
    card(true, act);
    expect(screen.getByText("Ignored 20 Dec")).toBeTruthy();
    expect(screen.getByText("test account")).toBeTruthy();
    expect(screen.queryByText(/Stuck at/)).toBeNull();
    for (const name of ["Ignore", "Write a message", "Send in Roam", "Flag as suspicious"]) expect(screen.queryByRole("button", { name })).toBeNull();
    expect((screen.getByLabelText("Note") as HTMLTextAreaElement).value).toBe("IGNORE");
    fireEvent.click(screen.getByRole("button", { name: "Stop ignoring" }));
    await waitFor(() => expect(act.mock.calls[0].slice(1, 2)).toEqual(["unignore"]));
  });
  it("wherever an ignored person still shows in a list, the row is marked, on a phone and a computer", () => {
    const m = world(true);
    for (const wide of [false, true]) {
      render(<PeopleList m={m} rows={m.people} sel={null} wide={wide} pick={() => {}} />);
      expect(screen.getAllByText("Ignored").length).toBe(1);
      expect(screen.getByText("Ignored").closest(wide ? "tr" : "button")!.textContent).toContain("Ana Silva");
      cleanup();
    }
  });
});
