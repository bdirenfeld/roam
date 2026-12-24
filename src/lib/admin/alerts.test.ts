import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { openAlerts, takeAlert, warningSubject, warningText, type SnapAlert } from "./alerts";
import { buildModel, inList, stateOf } from "./model";
import { noteToShow } from "./note";
import { person, snap, trip } from "@/components/admin/fixture";

const T = "2026-12-24";
const A: SnapAlert = { id: "a1", user: "p1", trip: "t1", kind: "advisory", source: "ca", country: "IT", before: "Exercise normal security precautions", after: "Avoid non-essential travel", link: "https://travel.gc.ca/destinations/italy" };

describe("a travel warning in the admin", () => {
  it("says only what the feed says, and links the page", () => {
    expect(warningText(A, "Olivia")).toBe('Hi Olivia, the Government of Canada changed its travel advice for Italy from "Exercise normal security precautions" to "Avoid non-essential travel".\nhttps://travel.gc.ca/destinations/italy');
    expect(warningText({ ...A, kind: "regional", before: "No regional advisory", after: "Regional advisory" }, "there")).toContain("the Government of Canada added a regional advisory to its travel advice for Italy.");
    expect(warningText({ ...A, kind: "regional", source: "us", country: "PH", after: "Do Not Travel in some areas" }, "there")).toContain(`the U.S. State Department's travel advisory for the Philippines now says "Do Not Travel" for some areas.`);
    expect(warningSubject(A)).toBe("Travel advice for Italy");
  });
  it("is on the person whose trip it is, until the trip is over or archived", () => {
    const m = (o = {}, p = {}) => buildModel(snap([person(p)], [trip(o)], { alerts: [A] }), T, []).people[0];
    expect(m().alerts).toEqual([{ ...A, name: "Italy" }]);
    expect(inList(m(), "Travel warning", T)).toBe(true);
    expect(stateOf(m({ filled: 8, worked: ["2026-12-01", "2026-12-20"] })).text).toBe("Travel warning: Italy");
    for (const p of [m({ start: "2026-11-01", end: "2026-11-08" }), m({ archived: true }), m({ id: "t2" }), m({}, { blocked: T })]) expect(p.alerts).toEqual([]);
  });
  it("a missing table is no warnings, not a broken admin", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const q: Record<string, unknown> = {}; for (const k of ["select", "eq", "in", "order"]) q[k] = () => q; q.range = async () => ({ data: null, error: { message: "no table" } });
    expect(await openAlerts({ from: () => q } as never)).toEqual([]);
    log.mockRestore();
  });
  it("only the first to take it gets it", async () => {
    const eqs: unknown[][] = [];
    const db = (rows: unknown[] | null) => { const q: Record<string, unknown> = {}; q.update = () => q; q.eq = (...a: unknown[]) => { eqs.push(a); return q; }; q.select = async () => ({ data: rows, error: rows ? null : { message: "x" } }); return { from: () => q } as never; };
    expect([await takeAlert(db([{ id: "a1" }]), "a1", "p1"), await takeAlert(db([]), "a1", "p1"), await takeAlert(db(null), "a1", "p1")]).toEqual([true, false, "failed"]);
    expect(eqs.slice(0, 3)).toEqual([["id", "a1"], ["user_id", "p1"], ["status", "open"]]);
  });
  it("in Roam it stops when the trip does", () => {
    const n = { id: "n", trip_id: "t1", step: "Note", body: "x", button: null, link: null, created_at: "2026-12-20T12:00:00Z" }, on = (end_date: string) => [{ id: "t1", start_date: "2026-12-21", end_date, created_at: "2026-10-01T12:00:00Z" }];
    expect(noteToShow(n, on("2026-12-24"), false, T)?.body).toBe("x");
    expect(noteToShow(n, on("2026-12-23"), false, T)).toBeNull();
  });
});

describe("migration 044", () => {
  const sql = readFileSync("supabase/migrations/044_travel_alerts.sql", "utf8");
  it("only the server can read or write, and a trip hears the same news once", () => {
    for (const t of ["advisory_state", "trip_alerts"]) {
      expect(sql).toContain(`alter table public.${t} enable row level security;`);
      expect(sql).toContain(`revoke all on public.${t} from anon, authenticated;`);
    }
    expect(sql).not.toMatch(/create policy|grant |drop |alter table (?!public\.(advisory_state|trip_alerts) enable)/i);
    expect(sql).toContain("unique (trip_id, key)");
  });
});
