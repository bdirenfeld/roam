// ── Who may call a route that spends money, and how often ─────────────────
// Every API route that calls Claude, Google or Mapbox goes through these two:
//   const gate = await requireUser();            if ("response" in gate) return gate.response;
//   const ok   = await underQuota(gate.supabase, "find-prices", 20);  if (!ok) return quotaExceeded();
// The count lives in public.api_usage (one row per user, route and UTC day)
// behind a SECURITY DEFINER function, so nothing on the client can reset it.
// Scale audit, Sept 2026: five spending routes answered anyone on the
// internet, and none of the signed-in ones counted calls.

import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AuthUser } from "@/lib/supabase/authUser";
import { getAuthUser } from "@/lib/supabase/authUser";

export type Gate =
  | { supabase: SupabaseClient; user: AuthUser }
  | { response: NextResponse };

/** The signed-in user, or the 401 to return. */
export async function requireUser(): Promise<Gate> {
  const supabase = await createClient();
  const user = await getAuthUser(supabase);
  if (!user) return { response: NextResponse.json({ error: "Not signed in" }, { status: 401 }) };
  return { supabase, user };
}

/**
 * Count this call against today's limit for the route. Returns false once
 * the caller is over. Fails OPEN on a database error — a broken counter
 * should never take the feature down — but logs it.
 */
export async function underQuota(supabase: SupabaseClient, route: string, dailyLimit: number): Promise<boolean> {
  const { data, error } = await supabase.rpc("bump_api_usage", { p_route: route, p_limit: dailyLimit });
  if (error) {
    console.error("[Roam] quota check failed:", route, error.message);
    return true;
  }
  return data !== false;
}

/** The 429 every route returns when a user is over for the day. */
export function quotaExceeded(what = "that"): NextResponse {
  return NextResponse.json(
    { error: `You've used today's allowance for ${what}. It resets at midnight UTC.` },
    { status: 429 },
  );
}

// Daily allowances. Generous for a family planning a trip, tight for a loop.
export const QUOTA = {
  assistant:     150,  // chat turns
  entryCheck:     20,  // web-searching Claude calls
  findPrices:     20,
  parseBooking:   60,  // Claude reading a PDF or image
  uploadAttachment: 120,
  placeSearch:   600,  // Google autocomplete keystroke sessions
  placeDetails:  300,
  placePhoto:   1500,  // only photos NOT already cached in our bucket
  foodEnrich:    300,
  bulkImport:    300,  // Find's Save imports one place per tap: a 9-day family trip is ~50 saves (20 -> 100 -> 300, 29 Sep 2026)
  coverPhoto:     40,  // Unsplash
  embed:         200,  // link previews (follows short links outbound)
  staySearch:    500,  // Where to stay. Lifted from 30 on 10 Sept 2026 at his request so testing
                       // never hits a wall; still a backstop against a runaway loop.
  stayWrite:     100,  // choose / save / not-for-us
  shareSuggest:   60,  // a TikTok shared in: caption → Claude Haiku → Google
  find:          150,  // Find: Claude with web search + Google checks; cache misses only (29 Sep 2026)
  planNotes:     100,  // Card notes: one Claude call per screenful of cards without notes. 30 -> 100 on 30 Sep 2026:
                       // while the Anthropic credit was out every page load asked, failed and still counted (43).
  readGuide:      30,  // Guides (6 Dec 2026): Claude reading a booklet, house guide or host message
  gettingThere:   30,  // Plan my trip travel cards: one call per plan, two Google routes per day trip (cached)
  findGoogle:    200,  // Find: the fast Google half; cache misses only
  mapSearch:    200,  // The map's search bar: one Google Text Search, cache misses only (23 Dec 2026)
  parkNearby:   100,  // Drive, park, walk: car parks near a place + their drive/walk times, cached a month (14 Nov 2026)
  legEstimate:  200,  // A drive card's car and transit times, once per From/To pair (saved on the card, routes cached) (12 Nov 2026)
  bookingAirports: 20, // To book: Claude Haiku names a destination's airports, once per destination ever (cached)
} as const;
