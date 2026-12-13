/**
 * The airports a destination flies into, looked up once and kept (find_cache "airports|<destination>").
 * Shared by the Bookings sheet's /api/booking/airports and the connector's get_booking_links
 * (12 Dec 2026: a New York trip whose Bookings sheet had never been opened gave the AI a flights link
 * with no destination and route_complete: false, because the connector only read the cache).
 */
import type Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AIRPORTS_MODEL, airportsKey, airportsPrompt, parseAirports } from "./airports";
import { addSpend, overBudget } from "@/lib/api/spend";

/** The cached codes, or null when this destination was never looked up. */
export async function cachedAirports(db: SupabaseClient | null, destination: string): Promise<string[] | null> {
  if (!db) return null;
  const { data: hit } = await db.from("find_cache").select("results").eq("key", airportsKey(destination)).maybeSingle();
  const cached = (hit?.results as { airports?: unknown } | null)?.airports;
  return Array.isArray(cached) ? cached.filter((c): c is string => typeof c === "string") : null;
}

/**
 * Cache first; else Claude Haiku once, kept for good (even an empty answer: one call per destination,
 * ever). Null when it can't be looked up now (no key, today's spend cap reached, Claude failed).
 */
export async function lookupAirports(db: SupabaseClient | null, client: Pick<Anthropic, "messages"> | null, destination: string, lat: number | null, lng: number | null): Promise<string[] | null> {
  const dest = destination.trim();
  if (!dest) return [];
  const have = await cachedAirports(db, dest);
  if (have) return have;
  if (!client || (await overBudget(db))) return null;
  try {
    const res = await client.messages.create({ model: AIRPORTS_MODEL, max_tokens: 100, messages: [{ role: "user", content: airportsPrompt(dest, lat, lng) }] });
    await addSpend(db, "booking airports", res.usage as Parameters<typeof addSpend>[2], res.model);
    const text = res.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("\n");
    const airports = parseAirports(text);
    if (db) await db.from("find_cache").upsert({ key: airportsKey(dest), results: { airports }, created_at: new Date().toISOString() });
    return airports;
  } catch (e) {
    console.error("[booking/airports]", e);
    return null;
  }
}
