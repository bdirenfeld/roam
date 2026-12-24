import { createClient } from "@/lib/supabase/server";
import { NOT_SHARED } from "@/lib/trips/door";
import { redirect } from "next/navigation";
import MapHost from "@/components/map/MapHost";
import { withAttachmentCount } from "@/lib/attachmentCount";
import { getTripAccess, canEditPlan } from "@/lib/trip-access";
import type { Trip, Day, Card } from "@/types/database";
import { getAuthUser } from "@/lib/supabase/authUser";

interface Props {
  params: Promise<{ tripId: string }>;
}

export default async function TripMapPage({ params }: Props) {
  const { tripId } = await params;
  const supabase = await createClient();
  const user = await getAuthUser(supabase);
  // Guests get a read-only map: no place search/add, no pin editing, no sidebar.
  const readOnly = !canEditPlan(await getTripAccess(supabase, tripId, user?.id));

  const servedAt = Date.now();
  const [
    { data: trip },
    { data: days },
    { data: cards },
    { data: profile },
  ] = await Promise.all([
    supabase.from("trips").select("*").eq("id", tripId).single(),
    supabase.from("days").select("*").eq("trip_id", tripId).order("day_number"),
    supabase
      .from("cards")
      .select(`
        *,
        place:places (
          id, title, type, sub_type, lat, lng, address, google_place_id, cover_image_url, rating, price_level, website, phone, hours, loved, loved_at, photo_count, photo_t0:photo_cache->t0, types:details->types
        ),
        card_attachments ( id )
      `)
      .eq("trip_id", tripId)
      .neq("status", "cut")
      .not("archived", "is", true)
      .order("day_id")
      .order("position"),
    user
      ? supabase.from("users").select("avatar_url").eq("id", user.id).single()
      : Promise.resolve({ data: null, error: null }),
  ]);

  if (!trip) redirect(NOT_SHARED);

  return (
    <MapHost
      servedAt={servedAt}
      trip={trip as Trip}
      days={(days ?? []) as Day[]}
      cards={(cards ?? []).map(withAttachmentCount) as Card[]}
      userAvatarUrl={profile?.avatar_url}
      readOnly={readOnly}
    />
  );
}
