import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getAuthUser } from "@/lib/supabase/authUser";
import { ADMIN_USER_IDS, isAdmin } from "@/lib/adminView";
import { createAdminClient } from "@/lib/supabase/admin";
import { conversations, type HelpRow } from "@/lib/help/message";
import type { Snapshot } from "@/lib/admin/model";
import { livesFrom, type Lives } from "@/lib/admin/lives";
import AdminApp from "@/components/admin/AdminApp";

export const dynamic = "force-dynamic";

/** Address, city, country and passport for everyone who gave one. A page at a time: the API stops at 1,000 rows. */
async function lives(db: ReturnType<typeof createAdminClient>): Promise<Map<string, Lives>> {
  const out = new Map<string, Lives>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from("users").select("id, home_city, home_country, passport_country, home_address").or("home_city.not.is.null,home_country.not.is.null,passport_country.not.is.null,home_address.not.is.null").order("id").range(from, from + 999);
    if (error) console.error("[Roam] admin: where people live:", error.message);
    for (const u of data ?? []) out.set(u.id, livesFrom(u));
    if (error || (data ?? []).length < 1000) return out;
  }
}

/** The trips that are cruises: anything with a port planned. */
async function cruises(db: ReturnType<typeof createAdminClient>): Promise<Set<string>> {
  const out = new Set<string>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from("cards").select("id, trip_id, places!inner(sub_type)").eq("places.sub_type", "port").eq("status", "in_itinerary").eq("archived", false).order("id").range(from, from + 999);
    if (error) console.error("[Roam] admin: cruises:", error.message);
    for (const c of data ?? []) out.add(c.trip_id as string);
    if (error || (data ?? []).length < 1000) return out;
  }
}

/** Dashboard, People, Trips and Money (24 Dec 2026). Admin only: anyone else gets a 404, and the database answers only the server. */
export default async function AdminPage() {
  const supabase = await createClient();
  const user = await getAuthUser(supabase);
  if (!isAdmin(user?.id)) notFound();
  const db = createAdminClient();
  const [{ data, error }, { data: help }, where, ships] = await Promise.all([
    db.rpc("admin_snapshot"),
    db.from("help_messages").select("id, user_id, trip_id, from_admin, body, created_at").order("created_at", { ascending: false }).limit(1000),
    lives(db),
    cruises(db),
  ]);
  if (error || !data) return <main className="min-h-screen bg-white p-7 text-[14px]" style={{ color: "#B0541F" }}>Couldn&apos;t load the dashboard. Try again.</main>;
  const waiting = conversations((help ?? []) as HelpRow[]).filter((c) => c.waiting).length;
  // His day, not the server's: a payment at 9 pm in Toronto is today's.
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Toronto" });
  const snap = data as Snapshot;
  for (const p of snap.people) p.lives = where.get(p.id);
  for (const t of snap.trips) t.ship = ships.has(t.id);
  return <AdminApp snapshot={snap} today={today} leaveOut={ADMIN_USER_IDS} waiting={waiting} />;
}
