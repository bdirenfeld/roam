import { describe, expect, it } from "vitest";
import { person, snap, trip } from "@/components/admin/fixture";
import { buildModel, type Snapshot } from "./model";
import { approvable, dollars, exact, metric, nextText, onText, peopleOrder, planText, waysTo } from "./shown";

const T = "2026-12-24", model = (s: Snapshot) => buildModel(s, T, []);
const stuck = (id: string, name: string, start: string) => ({ p: person({ id, name }), t: trip({ id: `t${id}`, owner: id, start, end: start, days: 5, filled: 1 }) });

describe("what the screens and the connector both say", () => {
  it("money", () => { expect([dollars(-250000), exact(2995), planText("year"), planText("trip")]).toEqual(["-$2,500", "$29.95", "Year pass", "One trip"]); });
  it("Plan lists who leaves first, Everyone the newest", () => {
    const a = stuck("a", "Ana", "2027-01-20"), b = stuck("b", "Bo", "2027-01-05"), m = model(snap([{ ...a.p, joined: "2026-12-01" }, b.p], [a.t, b.t]));
    expect(m.people.slice().sort(peopleOrder("Plan")).map((p) => p.label)).toEqual(["Bo", "Ana"]);
    expect(m.people.slice().sort(peopleOrder("Everyone")).map((p) => p.label)).toEqual(["Ana", "Bo"]);
  });
  it("Approve all is for a stuck list, never someone set aside", () => {
    const a = stuck("a", "Ana", "2027-01-20"), b = stuck("b", "Bo", "2027-01-05"), m = model(snap([a.p, { ...b.p, skipped: "Plan" }], [a.t, b.t]));
    expect(approvable(m.people, "Plan", T).map((p) => p.label)).toEqual(["Ana"]);
    expect(approvable(m.people, "Everyone", T)).toEqual([]);
    expect(m.people.map((p) => nextText(p, T))).toEqual(["Help with 4 empty days", "Not now"]);
  });
  it("someone who never got in is reached by email alone; AI only once connected", () => {
    const m = model(snap([person({ id: "a", in: false }), person({ id: "b" }), person({ id: "c", ai: true, email: null })]));
    expect(m.people.map(waysTo)).toEqual([["email"], ["app", "email"], ["app", "ai"]]);
    expect(onText(m.people[0], T)).toBe("Never");
  });
  it("came back is a share of those who put something in a trip", () => {
    const m = model(snap([person({ id: "a" }), person({ id: "b" })], [trip({ id: "1", owner: "a", worked: ["2026-10-02", "2026-10-05"] }), trip({ id: "2", owner: "b", worked: ["2026-10-02"] })]));
    expect(metric(m, "Came back", "2026-10", "Everyone", "2026-10").text).toBe("50%");
    expect(metric(m, "New people", "2026-10", "Everyone", "2026-10").people).toHaveLength(2);
  });
});
