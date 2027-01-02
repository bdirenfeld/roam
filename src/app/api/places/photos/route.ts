import { NextRequest, NextResponse } from "next/server";
import { getAuthUser } from "@/lib/supabase/authUser";
import { createClient } from "@/lib/supabase/server";
import { underQuota, QUOTA } from "@/lib/api/guard";
import { MAX_PHOTOS } from "@/lib/places/photoStore";
import { keptPhotos, storedPhotos } from "../photo/store";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Hit } from "@/lib/search/hits";

/** The photo references a map search already holds for a place (api/search), so a row's photo needs no second lookup.
 *  Read from the shared answer, never from the caller: this store is everyone's. */
async function searchRefs(key: string | null, gid: string | null): Promise<string[] | undefined> {
  if (!key?.startsWith("search|map2|") || !gid) return undefined;
  try {
    const { data } = await createAdminClient().from("find_cache").select("results").eq("key", key).maybeSingle();
    return (data as { results?: { v?: Hit[] } } | null)?.results?.v?.find((h) => h.placeId === gid)?.photoRefs;
  } catch { return undefined; }
}

// GET /api/places/photos?google_place_id=<id>&count=1..3[&search=<key>][&kept=1]  →  { urls, thumbs, tried, total }
//
// kept=1 is for a ROW IN A LIST (1 Jan 2027, the Google bill): only what we already hold, never a
// Google request. In December 73% of photo spend went on places that showed in a list and nobody kept.
// Without it (a place someone opened, or is saving) photos are bought up to `count`: the cover first,
// the second and third when the gallery is swiped to them (hooks/usePlacePhotos).
//
// A Google place's photos for screens that show a place before it is saved
// (add-a-place, Find, a stay's sheet). Replaces /photo/by-reference, which
// asked Google for every photo on every open and kept nothing (1 Dec 2026):
// now each photo is fetched once, ever, and served from our storage.
export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const user = await getAuthUser(supabase);
  if (!user) return new NextResponse(null, { status: 401 });

  const gid = req.nextUrl.searchParams.get("google_place_id");
  const count = Math.min(MAX_PHOTOS, Math.max(1, Number.parseInt(req.nextUrl.searchParams.get("count") ?? "1", 10) || 1));
  const listRow = req.nextUrl.searchParams.get("kept") === "1";
  const refs = listRow ? undefined : await searchRefs(req.nextUrl.searchParams.get("search"), gid);
  const bought = listRow ? null : await storedPhotos(gid, { want: count, refs, refsComplete: !!refs }, () => underQuota(supabase, "placePhoto", QUOTA.placePhoto));
  const held = await keptPhotos(gid).catch(() => null);
  const slots = bought ?? held?.slots ?? [];
  const urls = slots.slice(0, count).map((s) => s?.url).filter((u): u is string => !!u);
  const thumbs = slots.slice(0, count).map((s) => s?.thumb).filter((u): u is string => !!u);
  const tried = Math.max(slots.length, held?.slots.length ?? 0);
  // A row's answer is not kept by the browser: the photo may be bought a moment later, when the place is opened.
  return NextResponse.json({ urls, thumbs, tried, total: held?.total ?? null }, { headers: { "Cache-Control": listRow ? "private, no-store" : "private, max-age=3600" } });
}
