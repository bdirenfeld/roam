import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAuthUser } from "@/lib/supabase/authUser";
import { loadJourneys } from "@/lib/trips/loadJourneys";
import { isHouseholdOwner } from "@/lib/household";
import { FAMILY_DATES } from "@/lib/yearView/familyDates";

export const dynamic = "force-dynamic";

/**
 * The Journeys page's data for a phone that opened on a trip and has never had the
 * list (20 Dec 2026). Asked once; after that the phone refreshes it itself. From the
 * server because the household's birthdays never go into the app's code (lib/household).
 */
export async function GET() {
  const supabase = await createClient();
  const user = await getAuthUser(supabase);
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const got = await loadJourneys(supabase, user.id);
  if (!got) return NextResponse.json({ error: "No answer" }, { status: 503 });
  return NextResponse.json({ ...got, familyDates: isHouseholdOwner(user.id) ? FAMILY_DATES : null }, { headers: { "Cache-Control": "no-store" } });
}
