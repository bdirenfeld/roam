import { createAdminClient } from "@/lib/supabase/admin";

/**
 * One shared cache for paid Google lookups (29 Nov 2026, scale brief item 3). A place's identity
 * and a search's answer do not change between users, so the first lookup pays and everyone after
 * reads public.find_cache (service role only; nobody signed in can write into it). Each lookup
 * counts as a hit or a miss in public.lookup_stats, which /admin shows as a hit rate.
 *
 * `fetcher` returning null means "don't keep this" (an error, nothing found): it is not cached.
 */
export type LookupKind = "search" | "details" | "route";
type Admin = ReturnType<typeof createAdminClient>;

let shared: Admin | null | undefined;
function admin(): Admin | null {
  if (shared === undefined) {
    try { shared = createAdminClient(); } catch { shared = null; }
  }
  return shared;
}

export function cacheKey(kind: LookupKind, ...parts: (string | number | null | undefined)[]): string {
  return [kind, ...parts.map((p) => (p == null ? "" : String(p).trim().toLowerCase().replace(/\s+/g, " ")))].join("|");
}

export async function bump(kind: LookupKind, hit: boolean, db: Admin | null = admin()): Promise<void> {
  if (!db) return;
  try { await db.rpc("bump_lookup", { k: kind, hit }); } catch { /* counting never blocks a lookup */ }
}

export async function cachedLookup<T>(kind: LookupKind, key: string, days: number, fetcher: () => Promise<T | null>, db: Admin | null = admin()): Promise<T | null> {
  if (db) {
    try {
      const since = new Date(Date.now() - days * 86400000).toISOString();
      const { data } = await db.from("find_cache").select("results").eq("key", key).gte("created_at", since).maybeSingle();
      if (data) { void bump(kind, true, db); return (data as { results: { v: T } }).results.v; }
    } catch { /* a cache that can't be read is a miss */ }
  }
  void bump(kind, false, db);
  const v = await fetcher();
  if (v != null && db) {
    try { await db.from("find_cache").upsert({ key, results: { v }, created_at: new Date().toISOString() }, { onConflict: "key" }); } catch { /* keep going without it */ }
  }
  return v;
}

/** "62%" or null when there were no lookups. */
export function hitRate(hits: number, misses: number): string | null {
  const n = hits + misses;
  return n > 0 ? `${Math.round((hits / n) * 100)}%` : null;
}
