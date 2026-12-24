import { NextRequest, NextResponse } from "next/server";
import { getAuthUser } from "@/lib/supabase/authUser";
import { createClient } from "@/lib/supabase/server";
import { underQuota, QUOTA } from "@/lib/api/guard";
import { MAX_PHOTOS } from "@/lib/places/photoStore";
import { storedPhotos } from "../photo/store";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Hit } from "@/lib/search/hits";

/** The photo references a map search already holds for a place (api/search), so a row's photo needs no second lookup.
 *  Read from the shared answer, never from the caller: this store is everyone's. */
async function searchRefs(key: string | null, gid: string | null): Promise<string[] | undefined> {
  if (!key?.startsWith("search|map1|") || !gid) return undefined;
  try {
    const { data } = await createAdminClient().from("find_cache").select("results").eq("key", key).maybeSingle();
    return (data as { results?: { v?: Hit[] } } | null)?.results?.v?.find((h) => h.placeId === gid)?.photoRefs;
  } catch { return undefined; }
}

// GET /api/places/photos?google_place_id=<id>&count=1..3[&search=<key>]  →  { urls: string[], thumbs: string[] }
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
  const refs = await searchRefs(req.nextUrl.searchParams.get("search"), gid);
  const slots = await storedPhotos(gid, { want: count, refs, refsComplete: !!refs }, () => underQuota(supabase, "placePhoto", QUOTA.placePhoto));
  const urls = slots.slice(0, count).map((s) => s?.url).filter((u): u is string => !!u);
  const thumbs = slots.slice(0, count).map((s) => s?.thumb).filter((u): u is string => !!u);
  return NextResponse.json({ urls, thumbs }, { headers: { "Cache-Control": "private, max-age=3600" } });
}
