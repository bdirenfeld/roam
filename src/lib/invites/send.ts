import type { SupabaseClient } from "@supabase/supabase-js";
import { inviteLines, firstWord, type InviteSummary } from "@/lib/shareCopy";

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

/** Every email Roam sends. A real inbox (his, in Outlook), so a reply always lands. Here, not in a setting: nothing about it is secret. */
export const FROM_DEFAULT = "Roam <admin@planwithroam.com>";

export interface InviteMail { from: string; to: string[]; reply_to?: string; subject: string; text: string; html: string }

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** "Brennan via Roam <admin@planwithroam.com>": the sender's name on the From line, the address unchanged. */
export function fromAs(from: string, senderName: string): string {
  const addr = from.match(/<([^>]+)>/)?.[1] ?? from;
  const who = firstWord(senderName).replace(/["<>]/g, "");
  return who && !who.includes("@") ? `${who} via Roam <${addr}>` : from;
}

/**
 * The email itself (20 Dec 2026, as mocked): who invited you, the trip's photo
 * with its name and dates, a line or two on what it holds, and one button.
 */
export function inviteMail(o: { to: string; url: string; senderName: string; senderEmail?: string | null; journey: string; start?: string | null; end?: string | null; from?: string; cover?: string | null; summary?: InviteSummary }): InviteMail {
  const copy = inviteLines(o.senderName, o.journey, o.start, o.end, o.summary);
  const title = escapeHtml(o.journey);
  const cover = o.cover && /^https:\/\//.test(o.cover) ? o.cover.replace(/"/g, "%22") : null;
  // A dark ground under the photo keeps the white words readable where an email app drops background images.
  const card =
    `<div style="border-radius:16px;overflow:hidden;background:#1A1A2E${cover ? ` url('${cover}') center/cover` : ""}">` +
    `<div style="padding:110px 16px 14px;background:linear-gradient(rgba(0,0,0,0) 30%,rgba(0,0,0,.6))">` +
    `<div style="color:#fff;font-size:21px;font-weight:700;line-height:1.25">${title}</div>` +
    (copy.dates ? `<div style="color:#fff;opacity:.9;font-size:14px">${escapeHtml(copy.dates)}</div>` : "") +
    `</div></div>`;
  return {
    from: fromAs(o.from ?? FROM_DEFAULT, o.senderName),
    to: [o.to],
    reply_to: o.senderEmail ?? undefined,
    subject: copy.subject,
    text: `${copy.lead}\n\n${o.journey}${copy.dates ? `, ${copy.dates}` : ""}\n${copy.lines.join("\n")}\n\nOpen the trip: ${o.url}\n`,
    html:
      `<div style="font-family:system-ui,-apple-system,'Segoe UI',sans-serif;color:#1A1A2E;line-height:1.5;max-width:440px">` +
      `<p style="font-size:16px;margin:0 0 14px">${escapeHtml(copy.lead)}</p>` +
      card +
      `<p style="font-size:14.5px;color:rgba(26,26,46,.75);margin:12px 2px 0">${copy.lines.map(escapeHtml).join("<br>")}</p>` +
      `<p style="margin:18px 0 0"><a href="${o.url}" style="display:block;text-align:center;background:#1A1A2E;color:#F5F4F1;` +
      `padding:14px;border-radius:999px;text-decoration:none;font-weight:600;font-size:15px">Open the trip</a></p>` +
      `</div>`,
  };
}

export type SendResult = { ok: true; /** The mail service's id for it, to ask later whether it bounced. */ id?: string } | { ok: false; status: number; detail: string };

/** Hand it to Resend. The provider's own words come back on a refusal, because only they say what's wrong. */
export async function sendInviteMail(key: string, mail: InviteMail): Promise<SendResult> {
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(mail),
    });
    if (res.ok) {
      const id = await res.json().then((j: { id?: unknown } | null) => (typeof j?.id === "string" ? j.id : null)).catch(() => null);
      return id ? { ok: true, id } : { ok: true };
    }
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
