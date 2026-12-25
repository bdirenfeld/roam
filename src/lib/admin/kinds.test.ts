import { describe, it, expect } from "vitest";
import { madeUp } from "@/components/admin/fixture";
import { buildModel, type Person, type SnapMessage } from "./model";
import { DEAD_DAYS, DUD_SENT, GAP_DAYS, KINDS, WAIT_DAYS, duds, kindOf, kinds } from "./kinds";

const TODAY = "2026-12-24", ago = (n: number) => new Date(Date.parse(TODAY) - n * 86400000).toISOString().slice(0, 10);
const model = () => buildModel(madeUp(300, TODAY), TODAY, []);
const note = (o: Partial<SnapMessage> = {}): SnapMessage => ({ id: "m", user: "u", trip: null, step: "Own words", channel: "app", body: "x", status: "sent", on: `${ago(60)}T10:00:00Z`, read: true, ...o });

describe("the three kinds", () => {
  it("gives everyone exactly one, and the counts add up", () => {
    const m = model(), n = kinds(m);
    expect(KINDS.reduce((a, k) => a + n[k], 0)).toBe(m.people.length);
    for (const k of KINDS) expect(n[k]).toBeGreaterThan(0);
  });
  it("not a customer: suspicious, a test, or signed up long ago and never got in", () => {
    const m = model(), p = m.people.find((x) => kindOf(x, TODAY) === "Stuck" && x.in)!;
    expect(kindOf({ ...p, suspicion: "Throwaway email address" }, TODAY)).toBe("Not a customer");
    expect(kindOf({ ...p, label: "Test Person" }, TODAY)).toBe("Not a customer");
    expect(kindOf({ ...p, label: "Contest Winner" }, TODAY)).toBe("Stuck");
    const out: Person = { ...p, in: false, last: null, why: "Sign in", main: null, trips: [], messages: [], messaged: null };
    expect(kindOf({ ...out, joined: ago(DEAD_DAYS) }, TODAY)).toBe("Stuck");
    expect(kindOf({ ...out, joined: ago(DEAD_DAYS + 1) }, TODAY)).toBe("Not a customer");
  });
  it("leave alone: using Roam, travelling, wrote in, set aside, or heard from Roam and not been back", () => {
    const m = model(), p = { ...m.people.find((x) => kindOf(x, TODAY) === "Stuck" && x.in && x.why === "Plan")!, messages: [] as SnapMessage[] };
    expect(kindOf(p, TODAY)).toBe("Stuck");
    expect(kindOf({ ...p, last: ago(WAIT_DAYS - 1) }, TODAY)).toBe("Leave alone");
    expect(kindOf({ ...p, wrote: true }, TODAY)).toBe("Leave alone");
    expect(kindOf({ ...p, skip: true }, TODAY)).toBe("Leave alone");
    expect(kindOf({ ...p, now: p.main }, TODAY)).toBe("Leave alone");
    expect(kindOf({ ...p, main: { ...p.main!, start: ago(-2) } }, TODAY)).toBe("Leave alone");
    // Heard from Roam after they were last in: nothing more until they come back.
    expect(kindOf({ ...p, last: ago(90), messages: [note()] }, TODAY)).toBe("Leave alone");
    // Came back since, and it was over a month ago: stuck again.
    expect(kindOf({ ...p, last: ago(10), messages: [note()] }, TODAY)).toBe("Stuck");
    expect(kindOf({ ...p, last: ago(10), messages: [note({ on: `${ago(GAP_DAYS - 1)}T10:00:00Z` })] }, TODAY)).toBe("Leave alone");
  });
  it("someone who wrote in and hasn't been answered is marked so", () => {
    const s = madeUp(300, TODAY), who = s.people.find((x) => x.in)!;
    s.replies = [{ user: who.id, trip: null, body: "help", at: "2026-12-20T10:00:00Z" }];
    expect(buildModel(s, TODAY, []).byId.get(who.id)!.wrote).toBe(true);
    who.repliesDone = "2026-12-21T10:00:00Z";
    expect(buildModel(s, TODAY, []).byId.get(who.id)!.wrote).toBe(false);
  });
});

describe("a message that brings nobody back", () => {
  const sent = (n: number, back: number, on = ago(20)) => {
    const s = madeUp(300, TODAY), people = s.people.filter((x) => x.in).slice(0, n);
    s.tracked = true;
    s.messages = people.map((p, i) => note({ id: `m${i}`, user: p.id, step: "Plan", on: `${on}T10:00:00Z`, from: `${on}T10:00:00Z`, back: i < back ? `${on}T18:00:00Z` : null }));
    return buildModel(s, TODAY, []);
  };
  it("is stopped once enough have gone and almost nobody came back", () => {
    expect(duds(sent(DUD_SENT, 0))).toEqual(["Plan"]);
    expect(duds(sent(DUD_SENT, 1))).toEqual([]);
    expect(duds(sent(DUD_SENT - 1, 0))).toEqual([]);
  });
  it("is not judged before it can be known", () => {
    expect(duds(sent(DUD_SENT, 0, ago(5)))).toEqual([]);
    const m = sent(DUD_SENT, 0);
    expect(duds({ ...m, tracked: false })).toEqual([]);
  });
});
