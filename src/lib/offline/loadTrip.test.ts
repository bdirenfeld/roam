import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadTrip } from "./loadTrip";

/** The whole trip in one go (20 Dec 2026, phone-first). */
type Answer = { data: unknown; error?: unknown };
const db = (a: Record<string, Answer>) => ({
  from: (t: string) => {
    const q: Record<string, unknown> = { then: (ok: (v: Answer) => void) => ok({ error: null, ...a[t] }) };
    for (const k of ["select", "eq", "neq", "not", "order", "maybeSingle"]) q[k] = () => q;
    return q;
  },
}) as unknown as SupabaseClient;
const good = { trips: { data: { id: "t" } }, days: { data: [{ id: "d" }] }, cards: { data: [{ id: "c", card_attachments: [{ id: 1 }, { id: 2 }] }] } };

describe("loadTrip", () => {
  it("brings the trip, its days and its stops, files counted", async () => {
    const r = await loadTrip(db(good), "t");
    expect(r).toMatchObject({ trip: { id: "t" }, days: [{ id: "d" }], cards: [{ id: "c", attachment_count: 2 }] });
  });
  it("says gone only when the trip really is, never when an answer failed", async () => {
    expect(await loadTrip(db({ ...good, trips: { data: null } }), "t")).toBe("gone");
    for (const t of ["trips", "days", "cards"]) expect(await loadTrip(db({ ...good, [t]: { data: null, error: { message: "x" } } }), "t")).toBeNull();
  });
  it("does not take part of a trip for the whole", async () => {
    expect(await loadTrip(db({ ...good, cards: { data: Array.from({ length: 1000 }, (_, i) => ({ id: String(i) })) } }), "t")).toBeNull();
    expect(await loadTrip(db({ ...good, days: { data: [] } }), "t")).toBeNull();
  });
  it("asks for the same facts about a place as every page that fills the copy", () => {
    const fields = (f: string) => /place:places\s*\(([^)]*)\)/.exec(readFileSync(f, "utf8"))![1].split(",").map((s) => s.trim()).filter(Boolean).sort();
    for (const p of ["days/[dayId]", "map", "plan"]) {
      const f = `src/app/(app)/trips/[tripId]/${p}/page.tsx`;
      expect(fields("src/lib/offline/loadTrip.ts"), p).toEqual(fields(f));
      expect(readFileSync(f, "utf8"), p).toMatch(/card_attachments \( id \)/);
    }
  });
});
