"use client";

// Client-side role check for app chrome (BottomNav, DesktopMasthead, AppMenu,
// the Settings overlay) so owner-only entries are never offered to someone who
// can only view. The route guards in trip-access.ts are the hard guarantee;
// this just keeps the UI honest. Module-level cache keyed by tripId (mirrors the
// weather/trip caches in CLAUDE.md) — survives client navigations.
//
// A co-host (Settings › Share › Can edit, 20 Dec 2026) is not a guest: they get
// Settings, Bookings and the trip strip. Budget stays the owner's — budgets are
// kept per person (trip_budgets), so a co-host's would be a blank one of their own.

import { createClient } from "@/lib/supabase/client";
import { getAuthUser } from "@/lib/supabase/authUser";

export type ClientTripRole = "owner" | "cohost" | "guest" | "none";

const cache = new Map<string, ClientTripRole>();

/** What the signed-in user is on this trip. */
export async function tripRole(tripId: string): Promise<ClientTripRole> {
  const cached = cache.get(tripId);
  if (cached !== undefined) return cached;

  const supabase = createClient();
  const user = await getAuthUser(supabase);
  if (!user) { cache.set(tripId, "none"); return "none"; }

  const { data: trip } = await supabase.from("trips").select("user_id").eq("id", tripId).maybeSingle();
  let role: ClientTripRole;
  if (!trip) role = "none"; // unreadable: the page itself will have redirected
  else if (trip.user_id === user.id) role = "owner";
  else {
    // Your own membership row is readable (policy self_view_memberships). No row
    // (the admin view) reads as a guest, as it always has.
    const { data: me } = await supabase.from("trip_members").select("role").eq("trip_id", tripId).eq("user_id", user.id).maybeSingle();
    role = me?.role === "cohost" ? "cohost" : "guest";
  }
  cache.set(tripId, role);
  return role;
}

/** True when the signed-in user can only view this trip (a guest, not the owner or a co-host). */
export async function isTripGuest(tripId: string): Promise<boolean> {
  return (await tripRole(tripId)) === "guest";
}

/** Forget a trip's role, after it changes (a test, or Can edit flipped). */
export function forgetTripRole(tripId?: string): void {
  if (tripId) cache.delete(tripId); else cache.clear();
}
