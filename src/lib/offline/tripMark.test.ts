import { describe, it, expect } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { askMark, markOf } from "./tripMark";

const place = { title: "Ghibli", type: "activity", sub_type: "museum", loved: null };
const full = { trip: { id: "t" }, days: [{ id: "d" }], cards: [{ id: "b", version: 2, details: {}, place: { ...place, lat: 1 } }, { id: "a", version: 1, place: null }] };
const small = [{ id: "a", version: 1, place: null }, { id: "b", version: 2, place }];
const db = (a: Record<string, { data: unknown; error?: unknown }>) => ({ from: (t: string) => { const q: Record<string, unknown> = { then: (ok: (v: unknown) => void) => ok({ error: null, ...a[t] }) }; for (const k of ["select", "eq", "neq", "not", "order", "maybeSingle"]) q[k] = () => q; return q; } }) as unknown as SupabaseClient;
const ask = (cards: unknown, o: object = {}) => askMark(db({ trips: { data: { id: "t" } }, days: { data: [{ id: "d" }] }, cards: { data: cards }, ...o }), "t");

describe("has anyone changed this trip?", () => {
  it("the small question and the whole trip agree when nothing changed", async () => {
    expect(await ask(small)).toBe(markOf(full));
  });
  it("differs for an edit, an addition, a removal, a renamed place and a renamed day", async () => {
    const m = markOf(full);
    expect(await ask([small[0], { ...small[1], version: 3 }])).not.toBe(m);
    expect(await ask([...small, { id: "c", version: 1, place: null }])).not.toBe(m);
    expect(await ask([small[0]])).not.toBe(m);
    expect(await ask([small[0], { ...small[1], place: { ...place, title: "Ghibli Museum" } }])).not.toBe(m);
    expect(await ask(small, { days: { data: [{ id: "d", theme: "Tokyo" }] } })).not.toBe(m);
  });
  it("no answer is not a change", async () => {
    expect(await ask(null, { cards: { data: null, error: { message: "x" } } })).toBeNull();
  });
});
