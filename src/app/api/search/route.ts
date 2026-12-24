import { NextRequest, NextResponse } from "next/server";
import { requireUser, underQuota, quotaExceeded, QUOTA } from "@/lib/api/guard";
import { cacheKey, cachedLookup } from "@/lib/places/lookupCache";
import { FIELD_MASK, toHit, type GooglePlace, type Hit } from "@/lib/search/hits";
import { googleBody, readBody, searchKeyParts } from "@/lib/search/request";

// POST /api/search  { q, lat, lng, radius?, box? }  →  { key, hits }
//
// The map's one search bar (23 Dec 2026): one Google Text Search, with the
// facts and hours each row's green line is checked against (lib/search/judge,
// on the phone). The answer is shared by everyone for a week. Photos are not
// fetched here: each row asks for its own when it is on screen, by `key`
// (/api/places/photos), so a list nobody scrolls costs no photos.
const DAYS = 7;

export async function POST(req: NextRequest) {
  const gate = await requireUser();
  if ("response" in gate) return gate.response;
  const body = readBody(await req.json().catch(() => null));
  if (!body) return NextResponse.json({ error: "q, lat and lng are required" }, { status: 400 });
  const googleKey = process.env.GOOGLE_PLACES_API_KEY;
  if (!googleKey) return NextResponse.json({ error: "Google isn't configured" }, { status: 500 });

  const key = cacheKey("search", ...searchKeyParts(body));
  let over = false, failed = false;
  const hits = await cachedLookup<Hit[]>("search", key, DAYS, async () => {
    if (!(await underQuota(gate.supabase, "mapSearch", QUOTA.mapSearch))) { over = true; return null; }
    const res = await fetch("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": googleKey, "X-Goog-FieldMask": FIELD_MASK },
      body: JSON.stringify(googleBody(body)),
      cache: "no-store",
    }).catch(() => null);
    const j = res ? await res.json().catch(() => null) as { places?: GooglePlace[]; error?: { message?: string } } | null : null;
    if (!res?.ok || !j) { failed = true; console.error("[search] google:", res?.status ?? "no answer", j?.error?.message ?? ""); return null; }
    const found = (j.places ?? []).map(toHit).filter((h): h is Hit => h !== null);
    return found.length ? found : null; // nothing found is not kept
  });
  if (over) return quotaExceeded("searches");
  if (failed) return NextResponse.json({ error: "Search is unavailable just now" }, { status: 502 });
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  return NextResponse.json({ key, hits: (hits ?? []).map(({ photoRefs, ...h }) => h) });
}
