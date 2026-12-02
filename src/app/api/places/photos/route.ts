import { NextRequest, NextResponse } from "next/server";
import { getAuthUser } from "@/lib/supabase/authUser";
import { createClient } from "@/lib/supabase/server";
import { underQuota, QUOTA } from "@/lib/api/guard";
import { MAX_PHOTOS } from "@/lib/places/photoStore";
import { storedPhotos } from "../photo/store";

// GET /api/places/photos?google_place_id=<id>&count=1..3  →  { urls: string[] }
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
  const slots = await storedPhotos(gid, { want: count }, () => underQuota(supabase, "placePhoto", QUOTA.placePhoto));
  const urls = slots.slice(0, count).map((s) => s?.url).filter((u): u is string => !!u);
  return NextResponse.json({ urls }, { headers: { "Cache-Control": "private, max-age=3600" } });
}
