import { describe, expect, it } from "vitest";
import { person, snap, trip } from "@/components/admin/fixture";
import { buildModel, type Snapshot } from "./model";
import { approvable, dollars, exact, metric, nextMetric, nextText, onText, peopleOrder, planText, swiped, waysTo } from "./shown";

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
  it("someone who never signed in is reached by email alone; AI only once connected", () => {
    const m = model(snap([person({ id: "a", in: false }), person({ id: "b" }), person({ id: "c", ai: true, email: null })]));
    expect(m.people.map(waysTo)).toEqual([["email"], ["app", "email"], ["app", "ai"]]);
    expect(onText(m.people[0], T)).toBe("Never");
  });
  it("came back is a share of those who put something in a trip", () => {
    const m = model(snap([person({ id: "a" }), person({ id: "b" })], [trip({ id: "1", owner: "a", worked: ["2026-10-02", "2026-10-05"] }), trip({ id: "2", owner: "b", worked: ["2026-10-02"] })]));
    expect(metric(m, "Came back", "2026-10", "Everyone", "2026-10").text).toBe("50%");
    expect(metric(m, "New sign-ups", "2026-10", "Everyone", "2026-10").people).toHaveLength(2);
  });
});

describe("the lines behind a graph", () => {
  it("start at 0, end at or above the tallest bar, in even whole steps", async () => {
    const { axis } = await import("./shown");
    expect([1, 7, 10, 22, 83, 100, 1234].map((t) => axis(t))).toEqual([[0, 1], [0, 2, 4, 6, 8], [0, 2, 4, 6, 8, 10], [0, 5, 10, 15, 20, 25], [0, 20, 40, 60, 80, 100], [0, 20, 40, 60, 80, 100], [0, 500, 1000, 1500]]);
    expect(axis(0)).toEqual([0, 1]);
    for (let t = 1; t < 3000; t += 7) { const a = axis(t); expect(a[a.length - 1]).toBeGreaterThanOrEqual(t); expect(a.length).toBeLessThanOrEqual(6); }
  });
  it("a percentage never goes past 100", async () => {
    const { axis } = await import("./shown");
    for (let t = 0; t <= 100; t++) expect(axis(t, 100).pop()).toBeLessThanOrEqual(100);
  });
});

describe("turning to the next tile", () => {
  it("a swipe left goes on, right goes back, and a scroll or a tap does nothing", () => {
    expect(swiped(-80, 10)).toBe(1);
    expect(swiped(80, -10)).toBe(-1);
    expect(swiped(-40, 0)).toBe(0);
    expect(swiped(-80, 60)).toBe(0);
    expect(swiped(0, 200)).toBe(0);
  });
  it("goes round the four tiles", () => {
    expect(nextMetric("New sign-ups", 1)).toBe("Active users");
    expect(nextMetric("New sign-ups", -1)).toBe("New customers");
    expect(nextMetric("New customers", 1)).toBe("New sign-ups");
    expect(nextMetric("Active users", 2)).toBe("New customers");
  });
});

describe("the lists behind the tiles read newest first (28 Dec 2026)", () => {
  const m = model(snap([
    person({ id: "a", name: "Ana", joined: "2026-12-03", active: ["2026-12-05"] }),
    person({ id: "b", name: "Bo", joined: "2026-12-20", active: ["2026-12-21"] }),
    person({ id: "c", name: "Cy", joined: "2026-12-11", active: ["2026-12-24"] }),
  ]));
  it("New sign-ups: who joined last is first", () => {
    expect(metric(m, "New sign-ups", "2026-12", "Everyone", "2026-12").people.map(([p]) => p.label)).toEqual(["Bo", "Cy", "Ana"]);
  });
  it("Active users: who was in last is first", () => {
    expect(metric(m, "Active users", "2026-12", "Everyone", "2026-12").people.map(([p]) => p.label)).toEqual(["Cy", "Bo", "Ana"]);
  });
});
