import { describe, expect, it } from "vitest";
import { planEndWords, pickPlanEnd, PLAN_END_KINDS } from "./words";

describe("planEndWords", () => {
  it("says the trip, its dates and its areas", () => {
    const w = planEndWords({ title: "Italy  2027", start_date: "2027-07-25", end_date: "2027-08-09" }, ["Valle d'Itria", "Salento"]);
    expect(w.title).toBe("ITALY 2027");
    expect(w.dates).toBe("25 JUL – 9 AUG 2027");
    expect(w.shortDates).toBe("25 JUL-9 AUG");
    expect(w.route).toBe("VALLE D'ITRIA → SALENTO");
  });

  it("flips through every date and lands back on the first", () => {
    const w = planEndWords({ title: "Italy 2027", start_date: "2027-07-25", end_date: "2027-08-09" });
    expect(w.flips.length).toBe(17);
    expect(w.flips[0]).toEqual(["25", "JUL"]);
    expect(w.flips[15]).toEqual(["9", "AUG"]);
    expect(w.flips[16]).toEqual(["25", "JUL"]);
  });

  it("a long trip is sampled, not flipped day by day", () => {
    const w = planEndWords({ title: "Year away", start_date: "2027-01-01", end_date: "2027-12-31" });
    expect(w.flips.length).toBeLessThanOrEqual(41);
    expect(w.flips[w.flips.length - 1]).toEqual(["1", "JAN"]);
  });

  it("writes the year once inside one month or year, twice across a new year", () => {
    expect(planEndWords({ title: "x", start_date: "2027-08-03", end_date: "2027-08-09" }).dates).toBe("3 – 9 AUG 2027");
    expect(planEndWords({ title: "x", start_date: "2026-12-28", end_date: "2027-01-03" }).dates).toBe("28 DEC 2026 – 3 JAN 2027");
    expect(planEndWords({ title: "x", start_date: "2027-08-03", end_date: "2027-08-03" }).dates).toBe("3 AUG 2027");
  });

  it("no areas means no route line; repeats and blanks are dropped; three at most", () => {
    expect(planEndWords({ title: "x", start_date: "2027-08-03", end_date: "2027-08-09" }).route).toBe("");
    const w = planEndWords({ title: "x", start_date: "2027-08-03", end_date: "2027-08-09" }, ["Rome", "rome", " ", "Florence", "Siena", "Pisa"]);
    expect(w.places).toEqual(["ROME", "FLORENCE", "SIENA"]);
  });

  it("bad dates give no dates rather than NaN", () => {
    const w = planEndWords({ title: "x", start_date: "", end_date: "" });
    expect(w.dates).toBe("");
    expect(w.flips).toEqual([]);
  });
});

describe("pickPlanEnd", () => {
  it("never plays the same ending twice in a row", () => {
    for (const last of PLAN_END_KINDS) for (const r of [0, 0.3, 0.6, 0.999]) expect(pickPlanEnd(last, () => r)).not.toBe(last);
  });
  it("can pick every one", () => {
    const seen = new Set([0, 0.2, 0.35, 0.5, 0.7, 0.9].map((r) => pickPlanEnd(null, () => r)));
    expect(seen.size).toBe(PLAN_END_KINDS.length);
  });
});
