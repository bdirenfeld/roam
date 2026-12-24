/** A message from the admin as an email (24 Dec 2026): Brennan's words, the link they can tap, and how to stop them. */
import { FROM_DEFAULT, type InviteMail } from "@/lib/invites/send";
import { STOPS } from "./model";

/** Where an answer goes: the mailbox Brennan reads. */
export const REPLY_TO = "admin@planwithroam.com";
export const subjectFor = (step: string, trip: string | null | undefined): string =>
  step === STOPS[0] ? "Your Roam account" : trip && (step === "Plan" || step === "First trip") ? trip.replace(/\s+/g, " ").trim().slice(0, 100) || "Roam" : "Roam";
/** One line, no line breaks: a subject is a mail header. */
export const cleanSubject = (v: unknown): string | null => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, 200) || null : null);

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const STOP = "Don't want emails from Roam? Reply stop.";

export function adminMail(o: { to: string; subject: string; body: string; from?: string }): InviteMail {
  // Only Roam's own address becomes a link.
  const html = esc(o.body).replace(/https:\/\/planwithroam\.com(?!\.?[\w-])[^\s<]*/g, (u) => { const url = u.replace(/[.,!)]+$/, ""); return `<a href="${url}" style="color:#1A1A2E">${url}</a>${u.slice(url.length)}`; }).replace(/\n/g, "<br>");
  return {
    from: o.from ?? FROM_DEFAULT, to: [o.to], reply_to: REPLY_TO, subject: o.subject,
    text: `${o.body}\n\n${STOP}\n`,
    html: `<div style="font-family:system-ui,-apple-system,'Segoe UI',sans-serif;font-size:16px;line-height:1.5;color:#1A1A2E;max-width:520px"><p style="margin:0">${html}</p><p style="margin:28px 0 0;font-size:13px;color:#6B6B7B">${STOP}</p></div>`,
  };
}
