import { NextRequest, NextResponse } from "next/server";
import { getAuthUser } from "@/lib/supabase/authUser";
import { createClient } from "@/lib/supabase/server";
import { cachedPhotoUrl, type PhotoSize } from "@/lib/places/photoCache";
import { MAX_PHOTOS } from "@/lib/places/photoStore";
import { underQuota, QUOTA } from "@/lib/api/guard";
import { rememberOnPlaces, storedPhotos } from "./store";

// GET /api/places/photo?place_id=<places.id>&index=0..2&size=thumb|full
//
// One of a place's photos (1 Dec 2026: fetched from Google once, ever — see
// lib/places/photoStore). Our stored copy when there is one; otherwise it is
// fetched now, kept, and every later request is served from the copy.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// A copy in our own bucket never changes.
const CACHED_HEADER = "public, max-age=31536000, s-maxage=31536000, immutable";
const COVER_HEADER = "public, max-age=86400, s-maxage=86400";

/** A link straight to Google's paid photo endpoint (old imports stored these, key and all). */
const isGooglePhotoEndpoint = (u: string) => /maps\.googleapis\.com\/maps\/api\/place\/photo/.test(u);

function redirectTo(location: string, header: string) {
  return new NextResponse(null, { status: 302, headers: { Location: location, "Cache-Control": header } });
}

export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const user = await getAuthUser(supabase);
  if (!user) return new NextResponse(null, { status: 401 });

  const placeId = req.nextUrl.searchParams.get("place_id");
  if (!placeId || !UUID_RE.test(placeId)) return new NextResponse(null, { status: 404 });
  const size: PhotoSize = req.nextUrl.searchParams.get("size") === "thumb" ? "thumb" : "full";
  const indexParam = req.nextUrl.searchParams.get("index");
  const index = indexParam === null ? 0 : Number.parseInt(indexParam, 10);
  if (!Number.isInteger(index) || index < 0) return new NextResponse(null, { status: 404 });

  // RLS: only a place this user can see.
  const { data: place } = await supabase
    .from("places")
    .select("id, google_place_id, cover_image_url, details, photo_cache")
    .eq("id", placeId)
    .maybeSingle();
  if (!place) return new NextResponse(null, { status: 404 });

  const cached = cachedPhotoUrl(place.photo_cache, index, size);
  if (cached) return redirectTo(cached, CACHED_HEADER);

  if (place.google_place_id && index < MAX_PHOTOS) {
    const list = (place.details as { photos?: { photo_reference?: string }[] } | null)?.photos;
    const slots = await storedPhotos(
      place.google_place_id,
      { want: index + 1, refs: Array.isArray(list) ? list.map((p) => p.photo_reference) : [], refsComplete: Array.isArray(list) },
      () => underQuota(supabase, "placePhoto", QUOTA.placePhoto),
    );
    const slot = slots[index];
    if (slot) {
      // This row hadn't heard about the copies (a place added after they were made).
      void rememberOnPlaces(place.google_place_id, { slots, total: null }).catch(() => {});
      return redirectTo(size === "thumb" ? slot.thumb : slot.url, CACHED_HEADER);
    }
  }

  // No Google photo: a cover the place came with, never Google's paid endpoint.
  if (place.cover_image_url && !isGooglePhotoEndpoint(place.cover_image_url)) return redirectTo(place.cover_image_url, COVER_HEADER);
  return new NextResponse(null, { status: 404 });
}
