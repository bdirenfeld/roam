import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getAuthUser } from "@/lib/supabase/authUser";
import { ADMIN_USER_IDS, isAdmin } from "@/lib/adminView";
import { createAdminClient } from "@/lib/supabase/admin";
import { conversations, type HelpRow } from "@/lib/help/message";
import type { Snapshot } from "@/lib/admin/model";
import AdminApp from "@/components/admin/AdminApp";

export const dynamic = "force-dynamic";

/** Dashboard, People, Trips and Money (24 Dec 2026). Admin only: anyone else gets a 404, and the database answers only the server. */
export default async function AdminPage() {
  const supabase = await createClient();
  const user = await getAuthUser(supabase);
  if (!isAdmin(user?.id)) notFound();
  const db = createAdminClient();
  const [{ data, error }, { data: help }] = await Promise.all([
    db.rpc("admin_snapshot"),
    db.from("help_messages").select("id, user_id, trip_id, from_admin, body, created_at").order("created_at", { ascending: false }).limit(1000),
  ]);
  if (error || !data) return <main className="min-h-screen bg-white p-7 text-[14px]" style={{ color: "#B0541F" }}>Couldn&apos;t load the dashboard. Try again.</main>;
  const waiting = conversations((help ?? []) as HelpRow[]).filter((c) => c.waiting).length;
  // His day, not the server's: a payment at 9 pm in Toronto is today's.
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Toronto" });
  return <AdminApp snapshot={data as Snapshot} today={today} leaveOut={ADMIN_USER_IDS} waiting={waiting} />;
}
