import { createClient } from "@/lib/supabase/server";
import { NOT_SHARED } from "@/lib/trips/door";
import { redirect } from "next/navigation";
import PlanHost from "@/components/plan/PlanHost";
import { getTripAccess, canEditPlan } from "@/lib/trip-access";
import { withAttachmentCount } from "@/lib/attachmentCount";
import type { Trip, Day, Card } from "@/types/database";
import { getAuthUser } from "@/lib/supabase/authUser";

interface Props {
  params: Promise<{ tripId: string }>;
}

export default async function PlanPage({ params }: Props) {
  const { tripId } = await params;
  const supabase = await createClient();

  // A guest gets the week too, read only (17 Nov 2026: the old desktop
  // Agenda / Map pages are gone). RLS already limits a guest to the
  // scheduled cards, so the saved pile below comes back empty for them.
  const user = await getAuthUser(supabase);
  const access = await getTripAccess(supabase, tripId, user?.id);
  const readOnly = !canEditPlan(access);

  // Cards embed shape — identical for the scheduled and the list query, so a
  // card tile renders the same whichever column it lands in (place details for
  // the face, card_attachments for the paperclip badge).
  const CARD_SELECT = `
    *,
    place:places (
      id, title, type, sub_type, lat, lng, address, google_place_id, cover_image_url, rating, price_level, website, phone, hours, loved, loved_at, photo_count, photo_t0:photo_cache->t0, types:details->types
    ),
    card_attachments ( id )
  `;

  const servedAt = Date.now();
  const [{ data: trip }, { data: days }, { data: cards }, { data: savedCards }] =
    await Promise.all([
      supabase.from("trips").select("*").eq("id", tripId).single(),
      supabase
        .from("days")
        .select("*")
        .eq("trip_id", tripId)
        .order("day_number"),
      supabase
        .from("cards")
        .select(CARD_SELECT)
        .eq("trip_id", tripId)
        .eq("status", "in_itinerary")
        .not("archived", "is", true)
        .order("position"),
      // The saved pile, for the map beside the week (24 Sep 2026): every
      // dayless place the traveller has pinned. Hollow pins on the map; a
      // pin's "Put on a day" makes a scheduled card beside it.
      supabase
        .from("cards")
        .select(CARD_SELECT)
        .eq("trip_id", tripId)
        .eq("status", "interested")
        .not("place_id", "is", null)
        .not("archived", "is", true),
    ]);

  if (!trip) redirect(NOT_SHARED);

  // The Plan board is days and weeks. Lists (trip_lists) were a second structure
  // beside the days; their few cards were copied into journey notes on 6 Sep 2026
  // and the rows are still in the database.
  const rows = [...(cards ?? []), ...(savedCards ?? [])].map(withAttachmentCount) as Card[];

  return (
    <PlanHost servedAt={servedAt} trip={trip as Trip} days={(days ?? []) as Day[]} cards={rows} readOnly={readOnly} />
  );
}
