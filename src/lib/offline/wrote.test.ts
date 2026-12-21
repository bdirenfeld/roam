import { describe, it, expect, vi, beforeEach } from "vitest";

const db = vi.hoisted(() => ({ error: null as null | { message: string; code: string } }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ from: () => {
  const q: Record<string, unknown> = { then: (ok: (v: unknown) => void) => ok({ data: null, error: db.error }) };
  for (const k of ["update", "insert", "delete", "eq", "match", "abortSignal", "select"]) q[k] = () => q;
  return q;
} }) }));
import { onWrote, type Wrote } from "./wrote";
import { queuedDelete, queuedInsert, queuedUpdate } from "./queuedWrite";

/** The phone's copy of a trip hears about every write that landed (20 Dec 2026). */
describe("a write that landed is told", () => {
  let heard: Wrote[];
  beforeEach(() => { heard = []; db.error = null; });
  it("once each for a change, an add and a delete, until nobody listens", async () => {
    const stop = onWrote((w) => heard.push(w));
    await queuedUpdate("cards", { id: "a" }, { start_time: "10:00" });
    await queuedInsert("cards", { id: "b" });
    await queuedDelete("cards", { id: "c" });
    expect(heard.map((w) => w.id)).toEqual(["a", "b", "c"]);
    stop();
    await queuedDelete("cards", { id: "d" });
    expect(heard).toHaveLength(3);
  });
  it("a refused write is not", async () => {
    const stop = onWrote((w) => heard.push(w));
    db.error = { message: "no", code: "42501" };
    await queuedUpdate("cards", { id: "a" }, { start_time: "10:00" });
    expect(heard).toEqual([]);
    stop();
  });
});
