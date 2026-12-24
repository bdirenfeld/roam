/** One trip's plan, day by day (24 Dec 2026): the admin's side panel and the owner's connector tool. Call it only after checking isAdmin. */
import type { createAdminClient } from "@/lib/supabase/admin";
import { agendaOrder } from "@/lib/agendaOrder";
import { cardTimes } from "@/lib/cardTime";
import { isShipMarker } from "@/lib/plan/cruiseDays";

export interface TripPlan { ship: boolean; days: { date: string; items: { at: string; name: string }[] }[]; saved: string[] }

/** Null when it couldn't be read. */
export async function tripPlan(db: ReturnType<typeof createAdminClient>, id: string): Promise<TripPlan | null> {
  const [d, c] = await Promise.all([
    db.from("days").select("id, date").eq("trip_id", id).order("date").limit(400),
    db.from("cards").select("day_id, start_time, end_time, position, status, details, place_id").eq("trip_id", id).eq("archived", false).order("position").limit(1000),
  ]);
  if (d.error || c.error) return null;
  type Card = { day_id: string | null; start_time: string | null; end_time: string | null; position: number | null; status: string; details: Record<string, unknown> | null; place_id: string | null };
  const rows = (c.data ?? []) as Card[], ids = Array.from(new Set(rows.map((x) => x.place_id).filter((x): x is string => !!x)));
  const places = new Map<string, { title: string; sub_type: string | null }>();
  for (let i = 0; i < ids.length; i += 100) {
    const { data } = await db.from("places").select("id, title, sub_type").in("id", ids.slice(i, i + 100));
    for (const p of (data ?? []) as { id: string; title: string; sub_type: string | null }[]) places.set(p.id, p);
  }
  // An arriving flight reads its landing time, so the order needs the place's kind.
  const cards = rows.map((x) => ({ ...x, place: (x.place_id && places.get(x.place_id)) || null }));
  const name = (x: (typeof cards)[number]) => x.place?.title || (typeof x.details?.title === "string" && x.details.title) || "Untitled";
  return {
    // On a cruise the ship is the stay.
    ship: cards.some((x) => x.status === "in_itinerary" && isShipMarker(x as unknown as Parameters<typeof isShipMarker>[0])),
    days: ((d.data ?? []) as { id: string; date: string }[]).map((day) => ({
      date: day.date,
      items: cards.filter((x) => x.day_id === day.id && x.status === "in_itinerary").sort(agendaOrder).map((x) => ({ at: cardTimes(x).start?.slice(0, 5) ?? "", name: name(x) })),
    })),
    saved: cards.filter((x) => x.status === "interested").map(name),
  };
}
