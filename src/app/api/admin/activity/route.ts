import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin/guard";
import { createAdminClient } from "@/lib/supabase/admin";
import { isUuid } from "@/lib/help/message";
import { sourceName } from "@/lib/signin/source";
import type { RawActivity } from "@/lib/admin/activity";

// A GET-only route keeps every answer for good unless told not to (28 Dec 2026).
export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

const DAYS = 60, MOST = 2000;

/**
 * What one person did in the last sixty days, for their window in the admin (lib/admin/activity shapes it).
 * Read only, admin only, and read when the window opens, never with the whole admin. A part that can't be
 * read is left empty: the rest still shows.
 */
export async function GET(req: NextRequest) {
  const gate = await requireAdmin();
  if ("response" in gate) return gate.response;
  const id = req.nextUrl.searchParams.get("user");
  if (!isUuid(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const db = createAdminClient(), since = new Date(Date.now() - DAYS * 86400000).toISOString();
  const [changes, mine, docs, invites, buys, opens, user, source] = await Promise.all([
    db.from("trip_activity").select("trip_id,action,source,created_at,status:after->>status,d0:before->>day_id,d1:after->>day_id,t0:before->>start_time,t1:after->>start_time").eq("actor_id", id).eq("entity", "card").gte("created_at", since).order("created_at", { ascending: false }).limit(MOST),
    db.from("trips").select("id,title,created_at").eq("user_id", id),
    db.from("documents").select("trip_id,document_type,created_at").eq("user_id", id).gte("created_at", since),
    db.from("trip_invites").select("trip_id,created_at").eq("invited_by", id).gte("created_at", since),
    db.from("purchases").select("plan,created_at").eq("user_id", id).gte("created_at", since),
    db.from("app_opens").select("last_at").eq("user_id", id).gte("last_at", since),
    db.from("users").select("created_at").eq("id", id).maybeSingle(),
    db.from("signup_sources").select("source").eq("user_id", id).maybeSingle(),
  ]);
  type Change = { trip_id: string; action: string; source: string; created_at: string; status: string | null; d0: string | null; d1: string | null; t0: string | null; t1: string | null };
  const rows = (changes.data ?? []) as unknown as Change[], own = mine.data ?? [];
  const trips: RawActivity["trips"] = {};
  for (const t of own) trips[t.id] = { title: t.title ?? "", owner: null };
  // Trips of other people's that they changed, or shared, or uploaded to: named, with whose they are.
  const others = Array.from(new Set([...rows.map((r) => r.trip_id), ...(docs.data ?? []).map((d) => d.trip_id), ...(invites.data ?? []).map((i) => i.trip_id)].filter((t): t is string => !!t && !trips[t])));
  if (others.length) {
    const { data: theirs } = await db.from("trips").select("id,title,user_id").in("id", others);
    const { data: owners } = theirs?.length ? await db.from("users").select("id,name").in("id", Array.from(new Set(theirs.map((t) => t.user_id)))) : { data: [] };
    for (const t of theirs ?? []) trips[t.id] = { title: t.title ?? "", owner: owners?.find((o) => o.id === t.user_id)?.name?.trim() || "someone else" };
  }
  const joined = user.data?.created_at ?? null;
  const out: RawActivity = {
    changes: rows.map((r) => ({ trip: r.trip_id, action: r.action, source: r.source, at: r.created_at, status: r.status, d0: r.d0, d1: r.d1, t0: r.t0, t1: r.t1 })),
    trips,
    made: own.filter((t) => t.created_at >= since).map((t) => ({ trip: t.id, at: t.created_at })),
    uploads: (docs.data ?? []).map((d) => ({ trip: d.trip_id, kind: d.document_type, at: d.created_at })),
    shares: (invites.data ?? []).map((i) => ({ trip: i.trip_id, at: i.created_at })),
    buys: (buys.data ?? []).map((b) => ({ plan: b.plan, at: b.created_at })),
    opens: (opens.data ?? []).filter((o) => !!o.last_at).map((o) => ({ at: o.last_at as string })),
    joined: joined && joined >= since ? { at: joined, source: source.data?.source ? sourceName(source.data.source) : null } : null,
  };
  return NextResponse.json(out);
}
