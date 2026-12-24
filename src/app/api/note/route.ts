import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/api/guard";
import { createAdminClient } from "@/lib/supabase/admin";
import { isUuid } from "@/lib/help/message";
import { phaseOf } from "@/lib/admin/model";
import { OWN_WORDS, noteToShow, type NoteRow, type NoteTrip } from "@/lib/admin/note";
import { SAMPLE_TITLE } from "@/lib/sampleTrip/itinerary";

export const dynamic = "force-dynamic";
const none = () => NextResponse.json({ note: null });

/** The newest message for the signed-in person, if its moment hasn't passed. Every query is pinned to their own id. */
export async function GET() {
  const gate = await requireUser();
  if ("response" in gate) return gate.response;
  const db = createAdminClient(), me = gate.user.id;
  const { data } = await db.from("admin_messages").select("id, trip_id, step, body, button, link, created_at")
    .eq("user_id", me).eq("channel", "app").is("read_at", null).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (!data) return none();
  const row = data as NoteRow;
  const [trips, since, guest] = await Promise.all([
    db.from("trips").select("id, title, start_date, end_date, created_at").eq("user_id", me).limit(500),
    row.trip_id ? db.from("cards").select("id").eq("trip_id", row.trip_id).gt("created_at", row.created_at).limit(1) : Promise.resolve({ data: [], error: null }),
    db.from("trip_members").select("trips(start_date, end_date)").eq("user_id", me).limit(500),
  ]);
  // Unsure is not a reason to say something wrong: it waits for the next open.
  if (trips.error || since.error || guest.error) return none();
  const real = ((trips.data ?? []) as (NoteTrip & { title: string | null })[]).filter((t) => t.title !== SAMPLE_TITLE);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Toronto" });
  // Away on someone else's trip is away too.
  const away = ((guest.data ?? []) as unknown as { trips: { start_date: string | null; end_date: string | null } | null }[]).some((g) => g.trips && phaseOf({ start: g.trips.start_date, end: g.trips.end_date }, today) === "Away now");
  if (away && row.step !== OWN_WORDS) return none();
  return NextResponse.json({ note: noteToShow(row, real, (since.data ?? []).length > 0, today) });
}

/** They closed it, answered it or used its button: it and anything older is done. */
export async function POST(req: NextRequest) {
  const gate = await requireUser();
  if ("response" in gate) return gate.response;
  const j = (await req.json().catch(() => null)) as { id?: unknown } | null;
  if (!isUuid(j?.id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { error } = await createAdminClient().from("admin_messages").update({ read_at: new Date().toISOString() }).eq("user_id", gate.user.id).is("read_at", null);
  if (error) return NextResponse.json({ error: "Couldn't save that." }, { status: 503 });
  return NextResponse.json({ read: true });
}
