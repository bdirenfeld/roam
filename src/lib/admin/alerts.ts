/** A travel warning waiting for Brennan (24 Dec 2026): what the admin shows, the words it starts with, and who gets to send it once. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { countryName } from "@/lib/alerts/countries";

export interface SnapAlert { id: string; user: string; trip: string; kind: "advisory" | "regional"; source: "ca" | "us"; country: string; before: string; after: string; link: string }
/** The list on People and the row on the dashboard. Only there when somebody has one. */
export const WARNING = "Travel warning";

/** Only what the feed says, and the official page. */
export function warningText(a: SnapAlert, first: string): string {
  const place = countryName(a.country, true), us = a.source === "us", who = us ? "the U.S. State Department" : "the Government of Canada";
  const said = a.kind === "advisory" ? `${who} changed its travel ${us ? "advisory" : "advice"} for ${place} from "${a.before}" to "${a.after}".`
    : us ? `${who}'s travel advisory for ${place} now says "${a.after.replace(/ in some areas$/, "")}" for some areas.`
      : `${who} ${/raised$/.test(a.after) ? "raised a regional advisory in" : "added a regional advisory to"} its travel advice for ${place}.`;
  return `Hi ${first}, ${said}\n${a.link}`;
}
export const warningSubject = (a: SnapAlert): string => `Travel advice for ${countryName(a.country, true)}`;

/** Every warning still waiting. None when the table isn't there: the rest of the admin carries on. */
export async function openAlerts(db: SupabaseClient): Promise<SnapAlert[]> {
  const out: SnapAlert[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from("trip_alerts").select("id, user_id, trip_id, kind, source, country, before, after, link").eq("status", "open").in("kind", ["advisory", "regional"]).order("id").range(from, from + 999);
    if (error) { console.error("[Roam] admin: travel warnings:", error.message); return out; }
    for (const a of data ?? []) out.push({ id: a.id, user: a.user_id, trip: a.trip_id, kind: a.kind, source: a.source, country: a.country, before: a.before, after: a.after, link: a.link });
    if ((data ?? []).length < 1000) return out;
  }
}

/** Taken before anything goes out, so two tabs can't send it twice. False: somebody already did, or it isn't theirs. */
export async function takeAlert(db: SupabaseClient, id: string, userId: string): Promise<boolean | "failed"> {
  const { data, error } = await db.from("trip_alerts").update({ status: "sent", decided_at: new Date().toISOString() }).eq("id", id).eq("user_id", userId).eq("status", "open").select("id");
  return error ? "failed" : (data ?? []).length === 1;
}
/** It didn't go: it waits again. */
export async function giveBackAlert(db: SupabaseClient, id: string): Promise<void> {
  const { error } = await db.from("trip_alerts").update({ status: "open", decided_at: null }).eq("id", id).eq("status", "sent");
  if (error) console.error("[Roam] admin: travel warning not put back:", error.message);
}
