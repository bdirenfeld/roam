import type { SupabaseClient } from "@supabase/supabase-js";
import { sourceName } from "@/lib/signin/source";
import type { RawActivity, RawChange, RawDetail } from "./activity";

/**
 * Reads what people did lately, for the admin's window and the admin connector alike (29 Dec 2026), so the two
 * can never tell different stories. Read only. A part that can't be read is left empty: the rest still shows.
 */
export const ACTIVITY_DAYS = 60;
const MOST = 2000, CHANGE = "actor_id,trip_id,action,source,created_at,status:after->>status,d0:before->>day_id,d1:after->>day_id,t0:before->>start_time,t1:after->>start_time";
type Row = { actor_id: string; trip_id: string; action: string; source: string; created_at: string; status: string | null; d0: string | null; d1: string | null; t0: string | null; t1: string | null };
const change = (r: Row): RawChange => ({ trip: r.trip_id, action: r.action, source: r.source, at: r.created_at, status: r.status, d0: r.d0, d1: r.d1, t0: r.t0, t1: r.t1 });
type Visit = { user_id?: string; started_at: string; last_at: string; screens: Record<string, number> | null };
const visit = (v: Visit) => ({ from: v.started_at, to: v.last_at, screens: v.screens ?? {} });
export const sinceDays = (days: number, now = Date.now()) => new Date(now - days * 86400000).toISOString();

/** Everything one person did in the last sixty days. */
export async function loadActivity(db: SupabaseClient, id: string, now = Date.now()): Promise<RawActivity> {
  const since = sinceDays(ACTIVITY_DAYS, now);
  const [changes, mine, docs, invites, buys, opens, user, source, seen] = await Promise.all([
    db.from("trip_activity").select(CHANGE).eq("actor_id", id).eq("entity", "card").gte("created_at", since).order("created_at", { ascending: false }).limit(MOST),
    db.from("trips").select("id,title,created_at").eq("user_id", id),
    db.from("documents").select("trip_id,document_type,created_at").eq("user_id", id).gte("created_at", since),
    db.from("trip_invites").select("trip_id,created_at").eq("invited_by", id).gte("created_at", since),
    db.from("purchases").select("plan,created_at").eq("user_id", id).gte("created_at", since),
    db.from("app_opens").select("last_at").eq("user_id", id).gte("last_at", since),
    db.from("users").select("created_at").eq("id", id).maybeSingle(),
    db.from("signup_sources").select("source").eq("user_id", id).maybeSingle(),
    db.from("app_visits").select("started_at,last_at,screens").eq("user_id", id).gte("started_at", since).order("started_at", { ascending: false }).limit(1000),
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
    visits: ((seen.data ?? []) as Visit[]).map(visit),
  };
}

/** Everything done on ONE trip in the last sixty days, by anyone (1 Jan 2027): the same lines as a person's window, each saying who. */
export async function loadTripActivity(db: SupabaseClient, tripId: string, now = Date.now()): Promise<RawActivity> {
  const since = sinceDays(ACTIVITY_DAYS, now);
  const [changes, trip, docs, invites] = await Promise.all([
    db.from("trip_activity").select(CHANGE).eq("trip_id", tripId).eq("entity", "card").gte("created_at", since).order("created_at", { ascending: false }).limit(MOST),
    db.from("trips").select("id,title,created_at").eq("id", tripId).maybeSingle(),
    db.from("documents").select("trip_id,document_type,created_at").eq("trip_id", tripId).gte("created_at", since),
    db.from("trip_invites").select("trip_id,created_at").eq("trip_id", tripId).gte("created_at", since),
  ]);
  const rows = (changes.data ?? []) as unknown as Row[], t = trip.data as { id: string; title: string | null; created_at: string } | null;
  const ids = Array.from(new Set(rows.map((r) => r.actor_id).filter(Boolean)));
  const named = ids.length ? (((await db.from("users").select("id,name,email").in("id", ids)).data ?? []) as { id: string; name: string | null; email: string | null }[]) : [];
  const people: Record<string, string> = {};
  for (const u of named) people[u.id] = u.name?.trim().split(/\s+/)[0] || u.email?.split("@")[0] || "Someone";
  return {
    changes: rows.map((r) => ({ ...change(r), who: r.actor_id })), trips: t ? { [t.id]: { title: t.title ?? "", owner: null } } : {}, people,
    made: t && t.created_at >= since ? [{ trip: t.id, at: t.created_at }] : [],
    uploads: ((docs.data ?? []) as { trip_id: string | null; document_type: string | null; created_at: string }[]).map((d) => ({ trip: d.trip_id, kind: d.document_type, at: d.created_at })),
    shares: ((invites.data ?? []) as { trip_id: string; created_at: string }[]).map((i) => ({ trip: i.trip_id, at: i.created_at })),
    buys: [], opens: [], joined: null,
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

/** The changes behind one line of someone's activity: one sitting on one trip, each stop named. Null when it can't be read. */
export async function loadDetail(db: SupabaseClient, id: string, trip: string, from: string, to: string, ai: boolean): Promise<RawDetail[] | null> {
  const { data, error } = await db.from("trip_activity")
    .select("action,source,created_at,status:after->>status,d0:before->>day_id,d1:after->>day_id,t0:before->>start_time,t1:after->>start_time,title:after->details->>title,title0:before->details->>title,place:after->>place_id,place0:before->>place_id")
    .eq("actor_id", id).eq("trip_id", trip).eq("entity", "card").gte("created_at", from).lte("created_at", to).order("created_at", { ascending: true }).limit(300);
  if (error) return null;
  type D = { action: string; source: string; status: string | null; d0: string | null; d1: string | null; t0: string | null; t1: string | null; title: string | null; title0: string | null; place: string | null; place0: string | null };
  const rows = ((data ?? []) as unknown as D[]).filter((r) => (r.source === "mcp") === ai), ids = Array.from(new Set(rows.map((r) => r.place ?? r.place0).filter((x): x is string => !!x)));
  const places = ids.length ? (((await db.from("places").select("id,title").in("id", ids)).data ?? []) as { id: string; title: string | null }[]) : [];
  const named = new Map(places.map((p) => [p.id, p.title]));
  // A name typed on the card wins over its place's, as on the card itself.
  return rows.map((r) => ({ action: r.action, status: r.status, d0: r.d0, d1: r.d1, t0: r.t0, t1: r.t1, name: r.title ?? r.title0 ?? named.get(r.place ?? r.place0 ?? "") ?? null }));
}

export interface ErrorRow { user: string; at: string; kind: string | null; message: string; screen: string }
/** An address without what is private or particular in it: ids and share links become a mark. */
export const screenPath = (path: string | null): string => (path ?? "").split(/[?#]/)[0].replace(/\/journey\/[^/]+/g, "/journey/…").replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "…") || "not recorded";
export const ERROR_DAYS = 30;
/** Errors the app couldn't handle, newest first: one person's (50 at most), or everyone's (2,000 at most). Null when it can't be read. */
export async function loadErrors(db: SupabaseClient, id: string | null, days = ERROR_DAYS, now = Date.now()): Promise<ErrorRow[] | null> {
  const q = db.from("client_errors").select("user_id,at,kind,message,path").gte("at", sinceDays(days, now)).order("at", { ascending: false }).limit(id ? 50 : 2000);
  const { data, error } = await (id ? q.eq("user_id", id) : q);
  if (error) return null;
  return ((data ?? []) as { user_id: string; at: string; kind: string | null; message: string | null; path: string | null }[]).map((e) => ({ user: e.user_id, at: e.at, kind: e.kind, message: (e.message ?? "").slice(0, 300), screen: screenPath(e.path) }));
}

export interface VisitRow { user: string; from: string; to: string; screens: Record<string, number> }
/** Visits to Roam in the last so many days: some people's, or everyone's. Null when it can't be read. */
export async function loadVisits(db: SupabaseClient, ids: string[] | null, days = ACTIVITY_DAYS, now = Date.now()): Promise<VisitRow[] | null> {
  if (ids && !ids.length) return [];
  const q = db.from("app_visits").select("user_id,started_at,last_at,screens").gte("started_at", sinceDays(days, now)).order("started_at", { ascending: false }).limit(10000);
  const { data, error } = await (ids ? q.in("user_id", ids) : q);
  if (error) return null;
  return ((data ?? []) as Visit[]).map((v) => ({ user: v.user_id as string, ...visit(v) }));
}
