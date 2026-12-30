/**
 * Everything the admin's screens count from, in one read (24 Dec 2026). The page and the owner's connector tools
 * (lib/mcp/adminTools) both load it here, so they can't disagree. Call it only after checking isAdmin.
 */
import type { createAdminClient } from "@/lib/supabase/admin";
import { conversations, type Conversation, type HelpRow } from "@/lib/help/message";
import { livesFrom, type Lives } from "./lives";
import type { Snapshot } from "./model";
import { addTracking, type Tracking } from "./results";
import { openAlerts } from "./alerts";
import { stoppedEmails } from "./stop";
import { readMailbox } from "./mailbox";

type Admin = ReturnType<typeof createAdminClient>;
/** What "missing" says when Microsoft wouldn't hand over the mailbox. */
export const MAILBOX_MISSING = "email sent to admin@planwithroam.com";
export interface AdminData {
  snapshot: Snapshot; today: string;
  /** What people wrote in Roam's Help and is still waiting for an answer: the number beside Feedback. */
  waiting: Conversation[];
  /** What couldn't be read this time. The page shows the rest; the connector says so. */
  missing: string[];
}

/** Address, city, country and passport for everyone who gave one. A page at a time: the API stops at 1,000 rows. */
async function lives(db: Admin, missing: string[]): Promise<Map<string, Lives>> {
  const out = new Map<string, Lives>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from("users").select("id, home_city, home_country, passport_country, home_address").or("home_city.not.is.null,home_country.not.is.null,passport_country.not.is.null,home_address.not.is.null").order("id").range(from, from + 999);
    if (error) { console.error("[Roam] admin: where people live:", error.message); missing.push("where people live"); }
    for (const u of data ?? []) out.set(u.id, livesFrom(u));
    if (error || (data ?? []).length < 1000) return out;
  }
}

/** The trips that are cruises: anything with a port planned. */
async function cruises(db: Admin, missing: string[]): Promise<Set<string>> {
  const out = new Set<string>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from("cards").select("id, trip_id, places!inner(sub_type)").eq("places.sub_type", "port").eq("status", "in_itinerary").eq("archived", false).order("id").range(from, from + 999);
    if (error) { console.error("[Roam] admin: cruises:", error.message); missing.push("which trips are cruises"); }
    for (const c of data ?? []) out.add(c.trip_id as string);
    if (error || (data ?? []).length < 1000) return out;
  }
}

/** What happened after each message, and where people came from. Null when it can't be read: the rest is as it was. */
async function tracking(db: Admin, missing: string[]): Promise<Tracking | null> {
  const { data, error } = await db.rpc("admin_tracking");
  if (error) { console.error("[Roam] admin: tracking:", error.message); missing.push("what happened after each message, and where people came from"); }
  return error ? null : (data as Tracking | null);
}

/** When each message went, an email's subject and what the mail service said of it: the Messages page. */
async function sentFacts(db: Admin, missing: string[]): Promise<Map<string, { subject: string | null; at: string | null; mail: string | null }>> {
  const out = new Map<string, { subject: string | null; at: string | null; mail: string | null }>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from("admin_messages").select("id, subject, sent_at, mail_status").order("id").range(from, from + 999);
    if (error) { console.error("[Roam] admin: message times:", error.message); missing.push("when each message went"); }
    for (const x of data ?? []) out.set(x.id, { subject: x.subject ?? null, at: x.sent_at ?? null, mail: x.mail_status ?? null });
    if (error || (data ?? []).length < 1000) return out;
  }
}

/** Who is ignored and why, and why anyone was blocked. A page at a time. */
async function ignoredPeople(db: Admin, missing: string[]): Promise<Map<string, { at: string | null; reason: string | null; block: string | null }>> {
  const out = new Map<string, { at: string | null; reason: string | null; block: string | null }>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from("admin_people").select("user_id, ignored_at, ignore_reason, block_reason").or("ignored_at.not.is.null,block_reason.not.is.null").order("user_id").range(from, from + 999);
    if (error) { console.error("[Roam] admin: ignored people:", error.message); missing.push("who is ignored"); }
    for (const x of data ?? []) if (x.ignored_at || x.block_reason) out.set(x.user_id, { at: x.ignored_at ?? null, reason: x.ignored_at ? x.ignore_reason ?? null : null, block: x.block_reason ?? null });
    if (error || (data ?? []).length < 1000) return out;
  }
}

/** Null when the snapshot itself couldn't be read. */
export async function loadAdmin(db: Admin): Promise<AdminData | null> {
  const missing: string[] = [];
  const [{ data, error }, help, where, ships, after, alerts, stops, facts, asked, mail, quiet] = await Promise.all([
    db.rpc("admin_snapshot"),
    db.from("help_messages").select("id, user_id, trip_id, from_admin, body, created_at, read_at").order("created_at", { ascending: false }).limit(1000),
    lives(db, missing),
    cruises(db, missing),
    tracking(db, missing),
    openAlerts(db),
    stoppedEmails(db),
    sentFacts(db, missing),
    db.from("trip_invites").select("id, trip_id, email, invited_by, created_at, accepted_at").order("created_at", { ascending: false }).limit(1000),
    readMailbox(),
    ignoredPeople(db, missing),
  ]);
  if (error || !data) return null;
  if (help.error) missing.push("who is waiting for an answer");
  // His day, not the server's: a payment at 9 pm in Toronto is today's.
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Toronto" });
  if (asked.error) missing.push("trip invites");
  if (!mail) missing.push(MAILBOX_MISSING);
  const snapshot: Snapshot = { ...addTracking(data as Snapshot, after), alerts, mail: mail ?? [],
    help: (help.data ?? []).map((h) => ({ id: h.id, user: h.user_id, trip: h.trip_id, admin: h.from_admin, body: h.body, at: h.created_at, read: !!h.read_at })),
    invites: (asked.data ?? []).map((v) => ({ id: v.id, trip: v.trip_id, email: v.email, by: v.invited_by, at: v.created_at, joined: v.accepted_at })) };
  for (const x of snapshot.messages) { const f = facts.get(x.id); if (f) { x.subject = f.subject; x.at = f.at; x.mail = f.mail; } }
  if (!stops) missing.push("who asked for no emails");
  // Unsure counts as asked: the Email choice goes until it can be read again.
  for (const p of snapshot.people) { p.lives = where.get(p.id); const stop = stops?.get(p.id); p.noEmail = !stops || !!stop; p.stoppedOn = stop?.at ?? null; p.bouncedOn = stop?.bounced ?? null; const ig = quiet.get(p.id); p.ignored = ig?.at ?? null; p.ignoreReason = ig?.reason ?? null; p.blockReason = ig?.block ?? null; }
  for (const t of snapshot.trips) t.ship = ships.has(t.id);
  return { snapshot, today, waiting: conversations((help.data ?? []) as HelpRow[]).filter((c) => c.waiting), missing };
}
