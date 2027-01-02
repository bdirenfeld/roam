// POST /api/places/photo/warm  { place_id }
//
// The first time a card's gallery opens, have all of the place's photos (at
// most MAX_PHOTOS) stored and hand the gallery their URLs, so every swipe is a
// plain image from our own storage (5 Oct 2026, speed). Since 1 Dec 2026 each
// photo is fetched from Google once, ever (lib/places/photoStore): a place
// whose photos are already stored costs nothing here.

import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/api/guard";
import { MAX_PHOTOS } from "@/lib/places/photoStore";
import { galleryUrls } from "@/lib/places/photoWarm";
import { keptPhotos } from "../store";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: NextRequest) {
  const gate = await requireUser();
  if ("response" in gate) return gate.response;
  const { supabase } = gate;

  const body = (await req.json().catch(() => null)) as { place_id?: unknown } | null;
  const placeId = typeof body?.place_id === "string" ? body.place_id : "";
  if (!UUID_RE.test(placeId)) return NextResponse.json({ error: "Bad place" }, { status: 400 });

  // RLS: only a place this user can see.
  const { data: place } = await supabase
    .from("places")
    .select("id, google_place_id, details, photo_cache")
    .eq("id", placeId)
    .maybeSingle();
  if (!place) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const list = (place.details as { photos?: { photo_reference?: string }[] } | null)?.photos;
  const count = Array.isArray(list) ? Math.min(list.length, MAX_PHOTOS) : 0;
  if (!place.google_place_id || count === 0) return NextResponse.json({ urls: galleryUrls(place.photo_cache, count) });

  // 1 Jan 2027 (the Google bill): this no longer buys the second and third photos when a gallery
  // opens. It answers with the copies we hold; a slide is bought when it is swiped to (/api/places/photo).
  try {
    const slots = (await keptPhotos(place.google_place_id))?.slots ?? [];
    return NextResponse.json({ urls: Array.from({ length: count }, (_, i) => slots[i]?.url ?? null) });
  } catch (e) {
    console.error("[Roam] photo warm failed:", (e as Error).message);
    return NextResponse.json({ urls: galleryUrls(place.photo_cache, count) });
  }
}
