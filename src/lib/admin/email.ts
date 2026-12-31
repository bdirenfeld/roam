import { SIGNATURE_HTML, SIGNATURE_TEXT } from "@/lib/mail/signature";
/** A message from the admin as an email (24 Dec 2026): Brennan's words in Roam's look, one button, who it's from and how to stop them. */
import { FROM_DEFAULT, type InviteMail } from "@/lib/invites/send";
import { esc, mailButton, mailShell, tripCard, SITE } from "@/lib/mail/shell";
import { STOPS, firstName, type Person } from "./model";
import { rangeLabel } from "./period";

/** Where an answer goes: the mailbox Brennan reads. */
export const REPLY_TO = "admin@planwithroam.com";
/** The name on his messages. The sign-in link stays plain "Roam". */
export const FROM_NAME = "Brennan at Roam";
export interface SubjectFor { first?: string | null; trip?: { name?: string | null; country?: string | null; start?: string | null; end?: string | null } | null }
const one = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, 150);
/**
 * The standard subject for each time a message is warranted (his list, 24 Dec 2026). Their own name, trip and dates,
 * and nothing that reads as a deadline: "Don't make them sound alarming".
 */
export function subjectFor(step: string, who: SubjectFor = {}): string {
  const first = who.first && who.first !== "there" ? one(who.first) : "", t = who.trip;
  if (step === STOPS[0]) return first ? `${first}, your Roam account is ready` : "Your Roam account is ready";
  if (step === "First trip") return first ? `Where to first, ${first}?` : "Where to first?";
  if (step === "Next trip") return first ? `Where to next, ${first}?` : "Where to next?";
  if (step === "Plan" && t) {
    const what = t.country ? `Your ${one(t.country)} trip` : one(t.name ?? ""), when = t.start ? rangeLabel(t.start, t.end ?? t.start) : "";
    if (what) return when ? `${what}, ${when}` : what;
  }
  return "Roam";
}
/** The same, for someone on the People list. */
export const subjectOf = (p: Person, step: string): string => subjectFor(step, { first: firstName(p), trip: p.main });
/** One line, no line breaks: a subject is a mail header. */
export const cleanSubject = (v: unknown): string | null => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, 200) || null : null);

const STOP = "Don't want emails from Roam? Reply stop.";
/** Only Roam's own address becomes a link or a button. */
const OURS = /https:\/\/planwithroam\.com(?!\.?[\w-])[^\s<]*/;
const tidy = (u: string) => u.replace(/[.,!)]+$/, "");
/** What the button says, from where it goes. */
export function buttonFor(url: string): string {
  let u: URL;
  try { u = new URL(url); } catch { return "Open Roam"; }
  if (u.searchParams.get("plan") === "1") return "Open Plan my trip";
  if (u.pathname === "/trips/new") return "Start a trip";
  if (u.searchParams.has("signin") || u.pathname === "/login") return "Sign in";
  return /^\/trips\/[^/]+/.test(u.pathname) ? "Open your trip" : "Open Roam";
}
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Toronto" });

export function adminMail(o: { to: string; subject: string; body: string; from?: string; joined?: string | null; trip?: { name: string; dates?: string | null; cover?: string | null } | null; /** Their own link to stop these (lib/admin/stop). */ stop?: string | null }): InviteMail {
  // The first link of ours becomes the button; the words that led to it end as a sentence.
  const hit = o.body.match(OURS), url = hit ? tidy(hit[0]) : null;
  const words = url ? o.body.replace(new RegExp(`\\s*[:,]?\\s*${url.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`), (m, at: number, all: string) => (/[.!?]\s*$/.test(all.slice(0, at)) || /^[.!?]/.test(all.slice(at + m.length)) ? "" : ".")).trim() : o.body;
  const html = esc(words).replace(new RegExp(OURS.source, "g"), (u) => { const link = tidy(u); return `<a href="${link}" style="color:#1A1A2E">${link}</a>${u.slice(link.length)}`; }).replace(/\n/g, "<br>");
  const joined = o.joined && !Number.isNaN(Date.parse(o.joined)) ? `You signed up for Roam on ${day(o.joined)} as ${esc(o.to)}.<br>` : "";
  return {
    from: o.from ?? FROM_DEFAULT.replace(/^[^<]*</, `${FROM_NAME} <`), to: [o.to], reply_to: REPLY_TO, subject: o.subject,
    text: `${o.body}\n\n${SIGNATURE_TEXT}\n\nReply to this email to reach me.\n\n${o.stop ? `Stop emails from Roam: ${o.stop}` : STOP}\n`,
    html: mailShell({
      preview: words.replace(/\s+/g, " "),
      inner: `<p style="margin:0;font-size:16px">${html}</p>` + (o.trip ? tripCard(o.trip) : "") + (url ? mailButton(buttonFor(url), url) : "") +
        `<div style="margin:22px 0 0">${SIGNATURE_HTML}</div><p style="margin:14px 0 0;font-size:13px;color:#6B6B7B">Reply to this email to reach me.</p>`,
      foot: `${joined}${o.stop ? `<a href="${esc(o.stop)}" style="color:inherit">Stop emails from Roam</a>` : STOP} &middot; ${SITE}`,
    }),
  };
}
