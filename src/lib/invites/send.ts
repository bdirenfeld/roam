import type { SupabaseClient } from "@supabase/supabase-js";
import { inviteLines } from "@/lib/shareCopy";

/**
 * Sending a journey invite, shared by the Trip settings screen (/api/share/send-invite) and the
 * AI connector's share_trip tool (5 Dec 2026, Brennan: "give the AI tools the ability to share
 * the trip with other people, similar to how someone would go into settings, type in an email
 * address, and share it"). One email, one wording, one record of who was emailed, whichever door
 * it came through.
 */

/** The share link's token: two UUIDs' worth of randomness (the link is the whole permission). */
export function newShareToken(): string {
  return (crypto.randomUUID() + crypto.randomUUID()).replace(/-/g, "").slice(0, 24);
}

/** Deliberately loose: the mail provider is the real validator. */
export const looksLikeEmail = (s: string) => /^\S+@\S+\.\S+$/.test(s);

export const FROM_DEFAULT = "Roam <onboarding@resend.dev>";

export interface InviteMail { from: string; to: string[]; reply_to?: string; subject: string; text: string; html: string }

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** The email itself: who is inviting, to which journey, and the link that just opens. */
export function inviteMail(o: { to: string; url: string; senderName: string; senderEmail?: string | null; journey: string; start?: string | null; end?: string | null; from?: string }): InviteMail {
  const copy = inviteLines(o.senderName, o.journey, o.start, o.end);
  return {
    from: o.from ?? FROM_DEFAULT,
    to: [o.to],
    reply_to: o.senderEmail ?? undefined,
    subject: copy.subject,
    text: `${copy.lead}\n\n${o.url}\n\n${copy.how}\n\n— ${o.senderName}, via Roam\n`,
    html:
      `<div style="font-family:system-ui,-apple-system,'Segoe UI',sans-serif;color:#1A1A2E;line-height:1.6">` +
      `<p style="font-size:17px;margin:0 0 6px">${escapeHtml(copy.lead)}</p>` +
      `<p style="color:rgba(26,26,46,.7);margin:0 0 16px">${escapeHtml(copy.how)}</p>` +
      `<p><a href="${o.url}" style="display:inline-block;background:#1A1A2E;color:#F5F4F1;` +
      `padding:10px 18px;border-radius:999px;text-decoration:none;font-weight:600">See the plan</a></p>` +
      `<p style="color:rgba(26,26,46,.55);font-size:13px">Or open: ${o.url}</p>` +
      `</div>`,
  };
}

export type SendResult = { ok: true } | { ok: false; status: number; detail: string };

/** Hand it to Resend. The provider's own words come back on a refusal, because only they say what's wrong. */
export async function sendInviteMail(key: string, mail: InviteMail): Promise<SendResult> {
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(mail),
    });
    if (res.ok) return { ok: true };
    const raw = await res.text();
    console.error("[Roam] Invite send failed:", res.status, raw);
    let detail = `Resend refused it (${res.status}).`;
    try {
      const parsed = JSON.parse(raw) as { message?: string; error?: string };
      if (parsed.message || parsed.error) detail = String(parsed.message ?? parsed.error);
    } catch { /* keep the status-code version */ }
    return { ok: false, status: res.status, detail };
  } catch (err) {
    console.error("[Roam] Invite send threw:", err);
    return { ok: false, status: 0, detail: "The email could not be sent." };
  }
}

/**
 * Log the send, so the settings screen can say who was emailed. Best effort: the email has gone.
 * Not an upsert: the unique index is on (trip_id, lower(email)), which ON CONFLICT cannot name
 * (that failed with 42P10 on every send, 19–23 Sep 2026). Look up, then update or insert.
 */
export async function recordInvite(admin: SupabaseClient, tripId: string, email: string, invitedBy: string): Promise<void> {
  try {
    const lower = email.trim().toLowerCase();
    const { data: existing, error: readErr } = await admin.from("trip_invites").select("id").eq("trip_id", tripId).eq("email", lower).maybeSingle();
    if (readErr) throw readErr;
    const { error } = existing
      ? await admin.from("trip_invites").update({ invited_by: invitedBy, created_at: new Date().toISOString() }).eq("id", (existing as { id: string }).id)
      : await admin.from("trip_invites").insert({ trip_id: tripId, email: lower, invited_by: invitedBy });
    if (error) throw error;
  } catch (err) {
    console.error("[Roam] Invite recorded failed (email was sent):", err);
  }
}
