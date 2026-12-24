/** Keeps where a new person came from (signup_sources, migration 042). Server only, and never a reason for a sign-in to fail. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { DIRECT, INVITE, readSource } from "./source";

/** A sign-in link works for an hour, so a sign-up finishes well inside this. Older accounts were here before anything was kept. */
export const NEW_MS = 2 * 60 * 60 * 1000;
export const isNew = (createdAt: string | null | undefined, now = Date.now()): boolean => !!createdAt && now - Date.parse(createdAt) < NEW_MS;

/** The first answer stays; only a trip invite replaces it. */
export async function recordSource(db: SupabaseClient, userId: string, cookie: string | null | undefined, invited = false): Promise<void> {
  try {
    const { error } = await db.from("signup_sources").upsert({ user_id: userId, source: invited ? INVITE : readSource(cookie) ?? DIRECT }, { onConflict: "user_id", ignoreDuplicates: !invited });
    // PGRST205: the table isn't there yet.
    if (error && error.code !== "PGRST205") console.error("[Roam] signup source:", error.message);
  } catch (e) {
    console.error("[Roam] signup source:", e);
  }
}
