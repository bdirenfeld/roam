// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";

const phone = vi.hoisted(() => ({ saved: null as unknown, list: null as unknown, server: null as unknown, hold: null as null | Promise<void> }));
vi.mock("./tripStore", () => ({ readList: async () => phone.list, saveList: async (_: string, l: unknown) => { phone.saved = l; } }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/lib/trips/loadJourneys", () => ({ loadJourneys: async () => { const r = phone.server; if (phone.hold) await phone.hold; return r; } }));
import { fetchJourneys, forgetJourneys, journeysHere, patchJourney, refreshJourneys, takeJourneys, wakeJourneys, type Journeys } from "./journeys";

const of = (user: string, ...ids: string[]) => ({ userId: user, profile: null, trips: ids.map((id) => ({ id, title: id })), days: [], marks: {}, familyDates: null }) as unknown as Journeys;
const ids = () => journeysHere()?.trips.map((t) => t.id);
beforeEach(() => { forgetJourneys(); Object.assign(phone, { saved: null, list: null, server: null, hold: null }); });

describe("the list of journeys on the phone", () => {
  it("keeps the newest and saves it", () => {
    takeJourneys(of("me", "a", "b"), 200);
    takeJourneys(of("me", "a"), 100);
    expect(ids()).toEqual(["a", "b"]);
    expect(phone.saved).toMatchObject({ at: 200 });
  });
  it("a deleted journey is gone at once and an answer asked for before cannot bring it back", async () => {
    takeJourneys(of("me", "a", "b"), Date.now());
    let let_go = () => {}; phone.hold = new Promise((r) => { let_go = r; }); phone.server = of("me", "a", "b");
    const asking = refreshJourneys();
    await new Promise((r) => setTimeout(r, 5));
    patchJourney("b", null);
    let_go(); await asking;
    expect(ids()).toEqual(["a"]);
  });
  it("the birthdays outlast a refresh, which never carries them", async () => {
    takeJourneys({ ...of("me", "a"), familyDates: [{ name: "x" }] as unknown as Journeys["familyDates"] }, 1);
    phone.server = of("me", "a", "b");
    await refreshJourneys();
    expect(ids()).toEqual(["a", "b"]);
    expect(journeysHere()!.familyDates).toHaveLength(1);
  });
  it("wakes only this person's list, and signing out empties it", async () => {
    phone.list = { data: of("isha", "z"), at: 5 };
    await wakeJourneys("me");
    expect(journeysHere()).toBeNull();
    phone.list = { data: of("me", "a"), at: 5 };
    await wakeJourneys("me");
    expect(ids()).toEqual(["a"]);
    forgetJourneys();
    expect(journeysHere()).toBeNull();
  });
  it("a phone that opened on a trip asks for the list once, and only takes its own person's", async () => {
    const ask = vi.fn(async () => ({ ok: true, json: async () => of("isha", "z") })); vi.stubGlobal("fetch", ask);
    await fetchJourneys("me");
    expect(journeysHere()).toBeNull();
    ask.mockResolvedValue({ ok: true, json: async () => of("me", "a") });
    await fetchJourneys("me"); await fetchJourneys("me");
    expect(ids()).toEqual(["a"]);
    expect(ask).toHaveBeenCalledTimes(2);
    vi.unstubAllGlobals();
  });
  it("an answer that arrives after signing out is dropped", async () => {
    takeJourneys(of("me", "a"), 1);
    let let_go = () => {}; phone.hold = new Promise((r) => { let_go = r; }); phone.server = of("me", "a");
    const asking = refreshJourneys();
    forgetJourneys(); let_go(); await asking;
    expect(journeysHere()).toBeNull();
  });
});
