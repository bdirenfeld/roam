/** "Stop emails from Roam" (25 Dec 2026): the link in every email from the admin, and who has used it. */
import { createHmac, timingSafeEqual } from "node:crypto";
import type { createAdminClient } from "@/lib/supabase/admin";
import { isUuid } from "@/lib/help/message";

type Admin = ReturnType<typeof createAdminClient>;
const SITE = "https://planwithroam.com";

/** Only Roam can make one: signed with a key that never leaves the server. Null when there is no key. */
export function stopKey(userId: string): string | null {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return key ? createHmac("sha256", key).update(`roam-stop:${userId}`).digest("hex").slice(0, 32) : null;
}
/** Null when it can't be signed: the email then says to reply instead. */
export function stopLink(userId: string): string | null {
  const k = stopKey(userId);
  return k ? `${SITE}/stop?u=${userId}&k=${k}` : null;
}
/** The link is theirs and Roam made it. */
export function stopAllowed(u: unknown, k: unknown): u is string {
  if (!isUuid(u) || typeof k !== "string") return false;
  const want = stopKey(u);
  if (!want) return false;
  const a = Buffer.from(want), b = Buffer.from(k);
  return a.length === b.length && timingSafeEqual(a, b);
}
/** Kept on the person (migration 045). False when it couldn't be saved. */
export async function stopEmails(db: Admin, userId: string): Promise<boolean> {
  const now = new Date().toISOString();
  const { error } = await db.from("admin_people").upsert({ user_id: userId, no_email_at: now, updated_at: now });
  if (error) console.error("[Roam] stop emails:", error.message);
  return !error;
}
/** Who asked for no emails, among these people or everyone. Null when it can't be read: unsure is not a reason to email someone. */
export async function stoppedEmails(db: Admin, ids?: string[]): Promise<Set<string> | null> {
  const out = new Set<string>();
  if (ids) {
    // A few people at most (one email, or one list of 200): one read.
    const { data, error } = await db.from("admin_people").select("user_id, no_email_at").in("user_id", ids).not("no_email_at", "is", null);
    return error ? null : new Set((data ?? []).map((r) => r.user_id as string));
  }
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from("admin_people").select("user_id, no_email_at").not("no_email_at", "is", null).order("user_id").range(from, from + 999);
    if (error) return null;
    for (const r of data ?? []) out.add(r.user_id as string);
    if ((data ?? []).length < 1000) return out;
  }
}
