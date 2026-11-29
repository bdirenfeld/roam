/**
 * A small in-memory stand-in for a Supabase client, for tests of server code that reads and
 * writes through the query builder (the Roam connector, lib/mcp). Supports the calls that code
 * makes: select / eq / neq / is / not / in / order / limit, maybeSingle / single, insert /
 * update / delete, and head counts. Embedded selects ("place:places (...)") join on place_id.
 */
type Row = Record<string, unknown>;

export function fakeDb(seed: Record<string, Row[]> = {}) {
  const tables: Record<string, Row[]> = {};
  for (const [k, v] of Object.entries(seed)) tables[k] = v.map((r) => ({ ...r }));
  const t = (name: string) => (tables[name] ??= []);

  function builder(table: string) {
    let op: "select" | "insert" | "update" | "delete" = "select";
    let conflict: string | null = null;
    let payload: Row | Row[] | null = null;
    let embedPlace = false;
    let head = false;
    let wantRows = true;
    const filters: ((r: Row) => boolean)[] = [];
    let order: { col: string; asc: boolean } | null = null;
    let lim: number | null = null;
    const b: Record<string, unknown> = {};
    const run = () => {
      let rows = t(table).filter((r) => filters.every((f) => f(r)));
      if (op === "insert") {
        const list: Row[] = (Array.isArray(payload) ? payload : [payload!]).map((r) => ({ id: r.id ?? `id${Math.random().toString(36).slice(2, 10)}`, ...r }));
        rows = list.map((r) => {
          const same = conflict ? t(table).find((x) => x[conflict!] === r[conflict!]) : null;
          if (same) { Object.assign(same, r, { id: same.id }); return same; }
          t(table).push(r);
          return r;
        });
      } else if (op === "update") rows.forEach((r) => Object.assign(r, payload));
      else if (op === "delete") tables[table] = t(table).filter((r) => !rows.includes(r));
      if (order) { const { col, asc } = order; rows = [...rows].sort((x, y) => (String(x[col] ?? "") < String(y[col] ?? "") ? (asc ? -1 : 1) : asc ? 1 : -1)); }
      if (lim != null) rows = rows.slice(0, lim);
      const out = embedPlace ? rows.map((r) => ({ ...r, place: t("places").find((p) => p.id === r.place_id) ?? null })) : rows;
      return { data: head ? null : wantRows ? out : null, error: null, count: rows.length };
    };
    Object.assign(b, {
      select: (cols?: string, o?: { count?: string; head?: boolean }) => { if (op === "select") wantRows = true; else wantRows = true; embedPlace = !!cols?.includes("place:"); head = !!o?.head; return b; },
      insert: (p: Row | Row[]) => { op = "insert"; payload = p; wantRows = false; return b; },
      upsert: (p: Row | Row[], o?: { onConflict?: string }) => { op = "insert"; payload = p; conflict = o?.onConflict ?? "id"; wantRows = false; return b; },
      update: (p: Row) => { op = "update"; payload = p; wantRows = false; return b; },
      delete: () => { op = "delete"; wantRows = false; return b; },
      eq: (c: string, v: unknown) => { filters.push((r) => r[c] === v); return b; },
      neq: (c: string, v: unknown) => { filters.push((r) => r[c] !== v); return b; },
      gte: (c: string, v: unknown) => { filters.push((r) => String(r[c] ?? "") >= String(v)); return b; },
      is: (c: string, v: unknown) => { filters.push((r) => (r[c] ?? null) === v); return b; },
      not: (c: string, _o: string, v: unknown) => { filters.push((r) => (r[c] ?? null) !== v); return b; },
      in: (c: string, v: unknown[]) => { filters.push((r) => v.includes(r[c])); return b; },
      order: (col: string, o?: { ascending?: boolean }) => { order = { col, asc: o?.ascending !== false }; return b; },
      limit: (n: number) => { lim = n; return b; },
      maybeSingle: () => { wantRows = true; const r = run(); return Promise.resolve({ data: (r.data as Row[] | null)?.[0] ?? null, error: null }); },
      single: () => { wantRows = true; const r = run(); const row = (r.data as Row[] | null)?.[0] ?? null; return Promise.resolve({ data: row, error: row ? null : { message: "no row" } }); },
      then: (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => Promise.resolve(run()).then(ok, bad),
    });
    return b;
  }
  return { from: (name: string) => builder(name), tables } as unknown as { from: (n: string) => unknown; tables: Record<string, Row[]> };
}
