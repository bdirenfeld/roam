import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getAuthUser } from "@/lib/supabase/authUser";
import { ADMIN_USER_IDS, isAdmin } from "@/lib/adminView";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadAdmin } from "@/lib/admin/load";
import { autopilotLast, autopilotOn, autopilotStopped, nextRun } from "@/lib/admin/autopilot";
import AdminApp from "@/components/admin/AdminApp";

export const dynamic = "force-dynamic";

/** Dashboard, People, Trips and Money (24 Dec 2026). Admin only: anyone else gets a 404, and the database answers only the server. */
export default async function AdminPage() {
  const supabase = await createClient();
  const user = await getAuthUser(supabase);
  if (!isAdmin(user?.id)) notFound();
  const db = createAdminClient(), [all, auto, stopped, last] = await Promise.all([loadAdmin(db), autopilotOn(db), autopilotStopped(db), autopilotLast(db)]);
  if (!all) return <main className="min-h-screen bg-white p-7 text-[14px]" style={{ color: "#B0541F" }}>Couldn&apos;t load the dashboard. Try again.</main>;
  return <AdminApp snapshot={all.snapshot} today={all.today} leaveOut={ADMIN_USER_IDS} waiting={all.waiting.length} autopilot={auto} stopped={stopped} last={last} next={nextRun(new Date()).toISOString()} />;
}
