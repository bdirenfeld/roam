import type { SupabaseClient } from "@supabase/supabase-js";
import { sourceName } from "@/lib/signin/source";
import type { RawActivity, RawChange } from "./activity";

/**
 * Reads what people did lately, for the admin's window and the admin connector alike (29 Dec 2026), so the two
 * can never tell different stories. Read only. A part that can't be read is left empty: the rest still shows.
 */
export const ACTIVITY_DAYS = 60;
const MOST = 2000, CHANGE = "actor_id,trip_id,action,source,created_at,status:after->>status,d0:before->>day_id,d1:after->>day_id,t0:before->>start_time,t1:after->>start_time";
type Row = { actor_id: string; trip_id: string; action: string; source: string; created_at: string; status: string | null; d0: string | null; d1: string | null; t0: string | null; t1: string | null };
const change = (r: Row): RawChange => ({ trip: r.trip_id, action: r.action, source: r.source, at: r.created_at, status: r.status, d0: r.d0, d1: r.d1, t0: r.t0, t1: r.t1 });
export const sinceDays = (days: number, now = Date.now()) => new Date(now - days * 86400000).toISOString();

/** Everything one person did in the last sixty days. */
export async function loadActivity(db: SupabaseClient, id: string, now = Date.now()): Promise<RawActivity> {
  const since = sinceDays(ACTIVITY_DAYS, now);
  const [changes, mine, docs, invites, buys, opens, user, source] = await Promise.all([
    db.from("trip_activity").select(CHANGE).eq("actor_id", id).eq("entity", "card").gte("created_at", since).order("created_at", { ascending: false }).limit(MOST),
    db.from("trips").select("id,title,created_at").eq("user_id", id),
    db.from("documents").select("trip_id,document_type,created_at").eq("user_id", id).gte("created_at", since),
    db.from("trip_invites").select("trip_id,created_at").eq("invited_by", id).gte("created_at", since),
    db.from("purchases").select("plan,created_at").eq("user_id", id).gte("created_at", since),
    db.from("app_opens").select("last_at").eq("user_id", id).gte("last_at", since),
    db.from("users").select("created_at").eq("id", id).maybeSingle(),
    db.from("signup_sources").select("source").eq("user_id", id).maybeSingle(),
  ]);
  const rows = (changes.data ?? []) as unknown as Row[], own = (mine.data ?? []) as { id: string; title: string | null; created_at: string }[];
  const files = (docs.data ?? []) as { trip_id: string | null; document_type: string | null; created_at: string }[], sent = (invites.data ?? []) as { trip_id: string; created_at: string }[];
  const trips: RawActivity["trips"] = {};
  for (const t of own) trips[t.id] = { title: t.title ?? "", owner: null };
  // Trips of other people's that they changed, shared or uploaded to: named, with whose they are.
  const others = Array.from(new Set([...rows.map((r) => r.trip_id), ...files.map((d) => d.trip_id), ...sent.map((i) => i.trip_id)].filter((t): t is string => !!t && !trips[t])));
  if (others.length) {
    const theirs = ((await db.from("trips").select("id,title,user_id").in("id", others)).data ?? []) as { id: string; title: string | null; user_id: string }[];
    const owners = theirs.length ? (((await db.from("users").select("id,name").in("id", Array.from(new Set(theirs.map((t) => t.user_id))))).data ?? []) as { id: string; name: string | null }[]) : [];
    for (const t of theirs) trips[t.id] = { title: t.title ?? "", owner: owners.find((o) => o.id === t.user_id)?.name?.trim() || "someone else" };
  }
  const joined = (user.data as { created_at?: string } | null)?.created_at ?? null, from = (source.data as { source?: string } | null)?.source;
  return {
    changes: rows.map(change), trips,
    made: own.filter((t) => t.created_at >= since).map((t) => ({ trip: t.id, at: t.created_at })),
    uploads: files.map((d) => ({ trip: d.trip_id, kind: d.document_type, at: d.created_at })),
    shares: sent.map((i) => ({ trip: i.trip_id, at: i.created_at })),
    buys: ((buys.data ?? []) as { plan: string | null; created_at: string }[]).map((b) => ({ plan: b.plan, at: b.created_at })),
    opens: ((opens.data ?? []) as { last_at: string | null }[]).filter((o) => !!o.last_at).map((o) => ({ at: o.last_at as string })),
    joined: joined && joined >= since ? { at: joined, source: from ? sourceName(from) : null } : null,
  };
}

/** The stop changes several people made in the last sixty days, by person, newest 5,000 between them. */
export async function loadChangesFor(db: SupabaseClient, ids: string[], now = Date.now()): Promise<Map<string, RawChange[]> | null> {
  const out = new Map<string, RawChange[]>(ids.map((id) => [id, []]));
  if (!ids.length) return out;
  const { data, error } = await db.from("trip_activity").select(CHANGE).in("actor_id", ids).eq("entity", "card").gte("created_at", sinceDays(ACTIVITY_DAYS, now)).order("created_at", { ascending: false }).limit(5000);
  if (error) return null;
  for (const r of (data ?? []) as unknown as Row[]) out.get(r.actor_id)?.push(change(r));
  return out;
}
