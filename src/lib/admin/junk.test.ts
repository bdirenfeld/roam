import { describe, expect, it } from "vitest";
import { person, snap, trip } from "@/components/admin/fixture";
import { buildModel, type SnapPerson } from "./model";
import { BULK_MOST, FREE_MAIL, fits, junkGroups, matchText, pick, readMatch, shieldOf } from "./junk";

const T = "2026-12-24";
const junk = (n: number, o: Partial<SnapPerson> = {}) => person({ id: `j${n}`, name: `Junk ${n}`, email: `a${n}@dpvmx.com`, joined: "2026-11-20", in: false, confirmed: false, active: [], ...o });
const world = (extra: SnapPerson[] = []) => buildModel(snap([
  junk(1), junk(2), junk(3),
  junk(4, { name: "Paid Pat", in: true, confirmed: true }), junk(5, { name: "Busy Bea", in: true, confirmed: true }), junk(6, { name: "Quiet Quinn", ignored: "2026-12-01T00:00:00Z" }),
  person({ id: "g1", name: "Gina Real", email: "gina@gmail.com", joined: "2026-11-20", in: false, confirmed: false, active: [] }),
  person({ id: "g2", name: "New Ned", email: "ned@gmail.com", joined: "2026-12-20", in: false, confirmed: false, active: [] }),
  person({ id: "ok", name: "Olivia Chen", email: "olivia@example.com" }), ...extra,
], [trip({ id: "t5", owner: "j5", worked: ["2026-12-01", "2026-12-05"] })], { sales: [{ user: "j4", plan: "trip", amount: 2995, currency: "cad", on: "2026-12-03" }] }), T, []);
const ids = (ps: { id: string }[]) => ps.map((p) => p.id).sort();

describe("reading a pattern", () => {
  it("takes a domain or never_confirmed, with days; cleans the domain", () => {
    expect(readMatch({ domain: " @DPVMX.com " })).toEqual({ domain: "dpvmx.com" });
    expect(readMatch({ never_confirmed: true, joined_before: "2026-12-01" })).toEqual({ never_confirmed: true, joined_before: "2026-12-01" });
  });
  it("refuses anything that could take in real people by accident, and says why", () => {
    for (const bad of [null, "dpvmx.com", [], {}, { joined_before: "2026-12-01" }, { domain: "gmail.com" }, { domain: "nodot" }, { domain: "a b.com" }, { never_confirmed: false }, { domain: "x.com", joined_before: "December" }, { domain: "x.com", paid: false }]) expect(typeof readMatch(bad)).toBe("string");
    expect(readMatch({ domain: "gmail.com" })).toMatch(/real people/);
    expect(FREE_MAIL.has("outlook.com") && FREE_MAIL.has("icloud.com")).toBe(true);
  });
  it("says a pattern in words", () => {
    expect(matchText({ domain: "dpvmx.com" })).toBe("everyone at dpvmx.com");
    expect(matchText({ never_confirmed: true, joined_before: "2026-12-01" })).toBe("everyone who never confirmed their email, joined before 1 Dec 2026");
  });
});

describe("who a pattern takes", () => {
  it("every part must hold", () => {
    const m = world(), by = (x: Parameters<typeof fits>[1]) => ids(m.people.filter((p) => fits(p, x)));
    expect(by({ domain: "dpvmx.com" })).toEqual(["j1", "j2", "j3", "j4", "j5", "j6"]);
    expect(by({ never_confirmed: true })).toEqual(["g1", "g2", "j1", "j2", "j3", "j6"]);
    expect(by({ never_confirmed: true, joined_before: "2026-12-01" })).toEqual(["g1", "j1", "j2", "j3", "j6"]);
    expect(by({ never_confirmed: true, joined_after: "2026-12-01" })).toEqual(["g2"]);
    expect(by({ domain: "dpvmx.com", never_confirmed: true })).toEqual(["j1", "j2", "j3", "j6"]);
  });
  it("never the paying, anyone who planned on two days, or (for a block) the ignored: they are listed apart", () => {
    const m = world(), b = pick(m.people, { domain: "dpvmx.com" }, "block"), i = pick(m.people, { domain: "dpvmx.com" }, "ignore");
    expect([ids(b.to), b.matched, b.over]).toEqual([["j1", "j2", "j3"], 6, 0]);
    expect(b.shielded.map((x) => [x.p.id, x.why]).sort()).toEqual([["j4", "Paying"], ["j5", "Planned on 2 or more days"], ["j6", "Already ignored"]]);
    expect([ids(i.to), i.shielded.map((x) => x.p.id).sort()]).toEqual([["j1", "j2", "j3", "j6"], ["j4", "j5"]]);
    // Undoing has nobody to protect.
    expect(pick(m.people, { domain: "dpvmx.com" }, "unblock").shielded).toEqual([]);
    expect(shieldOf(m.byId.get("j1")!, "block")).toBeNull();
  });
  it("takes two hundred at most and says how many are left", () => {
    const m = world(Array.from({ length: 250 }, (_, k) => junk(100 + k, { email: `b${k}@spam.io` }))), g = pick(m.people, { domain: "spam.io" }, "ignore");
    expect([g.to.length, g.over, g.matched]).toEqual([BULK_MOST, 50, 250]);
  });
});

describe("sign-ups that look alike", () => {
  it("groups by shared domain and by never confirmed, counts who a block would take, and skips the decided", () => {
    const g = junkGroups(world());
    expect(g.map((x) => [x.pattern, x.match, x.people, x.would_change, x.protected])).toEqual([
      ["Never confirmed their email, never came back", { never_confirmed: true, joined_before: "2026-12-10" }, 4, 4, 0],
      ["Same email domain", { domain: "dpvmx.com" }, 5, 3, 2],
    ]);
    expect(g[1].examples.length).toBe(3);
  });
  it("one account at a throwaway domain is a group; two at an ordinary one are not; gmail never is", () => {
    const g = junkGroups(world([person({ id: "m1", name: "M", email: "x@mailinator.com" }), person({ id: "c1", name: "C1", email: "a@acme.co" }), person({ id: "c2", name: "C2", email: "b@acme.co" })]));
    expect(g.map((x) => x.match.domain).filter(Boolean).sort()).toEqual(["dpvmx.com", "mailinator.com"]);
    expect(g.find((x) => x.match.domain === "mailinator.com")!.pattern).toBe("Disposable email domain");
  });
});
