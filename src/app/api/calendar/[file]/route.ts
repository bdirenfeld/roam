import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { toIcs, isDone, type Deadline } from "@/lib/deadlines/deadlines";
import { originOf } from "@/lib/mcp/oauth";

// "Put these in the calendar" (29 Nov 2026): the calendar a phone subscribes to once,
// /api/calendar/<token>.ics. The token is the only key (it is long and random, made by the person
// in the Bookings sheet), so this route reads with the service role and returns ONLY that person's
// open deadlines. Calendars poll it; nothing is ever written here.
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const token = file.replace(/\.ics$/i, "");
  if (!/^[A-Za-z0-9_-]{24,}$/.test(token)) return new NextResponse("Not found", { status: 404 });
  const db = createAdminClient();
  const { data: feed } = await db.from("calendar_feeds").select("user_id").eq("token", token).maybeSingle();
  const userId = (feed as { user_id: string } | null)?.user_id;
  if (!userId) return new NextResponse("Not found", { status: 404 });
  const { data: trips } = await db.from("trips").select("id, title").eq("user_id", userId).is("archived_at", null); // an archived trip's deadlines stay out of the calendar (2 Dec 2026)
  const tripList = (trips ?? []) as { id: string; title: string }[];
  const titleOf = new Map(tripList.map((t) => [t.id, t.title]));
  const { data: rows } = tripList.length
    ? await db.from("trip_deadlines").select("id, trip_id, title, due_at, time_zone, note, card_id, done_at").in("trip_id", tripList.map((t) => t.id)).is("done_at", null)
    : { data: [] };
  const list = (rows ?? []) as Deadline[];
  const cardIds = list.map((d) => d.card_id).filter((x): x is string => !!x);
  const { data: cards } = cardIds.length ? await db.from("cards").select("id, confirmed").in("id", cardIds) : { data: [] };
  const booked = new Set(((cards ?? []) as { id: string; confirmed: boolean | null }[]).filter((c) => c.confirmed).map((c) => c.id));
  const now = new Date();
  const items = list.filter((d) => !isDone(d, booked)).map((d) => ({ d, trip: titleOf.get(d.trip_id) ?? "Roam" }));
  return new NextResponse(toIcs(items, now, originOf(req)), {
    headers: { "content-type": "text/calendar; charset=utf-8", "content-disposition": 'inline; filename="roam.ics"', "cache-control": "no-store" },
  });
}
