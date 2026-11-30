import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import LandingPage from "@/components/landing/ReleasedLandingPage";
import { getAuthUser } from "@/lib/supabase/authUser";

const isSupabaseConfigured =
  !!process.env.NEXT_PUBLIC_SUPABASE_URL &&
  process.env.NEXT_PUBLIC_SUPABASE_URL !== "https://your-project-ref.supabase.co";

export const metadata = {
  title: "Roam — Your AI plans the trip. Roam runs it.",
  description: "Roam is the trip layer for your AI. Connect it once, and your AI builds the plan where your group actually uses it. No booking commissions. Ever.",
};

// `/` is the logged-out connector front door. A signed-in
// visitor never sees it — they're sent to /trips, where the existing has_paid
// gate routes unpaid users on to /checkout. The middleware exempts exactly `/`
// from the auth bounce so logged-out visitors land here.
export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ signin?: string }>;
}) {
  if (isSupabaseConfigured) {
    const supabase = await createClient();
    const user = await getAuthUser(supabase);
    if (user) redirect("/trips");
  }

  const { signin } = await searchParams;
  return <LandingPage signInFailed={signin === "failed"} openSignIn={signin === "1"} />;
}
