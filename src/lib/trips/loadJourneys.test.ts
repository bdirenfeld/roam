import { describe, it, expect } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadJourneys } from "./loadJourneys";

const asked: string[] = [];
const db = (a: Record<string, { data: unknown; error?: unknown }>) => ({ from: (t: string) => { asked.push(t); const q: Record<string, unknown> = { then: (ok: (v: unknown) => void) => ok({ error: null, ...(a[t] ?? { data: [] }) }) }; for (const k of ["select", "eq", "not", "order", "maybeSingle"]) q[k] = () => q; return q; } }) as unknown as SupabaseClient;
const trip = (id: string, o: object = {}) => ({ id, user_id: "me", title: id, destination: "Rome, Italy", start_date: "2099-04-01", end_date: "2099-04-05", ...o });
const base = { users: { data: { avatar_url: "x" } } };
const days = [{ id: "d", trip_id: "a", date: "2099-04-01" }];

describe("the list of journeys", () => {
  it("brings the trips, their days and booking marks for the person's own upcoming ones", async () => {
    const r = await loadJourneys(db({ ...base, trips: { data: [trip("a", { days }), trip("theirs", { user_id: "isha" }), trip("done", { start_date: "2020-01-01", end_date: "2020-01-02" })] } }), "me");
    expect(r).toMatchObject({ userId: "me", profile: { avatar_url: "x" }, days: [{ id: "d" }] });
    expect(r!.trips).toHaveLength(3);
    expect(r!.trips[0]).not.toHaveProperty("days");
    // Never every day in the database: they come with their trips.
    expect(asked).not.toContain("days");
    expect(Object.keys(r!.marks)).toEqual(["a"]);
  });
  it("a failed answer is no answer, not an empty list", async () => {
    expect(await loadJourneys(db({ ...base, trips: { data: null, error: { message: "x" } } }), "me")).toBeNull();
  });
});
