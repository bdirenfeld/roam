import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin/guard";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAdmin } from "@/lib/adminView";
import { cleanBody, isUuid } from "@/lib/help/message";
import { sendInviteMail } from "@/lib/invites/send";
import { SENT_DAYS } from "@/lib/admin/model";
import { OWN_WORDS, isStep } from "@/lib/admin/note";
import { adminMail, cleanSubject } from "@/lib/admin/email";

const no = (error: string, status: number) => NextResponse.json({ error }, { status });
const FAILED = "Couldn't send that. Try again.";

/** One message Brennan approved, to the address the person signed up with. The address comes from their account, never the request. */
export async function POST(req: NextRequest) {
  const gate = await requireAdmin();
  if ("response" in gate) return gate.response;
  const m = (await req.json().catch(() => null)) as { id?: unknown; userId?: unknown; tripId?: unknown; step?: unknown; subject?: unknown; body?: unknown } | null;
  const body = cleanBody(m?.body), subject = cleanSubject(m?.subject);
  // To himself is a test; to another admin is a mistake.
  if (!m || !body || !subject || !isUuid(m.id) || !isUuid(m.userId) || (isAdmin(m.userId) && m.userId !== gate.userId) || !isStep(m.step) || !(m.tripId == null || isUuid(m.tripId))) return no("Write a subject and a message first.", 400);
  const key = process.env.RESEND_API_KEY;
  if (!key) return no("Email isn't set up.", 503);
  const db = createAdminClient();
  const [blocked, before, who] = await Promise.all([
    db.from("admin_people").select("user_id").in("user_id", [m.userId]).not("blocked_at", "is", null),
    db.from("admin_messages").select("user_id, step").in("user_id", [m.userId]).gte("created_at", new Date(Date.now() - SENT_DAYS * 86400000).toISOString()),
    db.auth.admin.getUserById(m.userId),
  ]);
  if (blocked.error || before.error || who.error) return no(FAILED, 503);
  const to = who.data.user?.email;
  if (!to) return no("They have no email address.", 409);
  if (blocked.data?.length || (m.step !== OWN_WORDS && before.data?.some((b) => b.step === m.step))) return no("Already sent, or they're blocked. Reload the page.", 409);
  // Saved first, so a message that went out is never missing from the history.
  const saved = await db.from("admin_messages").insert({ id: m.id, user_id: m.userId, trip_id: (m.tripId as string | null) ?? null, step: m.step, channel: "email", subject, body, status: "sending" });
  if (saved.error) return no(FAILED, 503);
  const sent = await sendInviteMail(key, adminMail({ to, subject, body, from: process.env.SHARE_FROM_EMAIL }));
  if (!sent.ok) {
    await db.from("admin_messages").delete().eq("id", m.id);
    return no(FAILED, 502);
  }
  await db.from("admin_messages").update({ status: "sent", sent_at: new Date().toISOString() }).eq("id", m.id);
  return NextResponse.json({ sent: [m.id] });
}
