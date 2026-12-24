import { createClient } from "@/lib/supabase/server";
import { NOT_SHARED } from "@/lib/trips/door";
import { redirect } from "next/navigation";
import DayHost from "@/components/day/DayHost";
import { getTripAccess, canEditPlan } from "@/lib/trip-access";
import { withAttachmentCount } from "@/lib/attachmentCount";
import type { Card, DayWithCards, Trip, Day } from "@/types/database";
import { getAuthUser } from "@/lib/supabase/authUser";
import { headers } from "next/headers";
import { isPhone } from "@/lib/device";

interface Props {
  params: Promise<{ tripId: string; dayId: string }>;
  searchParams?: Promise<{ narrow?: string; card?: string }>;
}

export default async function DayPage({ params, searchParams }: Props) {
  const { tripId, dayId } = await params;
  // A narrow screen sent here from the week (lib/plan/narrowDay) stays: a
  // phone on "Desktop site" looks like a computer, and the week would send
  // it straight back (19 Dec 2026).
  const query = await searchParams;
  const narrow = query?.narrow === "1";
  const supabase = await createClient();
  const user = await getAuthUser(supabase);
  // Guests get a read-only Day view; owners get the full editing surface.
  const access = await getTripAccess(supabase, tripId, user?.id);
  const readOnly = !canEditPlan(access);
  // On a computer the owner's day lives inside the week (27 Sep 2026): Back,
  // search results and a new journey kept landing here, on the old agenda
  // page. The week opens with this day in place. Guests and phones stay.
  const h = await headers();
  const phone = isPhone(h.get("user-agent"), h.get("sec-ch-ua-mobile"));
  if (access !== "none" && !phone && !narrow) redirect(`/trips/${tripId}/plan?day=${dayId}${query?.card ? `&card=${encodeURIComponent(query.card)}` : ""}`);
  const servedAt = Date.now();
  // Parallel fetch — trip, all days, cards for today, hotel cards for all days
  const [
    { data: trip },
    { data: days },
    { data: cards },
    { data: hotelCards },
    { data: flightCards },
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
      .eq("day_id", dayId)
      .eq("status", "in_itinerary")
      // Archiving leaves status at in_itinerary, so a removed card keeps
      // rendering here forever without this. Null on older rows, so test
      // for "not true", not false. (19 Sep 2026 — Carrara, day 2 of Tuscany.)
      .not("archived", "is", true)
      .order("position"),
    // Hotel cards for the accommodation pin. type/sub_type live on the joined
    // places row, NOT on cards — filtering cards.type errored silently and
    // left hotelCards empty forever, so the accommodation pin never rendered.
    // The !inner join makes the place filter apply to the card rows.
    supabase
      .from("cards")
      .select(`
        *,
        place:places!inner (
          id, title, type, sub_type, lat, lng, address, google_place_id, cover_image_url, rating, price_level, website, phone, hours, loved, loved_at, photo_count, photo_t0:photo_cache->t0, types:details->types
        )
      `)
      .eq("trip_id", tripId)
      .neq("status", "cut")
      .not("archived", "is", true)
      // Ports ride along (17 Nov 2026): a night in port ends with all aboard
      // on the NEXT day, which the phone needs to show there.
      .in("place.sub_type", ["hotel", "port"]),
    // The trip's flights (28 Nov 2026): a red-eye kept on yesterday is in the air this morning,
    // and the phone's Day view draws it as the week does (lib/week/flightTime flightBands).
    supabase
      .from("cards")
      .select("id, day_id, status, start_time, end_time, details, place:places!inner (title, sub_type)")
      .eq("trip_id", tripId)
      .neq("status", "cut")
      .not("archived", "is", true)
      .in("place.sub_type", ["flight_arrival", "flight_departure"]),
  ]);

  if (!trip) redirect(NOT_SHARED);

  const currentDay = (days ?? []).find((d: Day) => d.id === dayId);
  if (!currentDay) redirect(`/trips/${tripId}`);

  const dayWithCards: DayWithCards = {
    ...currentDay,
    // Collapse the `card_attachments ( id )` embed into a count so the agenda
    // cards can show Trello's paperclip without a second query.
    cards: (cards ?? []).map(withAttachmentCount),
  };

  return (
    <DayHost
      servedAt={servedAt}
      trip={trip as Trip}
      days={(days ?? []) as Day[]}
      dayWithCards={dayWithCards}
      hotelCards={(hotelCards ?? []) as Card[]}
      flightCards={(flightCards ?? []) as unknown as Card[]}
      // Notes ride the `*` select, so they arrive with the page payload and
      // work offline.
      initialNotes={(trip as Trip).notes ?? null}
      readOnly={readOnly}
      phone={phone}
    />
  );
}
