import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getAuthUser } from "@/lib/supabase/authUser";
import { unlimited } from "@/lib/paywall/allowance";
import JourneyPaywall from "@/components/trip/JourneyPaywall";

export const dynamic = "force-dynamic";

/**
 * The pass page (30 Nov 2026): what the connector hands the AI when a second trip needs paying for,
 * and the app's own paywall choices on a page of their own. Signed-out visitors sign in first and come
 * back here (middleware). Someone who already has unlimited goes straight to their journeys.
 */
export default async function PassPage() {
  const supabase = await createClient();
  const user = await getAuthUser(supabase);
  if (user) {
    const { data } = await supabase.from("users").select("has_paid, trip_credits, pass_until").eq("id", user.id).maybeSingle();
    if (unlimited(data)) redirect("/trips");
  }
  return (
    <main className="min-h-[70vh] flex items-start justify-center pt-10 md:pt-20 px-4">
      <div className="w-full max-w-[420px] bg-white rounded-3xl shadow-[0_8px_30px_rgba(26,26,46,0.10)]">
        <JourneyPaywall />
      </div>
    </main>
  );
}
