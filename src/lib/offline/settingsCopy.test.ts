// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
const s = vi.hoisted(() => ({ people: { data: [{ id: "p" }] as unknown, error: null as unknown }, trip: { settings: undefined as unknown, save: vi.fn() } }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => { const q: Record<string, unknown> = { then: (ok: (v: unknown) => void) => ok(s.people) }; for (const k of ["from", "select", "eq", "order"]) q[k] = () => q; return q; } }));
vi.mock("./tripSync", () => ({ tripHere: () => s.trip }));
import { askSettings, settingsHere } from "./settingsCopy";
const share = { shareAvailable: true, shareToken: "x", guests: [], invites: [] };
beforeEach(() => { Object.assign(s, { people: { data: [{ id: "p" }], error: null }, trip: { settings: undefined, save: vi.fn() } }); vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => share }))); });
afterEach(() => vi.unstubAllGlobals());

describe("what Settings needs, kept with the trip", () => {
  it("is kept once both answers are in", async () => {
    expect(await askSettings("t")).toEqual({ people: [{ id: "p" }], share });
    expect(settingsHere("t")).toEqual({ people: [{ id: "p" }], share });
    expect(s.trip.save).toHaveBeenCalled();
  });
  it("no signal: what is here stands, and nothing hides the Share section", async () => {
    await askSettings("t");
    s.people = { data: null, error: { message: "Failed to fetch" } }; vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    expect(await askSettings("t")).toBeNull();
    expect(settingsHere("t")).toEqual({ people: [{ id: "p" }], share });
  });
  it("sharing refused and nothing kept: the rest of Settings still opens, and that is not remembered", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, json: async () => ({}) })));
    expect((await askSettings("t"))!.share.shareAvailable).toBe(false);
    expect(settingsHere("t")).toBeNull();
  });
});
