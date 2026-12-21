import { describe, it, expect } from "vitest";
import type { Trip } from "@/types/database";
import { arrange } from "./arrange";

const t = (id: string, end: string, o: object = {}) => ({ id, user_id: "me", start_date: end, end_date: end, archived: false, ...o }) as unknown as Trip;
describe("the Journeys page's sections", () => {
  const trips = [t("next", "2099-04-01"), t("old", "2020-01-01"), t("shelved", "2099-05-01", { archived: true })];
  const days = [{ id: "n1", trip_id: "next", date: "2099-04-01" }, { id: "n2", trip_id: "next", date: "2099-04-02" }];
  it("upcoming, past and archived never mix", () => {
    const a = arrange({ trips, days, userId: "me" }, true);
    expect([a.upcoming, a.past, a.archived].map((x) => x.map((y) => y.id))).toEqual([["next"], ["old"], ["shelved"]]);
  });
  it("links straight to the day on a phone and the week on a computer", () => {
    expect(arrange({ trips, days, userId: "me" }, true).hrefs.next).toBe("/trips/next/days/n1");
    expect(arrange({ trips, days, userId: "me" }, false).hrefs.next).toBe("/trips/next/plan");
  });
});
