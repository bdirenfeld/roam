import { describe, it, expect } from "vitest";
import { madeUp } from "@/components/admin/fixture";
import { person, snap } from "@/components/admin/fixture";
import { buildModel, firstName, type Person, type SnapMessage } from "./model";
import { DEAD_DAYS, DUD_SENT, EMAILS_A_RUN, GAP_DAYS, KINDS, WAIT_DAYS, bestWay, blank, duds, kindOf, kinds, needsAttention, nextBatch, nextGroups, nextList, nextRun, runText } from "./kinds";

const TODAY = "2026-12-24", ago = (n: number) => new Date(Date.parse(TODAY) - n * 86400000).toISOString().slice(0, 10);
const model = () => buildModel(madeUp(300, TODAY), TODAY, []);
const note = (o: Partial<SnapMessage> = {}): SnapMessage => ({ id: "m", user: "u", trip: null, step: "Own words", channel: "app", body: "x", status: "sent", on: `${ago(60)}T10:00:00Z`, read: true, ...o });

describe("the three kinds", () => {
  it("gives everyone exactly one, and the counts add up", () => {
    const m = model(), n = kinds(m);
    expect(KINDS.reduce((a, k) => a + n[k], 0)).toBe(m.people.length);
    for (const k of KINDS) expect(n[k]).toBeGreaterThan(0);
  });
  it("not a customer: suspicious, a test, or signed up long ago and never signed in", () => {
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

describe("the owner's own and family accounts", () => {
  const OWNER = person({ id: "me", name: "Brennan Direnfeld", email: "owner@example.com" });
  const who = (name: string | null, email: string) => buildModel(snap([OWNER, person({ id: "x", name, email, joined: "2026-09-01", active: ["2026-09-02"] })]), TODAY, ["me"]).people[0];
  it("anyone carrying the owner's family name, in their name or address, is not a customer", () => {
    for (const [name, email] of [["Sai Direnfeld", "sai@example.com"], [null, "samdirenfeld@example.com"], [null, "brennan@direnfeld.com"], ["Test DIRENFELD", "t@example.com"]] as const) {
      const p = who(name, email);
      expect(p.own).toBe(true);
      expect(kindOf(p, TODAY)).toBe("Not a customer");
    }
  });
  it("and nobody else is, however short or common the owner's name", () => {
    expect(who("Mike Scarland", "mike@example.com").own).toBe(false);
    expect(kindOf(who("Mike Scarland", "mike@example.com"), TODAY)).toBe("Stuck");
    const short = buildModel(snap([person({ id: "me", name: "Ann Chen" }), person({ id: "x", name: "Olivia Chen" })]), TODAY, ["me"]).people[0];
    expect(short.own).toBe(false);
    // With no owner left out, nobody is family.
    expect(buildModel(snap([person({ id: "x", name: "Sai Direnfeld" })]), TODAY, []).people[0].own).toBe(false);
  });
});

describe("the first name in a greeting", () => {
  it("is a person's, never a business's, a household's or a login's", () => {
    expect(firstName({ label: "Olivia Chen" })).toBe("Olivia");
    expect(firstName({ label: "Fara" })).toBe("Fara");
    for (const label of ["Willowridge Manor", "Smith Family", "Sunset Travel", "Acme Tours Ltd", "roam-roan", "ssabo-admin", "olivia@example.com", "349481315"]) expect(firstName({ label })).toBe("there");
  });
});

describe("at 10,000 people", () => {
  it("everyone still gets one kind, and nobody is on two lists", async () => {
    const { autoList } = await import("./autopilot");
    const m = buildModel(madeUp(10000, TODAY), TODAY, []), n = kinds(m), all = Object.values(autoList(m)).flat();
    expect(m.people.length).toBe(10000);
    expect(KINDS.reduce((a, k) => a + n[k], 0)).toBe(10000);
    expect(new Set(all.map((x) => x.userId)).size).toBe(all.length);
    expect(all.every((x) => kindOf(m.byId.get(x.userId as string)!, TODAY) === "Stuck")).toBe(true);
  }, 60000);
});

describe("the line under the switch", () => {
  it("the next run is today's if it hasn't started, else tomorrow's, and is said in Toronto time", () => {
    expect(nextRun(new Date("2026-12-26T01:36:00Z")).toISOString()).toBe("2026-12-26T14:00:00.000Z");
    expect(nextRun(new Date("2026-12-26T14:00:00Z")).toISOString()).toBe("2026-12-27T14:00:00.000Z");
    expect(nextRun(new Date("2026-12-31T20:00:00Z")).toISOString()).toBe("2027-01-01T14:00:00.000Z");
    expect(runText(new Date("2026-12-26T14:00:00Z"))).toBe("26 Dec, 9–10 am");
    // In summer Toronto is an hour nearer.
    expect(runText(new Date("2026-07-04T14:00:00Z"))).toBe("4 Jul, 10–11 am");
    expect(runText(new Date("2026-07-04T15:00:00Z"))).toBe("4 Jul, 11 am–12 pm");
  });
  it("counts who the next run writes to: the stuck, with only so many emails", () => {
    const m = model(), stuck = m.people.filter((p) => kindOf(p, TODAY) === "Stuck"), mail = stuck.filter((p) => bestWay(p, TODAY) === "email").length;
    expect(mail).toBeGreaterThan(EMAILS_A_RUN);
    expect(nextBatch(m)).toBe(stuck.length - mail + EMAILS_A_RUN);
    const few = buildModel(madeUp(20, TODAY), TODAY, []);
    expect(nextBatch(few)).toBe(few.people.filter((p) => kindOf(p, TODAY) === "Stuck").length);
  });
});

describe("the next run, read as a few messages", () => {
  it("blanks whatever changes from person to person, so nobody's name, trip, count, date or link is in the words", () => {
    const list = nextList(buildModel(madeUp(1000, TODAY), TODAY, []));
    expect(list.length).toBeGreaterThan(100);
    for (const x of list) {
      const w = blank(x);
      expect(w).toMatch(/^Hi \[first name\], /);
      expect(w).not.toMatch(/\d|https?:|\n/);
      if (x.person.main) expect(w).not.toContain(x.person.main.name);
    }
    const one = list.find((x) => x.step === "Plan" && x.person.main?.start && x.person.main.empty > 1)!;
    expect(blank(one)).toBe("Hi [first name], [time] to [trip], and [N] of your [N] days are still open. Plan my trip can fill them in: [link]");
  });
  it("puts the same words together: a handful of rows for hundreds of people, everyone in exactly one", () => {
    const list = nextList(buildModel(madeUp(1000, TODAY), TODAY, [])), g = nextGroups(list);
    expect(g.length).toBeLessThanOrEqual(5);
    expect(g.reduce((a, x) => a + x.rows.length, 0)).toBe(list.length);
    expect(new Set(g.map((x) => x.step + "|" + x.words)).size).toBe(g.length);
    expect(g.every((x) => x.rows.every((r) => r.step === x.step && blank(r) === x.words))).toBe(true);
  });
});

// The People list's Needs attention is the same yes or no Autopilot uses (28 Dec 2026).
describe("needs attention", () => {
  it("yes for the stuck, no for everyone else, with no third answer", () => {
    const m = model();
    for (const p of m.people) expect(needsAttention(p, TODAY)).toBe(kindOf(p, TODAY) === "Stuck");
    expect(m.people.some((p) => needsAttention(p, TODAY))).toBe(true);
    expect(m.people.some((p) => !needsAttention(p, TODAY))).toBe(true);
  });
  it("someone who was in yesterday doesn't, whatever their stage", () => {
    const m = model(), p = m.people.find((x) => needsAttention(x, TODAY))!;
    expect(needsAttention({ ...p, last: ago(WAIT_DAYS - 1) }, TODAY)).toBe(false);
  });
});
