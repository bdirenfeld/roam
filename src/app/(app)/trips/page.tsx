import { createClient } from "@/lib/supabase/server";
import JourneysHost from "@/components/trips/JourneysHost";
import NotShared from "@/components/trips/NotShared";
import type { Trip } from "@/types/database";
import { fetchAndStoreCover } from "@/lib/unsplash";
import { headers } from "next/headers";
import { isPhone } from "@/lib/device";
import { arrange } from "@/lib/trips/arrange";
import { loadJourneys } from "@/lib/trips/loadJourneys";
import { FAMILY_DATES } from "@/lib/yearView/familyDates";
import { isHouseholdOwner } from "@/lib/household";
import { getAuthUser } from "@/lib/supabase/authUser";

const COVER_WAIT_MS = 400;

type Server = Awaited<ReturnType<typeof createClient>>;

/** Backfill cover images for trips that have a destination but no cover yet. */
async function withCovers(supabase: Server, trips: Trip[]): Promise<Trip[]> {
  const needing = trips.filter((t) => t.destination && !t.cover_image_url);
  if (needing.length === 0) return trips;
  // Never hold Journeys for a cover (3 Oct 2026, launch speed): a trip whose
  // Unsplash search keeps failing made every open wait on it. Give the
  // fetch 400 ms; if it isn't back, render now and it lands on a later visit.
  await Promise.race([
    Promise.all(needing.map((t) => fetchAndStoreCover(supabase, t.id, t.destination!))),
    new Promise((r) => setTimeout(r, COVER_WAIT_MS)),
  ]);
  // Re-fetch so the newly stored URLs are available for rendering
  const { data } = await supabase.from("trips").select("*").order("start_date", { ascending: true });
  return (data as Trip[] | null) ?? trips;
}

export default async function TripsPage() {
  const supabase = await createClient();
  const user = await getAuthUser(supabase);
  const servedAt = Date.now();
  const got = await loadJourneys(supabase, user?.id ?? "", (trips) => withCovers(supabase, trips));
  const h = await headers();
  const phone = isPhone(h.get("user-agent"), h.get("sec-ch-ua-mobile"));
  const data = {
    ...(got ?? { userId: user?.id ?? "", profile: null, trips: [], days: [], marks: {} }),
    // His family's birthdays: this account only, and never in the app's own code (lib/household).
    familyDates: isHouseholdOwner(user?.id) ? FAMILY_DATES : null,
  };
  return <><NotShared /><JourneysHost data={data} arranged={arrange(data, phone)} phone={phone} servedAt={got ? servedAt : 0} /></>;
}
