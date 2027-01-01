import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin/guard";
import { createAdminClient } from "@/lib/supabase/admin";
import { isUuid } from "@/lib/help/message";
import { loadActivity, loadDetail, loadErrors, loadTripActivity } from "@/lib/admin/activityLoad";
import { detailItems } from "@/lib/admin/activity";

// A GET-only route keeps every answer for good unless told not to (28 Dec 2026).
export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

const when = (v: string | null) => (v && Number.isFinite(Date.parse(v)) ? new Date(Date.parse(v)).toISOString() : null);

/**
 * What one person did, for their window in the admin. Admin only, read only, read when asked for:
 * ?user= the last sixty days; &trip=&from=&to=&ai= the stops behind one line; &errors=1 what went wrong for them.
 */
export async function GET(req: NextRequest) {
  const gate = await requireAdmin();
  if ("response" in gate) return gate.response;
  const q = req.nextUrl.searchParams, id = q.get("user"), db = createAdminClient();
  // ?about=<trip>: everything done on that one trip, by anyone.
  const about = q.get("about");
  if (about) return isUuid(about) ? NextResponse.json(await loadTripActivity(db, about)) : NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!isUuid(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (q.get("errors")) {
    const rows = await loadErrors(db, id);
    return rows ? NextResponse.json({ errors: rows.map(({ at, message, screen }) => ({ at, message, screen })) }) : NextResponse.json({ error: "Couldn't load that." }, { status: 503 });
  }
  const trip = q.get("trip");
  if (trip) {
    const from = when(q.get("from")), to = when(q.get("to"));
    if (!isUuid(trip) || !from || !to) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const rows = await loadDetail(db, id, trip, from, to, q.get("ai") === "1");
    return rows ? NextResponse.json({ items: detailItems(rows) }) : NextResponse.json({ error: "Couldn't load that." }, { status: 503 });
  }
  return NextResponse.json(await loadActivity(db, id));
}
