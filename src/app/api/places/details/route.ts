import { NextRequest, NextResponse } from "next/server";
import { requireUser, underQuota, quotaExceeded, QUOTA } from "@/lib/api/guard";

export async function GET(request: NextRequest) {
  const gate = await requireUser();
  if ("response" in gate) return gate.response;
  if (!(await underQuota(gate.supabase, "placeDetails", QUOTA.placeDetails))) return quotaExceeded("place lookups");

  const { searchParams } = request.nextUrl;
  const placeId      = searchParams.get("place_id");
  const sessiontoken = searchParams.get("sessiontoken");

  if (!placeId) {
    return NextResponse.json({ error: "place_id is required" }, { status: 400 });
  }

  const key = process.env.GOOGLE_PLACES_API_KEY;
  if (!key) {
    return NextResponse.json(
      { error: "GOOGLE_PLACES_API_KEY is not configured" },
      { status: 500 },
    );
  }

  const url = new URL("https://maps.googleapis.com/maps/api/place/details/json");
  url.searchParams.set("place_id", placeId);
  url.searchParams.set(
    "fields",
    // `types` feeds the save sheet's category pre-pick (inferType). It is a
    // Basic-tier field, so it adds nothing to the bill. `editorial_summary`
    // is Find's one-line description (lib/find/detail placeBlurb); it is an
    // Atmosphere field, a tier rating and opening_hours already bill.
    "name,formatted_address,address_components,geometry,website,formatted_phone_number,url,photos,rating,user_ratings_total,opening_hours,price_level,types,editorial_summary",
  );
  url.searchParams.set("key", key);
  if (sessiontoken) url.searchParams.set("sessiontoken", sessiontoken);

  try {
    const res  = await fetch(url.toString(), { next: { revalidate: 0 } });
    const data = await res.json();
    return NextResponse.json(data);
  } catch {
    return NextResponse.json({ error: "Failed to fetch place details" }, { status: 502 });
  }
}
