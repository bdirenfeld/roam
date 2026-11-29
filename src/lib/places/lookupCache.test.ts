import { describe, it, expect, vi } from "vitest";
import { fakeDb } from "@/testing/fakeDb";
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => { throw new Error("no admin in tests"); } }));
import { cachedLookup, cacheKey, hitRate } from "./lookupCache";

// The shared cache for paid Google lookups (29 Nov 2026, scale brief item 3).
function db() {
  const d = fakeDb({ find_cache: [] });
  const bumps: { k: string; hit: boolean }[] = [];
  (d as unknown as { rpc: unknown }).rpc = async (_f: string, a: { k: string; hit: boolean }) => { bumps.push(a); return { error: null }; };
  return { d: d as never, raw: d, bumps };
}

describe("cachedLookup", () => {
  it("the second identical lookup is served from the cache, and both are counted", async () => {
    const { d, bumps } = db();
    const fetcher = vi.fn(async () => [{ name: "Uffizi Gallery" }]);
    const key = cacheKey("search", "Uffizi  Gallery", "43.77", "11.25", 5);
    expect(await cachedLookup("search", key, 30, fetcher, d)).toEqual([{ name: "Uffizi Gallery" }]);
    expect(await cachedLookup("search", cacheKey("search", "uffizi gallery", "43.77", "11.25", 5), 30, fetcher, d)).toEqual([{ name: "Uffizi Gallery" }]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    await new Promise((r) => setTimeout(r, 0));
    expect(bumps).toEqual([{ k: "search", hit: false }, { k: "search", hit: true }]);
  });
  it("nothing found or an error is not kept, so the next lookup asks again", async () => {
    const { d, raw } = db();
    const fetcher = vi.fn(async () => null);
    expect(await cachedLookup("details", "details|x", 30, fetcher, d)).toBeNull();
    expect(await cachedLookup("details", "details|x", 30, fetcher, d)).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect((raw.tables.find_cache as unknown[]).length).toBe(0);
  });
  it("an entry older than its days is fetched again", async () => {
    const { d, raw } = db();
    raw.tables.find_cache.push({ key: "route|a", results: { v: 1 }, created_at: "2020-01-01T00:00:00Z" });
    expect(await cachedLookup("route", "route|a", 30, async () => 2, d)).toBe(2);
  });
  it("without a database it just fetches", async () => {
    expect(await cachedLookup("search", "k", 30, async () => "x", null)).toBe("x");
  });
  it("hit rate reads as a percentage, or nothing when there were no lookups", () => {
    expect(hitRate(31, 19)).toBe("62%");
    expect(hitRate(0, 0)).toBeNull();
  });
});
