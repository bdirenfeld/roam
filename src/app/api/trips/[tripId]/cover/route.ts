import { NextRequest, NextResponse } from "next/server";
import { getAuthUser } from "@/lib/supabase/authUser";
import { createClient } from "@/lib/supabase/server";
import { coverSource } from "@/lib/share/coverSource";

// GET /api/trips/<id>/cover
//
// The journey's cover photo, served from Roam's own address (7 Dec 2026) so
// the trip picture can draw it on a canvas and still leave as a file. Loaded
// straight from Unsplash it failed on an iPhone that had the same photo cached
// from the trips list, and a host like Audley's never allowed it at all.
// Only for someone who can see the journey; only an image; never large.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_BYTES = 12 * 1024 * 1024;

export async function GET(req: NextRequest, { params }: { params: Promise<{ tripId: string }> }) {
  const supabase = await createClient();
  const user = await getAuthUser(supabase);
  if (!user) return new NextResponse(null, { status: 401 });
  const { tripId } = await params;
  if (!UUID_RE.test(tripId)) return new NextResponse(null, { status: 404 });

  // RLS: only a journey this user can see.
  const { data: trip } = await supabase.from("trips").select("cover_image_url").eq("id", tripId).maybeSingle();
  const source = coverSource(trip?.cover_image_url, req.nextUrl.origin);
  if (!source) return new NextResponse(null, { status: 404 });

  try {
    const upstream = await fetch(source.url, {
      // Roam's own photo route needs to know who is asking.
      headers: source.own ? { cookie: req.headers.get("cookie") ?? "" } : {},
      signal: AbortSignal.timeout(10_000),
    });
    const type = upstream.headers.get("content-type") ?? "";
    if (!upstream.ok || !type.startsWith("image/")) return new NextResponse(null, { status: 404 });
    const bytes = await upstream.arrayBuffer();
    if (bytes.byteLength > MAX_BYTES) return new NextResponse(null, { status: 404 });
    return new NextResponse(bytes, { headers: { "Content-Type": type, "Cache-Control": "private, max-age=3600" } });
  } catch {
    return new NextResponse(null, { status: 404 });
  }
}
