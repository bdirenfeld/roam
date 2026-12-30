/**
 * The owner's answer to someone who wrote in (30 Dec 2026). The Messages page's route and the connector's admin_reply
 * both answer here, so a reply is the same row whichever sent it. Call it only after checking isAdmin.
 */
import type { createAdminClient } from "@/lib/supabase/admin";
import { cleanBody, isUuid } from "@/lib/help/message";
import { OWN_WORDS } from "./note";

type Admin = ReturnType<typeof createAdminClient>;
export type Replied = { sent: true } | { error: string; status: number };
const FAILED = "Couldn't send that. Try again.";

/** Into one Help thread (a person's trip, or their general one), and only where that person has written. */
export async function replyInHelp(db: Admin, by: string, r: { id?: unknown; userId?: unknown; tripId?: unknown; body?: unknown }): Promise<Replied> {
  const body = cleanBody(r.body), tripId = r.tripId ?? null;
  if (!body || !isUuid(r.id) || !isUuid(r.userId) || !(tripId === null || isUuid(tripId))) return { error: "Write a reply first.", status: 400 };
  const theirs = db.from("help_messages").select("id").eq("user_id", r.userId).eq("from_admin", false);
  const { data: wrote, error: readErr } = await (tripId ? theirs.eq("trip_id", tripId) : theirs.is("trip_id", null)).limit(1).maybeSingle();
  if (readErr) return { error: FAILED, status: 503 };
  if (!wrote) return { error: "Not found", status: 404 };
  const { error } = await db.from("help_messages").insert({ id: r.id, user_id: r.userId, trip_id: tripId, from_admin: true, body, context: { by } });
  // 23505: the same reply sent twice. It is already there.
  return error && error.code !== "23505" ? { error: FAILED, status: 503 } : { sent: true };
}

/** An email answered from the mailbox, kept in the person's history beside everything else sent to them. The email has gone either way. */
export async function keepMailReply(db: Admin, r: { id: string; userId: string; subject: string; body: string }): Promise<boolean> {
  const now = new Date().toISOString();
  const { error } = await db.from("admin_messages").insert({ id: r.id, user_id: r.userId, trip_id: null, step: OWN_WORDS, channel: "email", subject: r.subject.slice(0, 200), body: r.body, status: "sent", sent_at: now });
  if (error && error.code !== "23505") console.error("[Roam] admin reply: not kept in the history:", error.message);
  return !error || error.code === "23505";
}
