import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/admin/guard";
import { createAdminClient } from "@/lib/supabase/admin";
import { cleanTripId } from "@/lib/adminView";
import { agendaOrder } from "@/lib/agendaOrder";
import { cardTimes } from "@/lib/cardTime";
import { isShipMarker } from "@/lib/plan/cruiseDays";

export const dynamic = "force-dynamic";

/** One trip's plan, day by day, for the side panel. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ tripId: string }> }) {
  const gate = await requireAdmin();
  if ("response" in gate) return gate.response;
  const id = cleanTripId((await params).tripId);
  if (!id) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const db = createAdminClient();
  const [d, c] = await Promise.all([
    db.from("days").select("id, date").eq("trip_id", id).order("date").limit(400),
    db.from("cards").select("day_id, start_time, end_time, position, status, details, place_id").eq("trip_id", id).eq("archived", false).order("position").limit(1000),
  ]);
  if (d.error || c.error) return NextResponse.json({ error: "Couldn't load the plan." }, { status: 503 });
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
  return NextResponse.json({
    // On a cruise the ship is the stay.
    ship: cards.some((x) => x.status === "in_itinerary" && isShipMarker(x as unknown as Parameters<typeof isShipMarker>[0])),
    days: ((d.data ?? []) as { id: string; date: string }[]).map((day) => ({
      date: day.date,
      items: cards.filter((x) => x.day_id === day.id && x.status === "in_itinerary").sort(agendaOrder).map((x) => ({ at: cardTimes(x).start?.slice(0, 5) ?? "", name: name(x) })),
    })),
    saved: cards.filter((x) => x.status === "interested").map(name),
  });
}
