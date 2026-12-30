/**
 * Sending what Brennan approved (24 Dec 2026): inside Roam, to the AI they connected, or by email. The admin's
 * routes and his connector tools both send here, so the rules are the same. Call it only after checking isAdmin.
 */
import type { createAdminClient } from "@/lib/supabase/admin";
import { isAdmin } from "@/lib/adminView";
import { cleanBody, isUuid } from "@/lib/help/message";
import { sendInviteMail } from "@/lib/invites/send";
import { askedBefore } from "./model";
import { stopLink, stoppedEmails } from "./stop";
import { OWN_WORDS, forApp, isStep } from "./note";
import { adminMail, cleanSubject } from "./email";
import { MOST } from "./shown";
import { rangeLabel } from "./period";
import { readWording, saveWithWording } from "./wording";
import { giveBackAlert, takeAlert } from "./alerts";

type Admin = ReturnType<typeof createAdminClient>;
export type Sent = { sent: string[] } | { error: string; status: number };
export interface Wanted { id?: unknown; userId?: unknown; tripId?: unknown; step?: unknown; subject?: unknown; body?: unknown; wording?: unknown; alertId?: unknown }
const no = (error: string, status: number): Sent => ({ error, status });
const FAILED = "Couldn't send that. Try again.", HAD = "Already sent, or they're blocked. Reload the page.", GONE = "Already sent, or it no longer applies. Reload the page.", IGNORED = "They're ignored. Stop ignoring them first.";
/** The ignored among these people. Null when it can't be read: unsure never sends. */
async function ignoredAmong(db: Admin, who: string[]): Promise<Set<string> | null> {
  const { data, error } = await db.from("admin_people").select("user_id").in("user_id", who).not("ignored_at", "is", null);
  return error ? null : new Set((data ?? []).map((x) => x.user_id as string));
}

/** One or a whole list. They show the next time the person opens Roam, or (`ai`) go to the AI they connected the next time it uses Roam. */
export async function sendNotes(db: Admin, list: Wanted[], by: "app" | "ai"): Promise<Sent> {
  const ai = by === "ai", rows = [];
  for (const m of list) {
    const text = cleanBody(m?.body);
    if (!text || !isUuid(m.id) || !isUuid(m.userId) || isAdmin(m.userId) || !isStep(m.step) || !(m.tripId == null || isUuid(m.tripId))) return no("Write a message first.", 400);
    rows.push({ id: m.id, user_id: m.userId, trip_id: (m.tripId as string | null) ?? null, step: m.step, wording: readWording(m.wording), channel: ai ? "ai" : "app", ...forApp(text), ...(ai ? { body: text, button: null } : {}), status: "sent", sent_at: new Date().toISOString() });
  }
  // A travel warning is approved one at a time, as his own words.
  const alert = list.find((m) => m?.alertId != null)?.alertId;
  if (!rows.length || rows.length > MOST || (alert != null && (!isUuid(alert) || rows.length > 1 || rows[0].step !== OWN_WORDS))) return no("Write a message first.", 400);
  const who = rows.map((r) => r.user_id);
  const [blocked, before, linked] = await Promise.all([
    db.from("admin_people").select("user_id").in("user_id", who).not("blocked_at", "is", null),
    db.from("admin_messages").select("user_id, step, trip_id").in("user_id", who).in("step", Array.from(new Set(rows.map((r) => r.step)))),
    ai ? db.from("mcp_tokens").select("user_id").in("user_id", who).limit(1000) : Promise.resolve({ data: [], error: null }),
  ]);
  const quiet = await ignoredAmong(db, who);
  if (blocked.error || before.error || linked.error || !quiet) return no(FAILED, 503);
  // Ignored people get nothing, his own words included, by hand or by Autopilot.
  if (who.every((id) => quiet.has(id))) return no(IGNORED, 409);
  if (ai && who.some((id) => !(linked.data ?? []).some((x) => x.user_id === id))) return no("They haven't connected an AI.", 409);
  // Two tabs, two taps, or last month: nobody gets the same nudge twice (25 Dec 2026: it used to come round every 14 days).
  const out = new Set((blocked.data ?? []).map((b) => b.user_id)), had = (r: { user_id: string; step: string; trip_id: string | null }) => (before.data ?? []).some((b) => b.user_id === r.user_id && askedBefore({ step: b.step, trip: b.trip_id }, r.step, r.trip_id));
  const fresh = rows.filter((r) => !out.has(r.user_id) && !quiet.has(r.user_id) && (r.step === OWN_WORDS || !had(r)));
  // The screen was out of date: say so, never "sent".
  if (!fresh.length) return no(HAD, 409);
  // Claimed first, so one warning can't go out twice.
  const mine = isUuid(alert) ? await takeAlert(db, alert, fresh[0].user_id) : true;
  if (mine !== true) return mine ? no(FAILED, 503) : no(GONE, 409);
  const { error } = await saveWithWording(fresh, (r) => db.from("admin_messages").upsert(r, { onConflict: "id", ignoreDuplicates: true }));
  if (error && isUuid(alert)) await giveBackAlert(db, alert);
  return error ? no(FAILED, 503) : { sent: fresh.map((r) => r.id) };
}

/** One message, to the address the person signed up with. The address comes from their account, never the request. */
export async function sendEmail(db: Admin, me: string, m: Wanted | null): Promise<Sent> {
  const body = cleanBody(m?.body), subject = cleanSubject(m?.subject);
  // To himself is a test; to another admin is a mistake.
  if (!m || !body || !subject || !isUuid(m.id) || !isUuid(m.userId) || (isAdmin(m.userId) && m.userId !== me) || !isStep(m.step) || !(m.tripId == null || isUuid(m.tripId)) || (m.alertId != null && (!isUuid(m.alertId) || m.step !== OWN_WORDS))) return no("Write a subject and a message first.", 400);
  const key = process.env.RESEND_API_KEY;
  if (!key) return no("Email isn't set up.", 503);
  const [blocked, before, who] = await Promise.all([
    db.from("admin_people").select("user_id").in("user_id", [m.userId]).not("blocked_at", "is", null),
    db.from("admin_messages").select("user_id, step, trip_id").in("user_id", [m.userId]).in("step", [m.step]),
    db.auth.admin.getUserById(m.userId),
  ]);
  const quiet = await ignoredAmong(db, [m.userId]);
  if (blocked.error || before.error || who.error || !quiet) return no(FAILED, 503);
  if (quiet.size) return no(IGNORED, 409);
  const to = who.data.user?.email;
  if (!to) return no("They have no email address.", 409);
  // They pressed "Stop emails from Roam". Unsure is not a reason to email them.
  const stops = await stoppedEmails(db, [m.userId]);
  if (!stops) return no(FAILED, 503);
  if (stops.has(m.userId)) return no("They asked for no emails.", 409);
  if (blocked.data?.length || (m.step !== OWN_WORDS && before.data?.some((b) => askedBefore({ step: b.step, trip: b.trip_id }, m.step as string, m.tripId as string | null)))) return no(HAD, 409);
  const alert = isUuid(m.alertId) ? m.alertId : null, mine = alert ? await takeAlert(db, alert, m.userId) : true;
  if (mine !== true) return mine ? no(FAILED, 503) : no(GONE, 409);
  // Saved first, so a message that went out is never missing from the history.
  const saved = await saveWithWording([{ id: m.id, user_id: m.userId, trip_id: (m.tripId as string | null) ?? null, step: m.step, wording: readWording(m.wording), channel: "email", subject, body, status: "sending" }], (r) => db.from("admin_messages").insert(r[0]));
  if (saved.error) { if (alert) await giveBackAlert(db, alert); return no(FAILED, 503); }
  // The trip the message is about, shown as its photo, name and dates. Missing is fine: the words still go.
  const about = isUuid(m.tripId) ? (await db.from("trips").select("title, destination, start_date, end_date, cover_image_url").eq("id", m.tripId).eq("user_id", m.userId).maybeSingle()).data : null;
  const name = (about?.title || about?.destination || "").trim();
  const trip = name ? { name, dates: about?.start_date ? `${rangeLabel(about.start_date, about.end_date ?? about.start_date)} ${(about.end_date ?? about.start_date).slice(0, 4)}` : null, cover: about?.cover_image_url ?? null } : null;
  const sent = await sendInviteMail(key, adminMail({ to, subject, body, joined: who.data.user?.created_at ?? null, trip, stop: stopLink(m.userId) }));
  if (!sent.ok) {
    await db.from("admin_messages").delete().eq("id", m.id);
    if (alert) await giveBackAlert(db, alert);
    return no(FAILED, 502);
  }
  await db.from("admin_messages").update({ status: "sent", sent_at: new Date().toISOString() }).eq("id", m.id);
  // Kept apart: before migration 046 there is nowhere to put it, and the email has gone either way.
  if (sent.id) await db.from("admin_messages").update({ mail_id: sent.id }).eq("id", m.id);
  return { sent: [m.id] };
}
