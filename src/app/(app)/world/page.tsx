import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { getAuthUser } from "@/lib/supabase/authUser";
import { isPhone } from "@/lib/device";
import { tripHref } from "@/lib/tripHref";
import WorldMap, { type BeenWithPlace, type WishWithPlace } from "@/components/world/WorldMap";
import type { Trip } from "@/types/database";

/**
 * /world — where you've been, where you're booked, and where you'd like to go (9 Dec 2026).
 * Opened from the globe beside Plan a journey (phone Journeys header, computer top bar).
 * Journeys are the ones you can open; the wishlist is your own (wishlist_destinations).
 */
export default async function WorldPage() {
  const supabase = await createClient();
  const user = await getAuthUser(supabase);
  const servedAt = Date.now();

  const [{ data: trips }, { data: me }, { data: wish }, { data: been }] = await Promise.all([
    supabase.from("trips").select("*").order("start_date", { ascending: true }),
    supabase.from("users").select("home_lat, home_lng").eq("id", user?.id ?? "").maybeSingle(),
    supabase
      .from("wishlist_destinations")
      .select("id, name, location, lat, lng, why, place_id, about, place:places(*, photo_t0:photo_cache->t0)")
      .eq("user_id", user?.id ?? "")
      .order("name"),
    // photo_t0: the stored thumbnail, so the card's photo shows at once (the trip map's pages do the same).
    supabase.from("been_places").select("id, name, lat, lng, year, about, place_id, place:places(*, photo_t0:photo_cache->t0)").eq("user_id", user?.id ?? ""),
  ]);

  const h = await headers();
  const phone = isPhone(h.get("user-agent"), h.get("sec-ch-ua-mobile"));
  const hrefByTrip: Record<string, string> = {};
  for (const t of (trips ?? []) as Trip[]) hrefByTrip[t.id] = tripHref(t.id, { phone, owner: t.user_id === user?.id });

  return (
    <WorldMap
      trips={(trips ?? []) as Trip[]}
      wishlist={(wish ?? []) as unknown as WishWithPlace[]}
      home={me ? { lat: me.home_lat ?? null, lng: me.home_lng ?? null } : null}
      been={(been ?? []) as unknown as BeenWithPlace[]}
      hrefByTrip={hrefByTrip}
      userId={user?.id ?? null}
      phone={phone}
      servedAt={servedAt}
    />
  );
}
