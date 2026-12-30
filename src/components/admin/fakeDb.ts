/** A made-up database for the admin's tests: applies the filters it is given, stops at 1,000 rows as the real API does, and keeps a log. */
import type { createAdminClient } from "@/lib/supabase/admin";
import type { Snapshot } from "@/lib/admin/model";

type Row = Record<string, unknown>;
export interface FakeDb { tables: Record<string, Row[]>; snapshot: Snapshot | null; broken: string[]; log: unknown[][]; emails: Record<string, string> }
export const fake = (o: Partial<FakeDb> = {}): FakeDb => ({ tables: {}, snapshot: null, broken: [], log: [], emails: {}, ...o });

export function fakeDb(s: FakeDb) {
  const bad = (t: string) => (s.broken.includes(t) ? { message: "down" } : null);
  const from = (t: string) => {
    let rows = (s.tables[t] ?? []).slice(), act: (() => void) | null = null, asked = false;
    const keep = (f: (r: Row) => boolean) => { rows = rows.filter(f); return q; };
    const done = () => {
      if (!act && !asked) { asked = true; s.log.push(["read", t]); }
      const error = bad(t);
      if (!error) act?.();
      return { data: error ? null : rows.slice(0, 1000), error };
    };
    const write = (op: string, v: unknown, f: () => void) => { act = () => { s.log.push([op, t, v]); f(); }; return q; };
    const q: Record<string, unknown> = {
      select: () => q, order: () => q, or: () => q,
      limit: (n: number) => { rows = rows.slice(0, n); return q; }, range: (a: number, b: number) => { rows = rows.slice(a, b + 1); return q; },
      eq: (k: string, v: unknown) => keep((r) => k.includes(".") || r[k] === v), in: (k: string, v: unknown[]) => keep((r) => v.includes(r[k])),
      is: (k: string, v: unknown) => keep((r) => (r[k] ?? null) === v), not: (k: string) => keep((r) => r[k] != null), gte: (k: string, v: string) => keep((r) => String(r[k]) >= v), lte: (k: string, v: string) => keep((r) => String(r[k]) <= v), gt: (k: string, v: string) => keep((r) => String(r[k]) > v),
      insert: (v: Row) => write("insert", v, () => { s.tables[t] = [...(s.tables[t] ?? []), v]; }),
      upsert: (v: Row | Row[]) => write("upsert", v, () => { s.tables[t] = [...(s.tables[t] ?? []), ...[v].flat()]; }),
      update: (v: Row) => write("update", v, () => {}), delete: () => write("delete", null, () => {}),
      maybeSingle: async () => { const d = done(); return { ...d, data: d.data?.[0] ?? null }; },
      then: (f: (v: unknown) => unknown) => Promise.resolve(done()).then(f),
    };
    return q;
  };
  return {
    from,
    rpc: async (name: string) => { s.log.push(["rpc", name]); return { data: s.broken.includes(name) ? null : structuredClone(s.snapshot), error: bad(name) }; },
    auth: { admin: {
      getUserById: async (id: string) => ({ data: { user: { email: s.emails[id] } }, error: null }),
      updateUserById: async (id: string, v: unknown) => { if (!bad("auth")) s.log.push(["ban", id, v]); return { data: null, error: bad("auth") }; },
    } },
  } as unknown as ReturnType<typeof createAdminClient>;
}
/** Everything that changed something. */
export const writes = (s: FakeDb) => s.log.filter((l) => l[0] !== "read" && l[0] !== "rpc");
