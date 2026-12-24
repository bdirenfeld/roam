/**
 * The message waiting for one person (24 Dec 2026): inside Roam (api/note) or through the AI they connected (api/mcp).
 * One set of rules for both, so neither says something whose moment has passed.
 */
import type { createAdminClient } from "@/lib/supabase/admin";
import { SAMPLE_TITLE } from "@/lib/sampleTrip/itinerary";
import { phaseOf } from "./model";
import { OWN_WORDS, noteToShow, type Note, type NoteRow, type NoteTrip } from "./note";

type Admin = ReturnType<typeof createAdminClient>;

/** Every query is pinned to their own id. */
export async function pendingNote(db: Admin, me: string, channel: "app" | "ai"): Promise<(Note & { id: string }) | null> {
  const { data } = await db.from("admin_messages").select("id, trip_id, step, body, button, link, created_at")
    .eq("user_id", me).eq("channel", channel).is("read_at", null).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (!data) return null;
  const row = data as NoteRow;
  const [trips, since, guest] = await Promise.all([
    db.from("trips").select("id, title, start_date, end_date, created_at").eq("user_id", me).limit(500),
    row.trip_id ? db.from("cards").select("id").eq("trip_id", row.trip_id).gt("created_at", row.created_at).limit(1) : Promise.resolve({ data: [], error: null }),
    db.from("trip_members").select("trips(start_date, end_date)").eq("user_id", me).limit(500),
  ]);
  // Unsure is not a reason to say something wrong: it waits for the next open.
  if (trips.error || since.error || guest.error) return null;
  const real = ((trips.data ?? []) as (NoteTrip & { title: string | null })[]).filter((t) => t.title !== SAMPLE_TITLE);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Toronto" });
  // Away on someone else's trip is away too.
  const away = ((guest.data ?? []) as unknown as { trips: { start_date: string | null; end_date: string | null } | null }[]).some((g) => g.trips && phaseOf({ start: g.trips.start_date, end: g.trips.end_date }, today) === "Away now");
  if (away && row.step !== OWN_WORDS) return null;
  return noteToShow(row, real, (since.data ?? []).length > 0, today);
}

/** For their AI, handed over once: marked read first, so two calls at the same moment can't both carry it. */
export async function takeAiNote(db: Admin, me: string): Promise<string | null> {
  try {
    const note = await pendingNote(db, me, "ai");
    if (!note) return null;
    const { data } = await db.from("admin_messages").update({ read_at: new Date().toISOString() }).eq("id", note.id).eq("user_id", me).is("read_at", null).select("id");
    return data?.length ? note.body : null;
  } catch (e) {
    // A message is never a reason for their request to fail.
    console.error("[Roam] message for their AI:", e);
    return null;
  }
}
