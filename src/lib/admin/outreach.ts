import { signedHtml } from "@/lib/mail/signature";
/**
 * Emails to people who don't have Roam yet (30 Dec 2026): the owner's own words to each, from admin@planwithroam.com,
 * approved name by name through the connector. An address is written to once, ever; anyone who says no, or whose
 * email comes back, is never written to again. Call it only after checking isAdmin.
 */
import type { createAdminClient } from "@/lib/supabase/admin";
import type { MailIn, NewMail } from "./mailbox";

type Admin = ReturnType<typeof createAdminClient>;
/** The most one call sends. The caller paces the rest. */
export const OUTREACH_MOST = 50;
export const SUBJECT_MOST = 200, MESSAGE_MOST = 4000, NAME_MOST = 100, WAVE_MOST = 60;
/** Under every one, in his voice. */
export const OPT_OUT_LINE = "Not interested? Reply 'no thanks' and I won't email again.";
export const withFooter = (message: string): string => `${message.trim()}\n\n${OPT_OUT_LINE}`;
/** The email as it goes out: his words, his signature, then the way to say no under it. */
export const outreachHtml = (message: string): string => signedHtml(message, OPT_OUT_LINE);

export interface Wanted { email: string; name: string | null; subject: string; message: string }
export interface LogRow { email: string; name: string | null; subject: string | null; body?: string | null; wave: string | null; status: string; sent_at: string | null; opted_out_at: string | null; opted_out_why: string | null }

const EMAIL = /^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/;
export const cleanEmail = (v: unknown): string | null => { const e = typeof v === "string" ? v.trim().toLowerCase() : ""; return e.length <= 254 && EMAIL.test(e) && !e.includes("..") ? e : null; };
const line = (v: unknown, most: number): string | null => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, most) || null : null);
export const cleanWave = (v: unknown): string | null => line(v, WAVE_MOST);

/** One entry as it was given: ready to send, or why it can't be read. Nothing here knows who has an account. */
export function readOne(v: unknown): Wanted | { email: string | null; why: string } {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>, shown = typeof o.email === "string" ? o.email.trim().slice(0, 254) : null, email = cleanEmail(o.email);
  if (!email) return { email: shown, why: "Not a valid email address" };
  const subject = line(o.subject, SUBJECT_MOST), message = typeof o.message === "string" ? o.message.replace(/\r\n?/g, "\n").trim() : "";
  if (!subject) return { email, why: "No subject" };
  if (!message) return { email, why: "No message" };
  if (message.length > MESSAGE_MOST) return { email, why: `Message is over ${MESSAGE_MOST.toLocaleString("en-CA")} characters` };
  return { email, name: line(o.name, NAME_MOST), subject, message };
}

const NO = /\b(no,? thanks?|no thank you|not interested|unsubscribe|remove me|take me off|stop (emailing|contacting|sending)|do ?n[o']t (email|contact|write)|opt(ing)? ?out|leave me alone)\b/i;
const BOUNCER = /^(postmaster|mailer-daemon|microsoftexchange)/i;
/**
 * Who said no, read from the mailbox: someone written to who answered with a no, and an address whose email came
 * back. Only among the addresses given: a stranger's "no thanks" about something else is not an opt-out.
 */
export function saidNo(mail: MailIn[], contacted: ReadonlySet<string>): Map<string, { at: string; why: string }> {
  const out = new Map<string, { at: string; why: string }>(), keep = (email: string, at: string, why: string) => { const had = out.get(email); if (!had || at < had.at) out.set(email, { at, why }); };
  for (const e of mail) {
    const text = `${e.subject}\n${e.body}`;
    if (contacted.has(e.from) && NO.test(e.body.slice(0, 600))) keep(e.from, e.at, "Replied no thanks");
    else if (BOUNCER.test(e.from)) for (const a of Array.from(contacted)) if (text.toLowerCase().includes(a)) keep(a, e.at, "The email bounced");
  }
  return out;
}

export interface Sorted { to: Wanted[]; cannot: { email: string | null; name?: string | null; why_not: string }[] }
const day = (at: string | null) => (at ?? "").slice(0, 10);
/** Who can be written to, and for everyone else the reason: has an account, written to before, said no, bounced, a bad address, twice on this list. */
export function sortOut(given: unknown[], accounts: ReadonlySet<string>, log: ReadonlyMap<string, LogRow>, no: ReadonlyMap<string, { at: string; why: string }>): Sorted {
  const to: Wanted[] = [], cannot: Sorted["cannot"] = [], seen = new Set<string>();
  for (const v of given) {
    const w = readOne(v);
    if ("why" in w) { cannot.push({ email: w.email, why_not: w.why }); continue; }
    const row = log.get(w.email), said = no.get(w.email);
    const why = seen.has(w.email) ? "On this list twice"
      : accounts.has(w.email) ? "Already has a Roam account"
      : row?.opted_out_at ? `Opted out on ${day(row.opted_out_at)}: ${row.opted_out_why ?? "asked not to be emailed"}`
      : said ? `Opted out on ${day(said.at)}: ${said.why}`
      : row && row.status !== "never" ? `Already contacted on ${day(row.sent_at) || "an earlier try"}${row.wave ? ` (${row.wave})` : ""}`
      : null;
    seen.add(w.email);
    if (why) cannot.push({ email: w.email, name: w.name, why_not: why }); else to.push(w);
  }
  return { to, cannot };
}

/** The whole log, a page at a time. Null when it can't be read: unsure never sends. */
export async function readLog(db: Admin): Promise<Map<string, LogRow> | null> {
  const out = new Map<string, LogRow>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from("admin_outreach").select("email, name, subject, wave, status, sent_at, opted_out_at, opted_out_why").order("email").range(from, from + 999);
    if (error) { console.error("[Roam] outreach log:", error.message); return null; }
    for (const r of (data ?? []) as LogRow[]) out.set(r.email, r);
    if ((data ?? []).length < 1000) return out;
  }
}
/** Keeps a no that the mailbox showed, so it holds after the email has left the mailbox's newest. Quietly: the answer in hand is right either way. */
export async function keepNos(db: Admin, log: ReadonlyMap<string, LogRow>, no: ReadonlyMap<string, { at: string; why: string }>): Promise<void> {
  for (const [email, n] of Array.from(no.entries())) {
    if (log.get(email)?.opted_out_at) continue;
    const { error } = await db.from("admin_outreach").update({ opted_out_at: n.at, opted_out_why: n.why }).eq("email", email);
    if (error) console.error("[Roam] outreach opt-out not kept:", error.message);
  }
}

export interface Went { email: string; name: string | null; sent: boolean; problem?: string }
/**
 * Sends each one by itself. The address is claimed in the log first, so two yeses at once can't write to it twice;
 * a claim whose email didn't go is given back, so it can be tried again.
 */
export async function sendOutreach(db: Admin, by: string, list: Wanted[], wave: string | null, send: (m: NewMail[]) => Promise<(string | null)[]>): Promise<Went[]> {
  const out: Went[] = [], claimed: Wanted[] = [];
  for (const w of list) {
    const { error } = await db.from("admin_outreach").insert({ email: w.email, name: w.name, subject: w.subject, body: withFooter(w.message), wave, status: "sending", sent_by: by });
    if (error) out.push({ email: w.email, name: w.name, sent: false, problem: error.code === "23505" ? "Already contacted a moment ago" : "Couldn't keep a record, so it wasn't sent. Try again." });
    else claimed.push(w);
  }
  const answers = claimed.length ? await send(claimed.map((w) => ({ to: w.email, name: w.name, subject: w.subject, text: withFooter(w.message), html: outreachHtml(w.message) }))) : [];
  for (let i = 0; i < claimed.length; i++) {
    const w = claimed[i], problem = answers[i] ?? null;
    if (problem) { await db.from("admin_outreach").delete().eq("email", w.email).eq("status", "sending"); out.push({ email: w.email, name: w.name, sent: false, problem }); continue; }
    const { error } = await db.from("admin_outreach").update({ status: "sent", sent_at: new Date().toISOString() }).eq("email", w.email);
    if (error) console.error("[Roam] outreach: sent but not marked:", error.message);
    out.push({ email: w.email, name: w.name, sent: true });
  }
  return out;
}
