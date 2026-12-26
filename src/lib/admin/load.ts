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

type Admin = ReturnType<typeof createAdminClient>;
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

/** Null when the snapshot itself couldn't be read. */
export async function loadAdmin(db: Admin): Promise<AdminData | null> {
  const missing: string[] = [];
  const [{ data, error }, help, where, ships, after, alerts, stops] = await Promise.all([
    db.rpc("admin_snapshot"),
    db.from("help_messages").select("id, user_id, trip_id, from_admin, body, created_at").order("created_at", { ascending: false }).limit(1000),
    lives(db, missing),
    cruises(db, missing),
    tracking(db, missing),
    openAlerts(db),
    stoppedEmails(db),
  ]);
  if (error || !data) return null;
  if (help.error) missing.push("who is waiting for an answer");
  // His day, not the server's: a payment at 9 pm in Toronto is today's.
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Toronto" });
  const snapshot = { ...addTracking(data as Snapshot, after), alerts };
  if (!stops) missing.push("who asked for no emails");
  // Unsure counts as asked: the Email choice goes until it can be read again.
  for (const p of snapshot.people) { p.lives = where.get(p.id); const stop = stops?.get(p.id); p.noEmail = !stops || !!stop; p.stoppedOn = stop?.at ?? null; p.bouncedOn = stop?.bounced ?? null; }
  for (const t of snapshot.trips) t.ship = ships.has(t.id);
  return { snapshot, today, waiting: conversations((help.data ?? []) as HelpRow[]).filter((c) => c.waiting), missing };
}
