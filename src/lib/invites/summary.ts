/**
 * What the invite email says about the trip (20 Dec 2026): where you stay and
 * what is planned, read from the days in order. Only scheduled cards count — a
 * saved idea is not yet the plan — and a hotel only once it has a night.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { InviteSummary } from "@/lib/shareCopy";
import { townFromAddress } from "@/lib/stays/brief";

export interface SummaryCard {
  status: string | null;
  day_id: string | null;
  position?: number | null;
  place: { title: string | null; type: string | null; sub_type: string | null; address: string | null } | null;
}

const STAY = new Set(["hotel", "accommodation"]);

export function summaryFrom(destination: string | null, days: { id: string; day_number: number | null }[], cards: SummaryCard[]): InviteSummary {
  const order = new Map(days.map((d) => [d.id, d.day_number ?? 0]));
  const planned = cards
    .filter((c) => c.status === "in_itinerary" && c.day_id && order.has(c.day_id) && c.place?.title)
    .sort((a, b) => (order.get(a.day_id!)! - order.get(b.day_id!)!) || ((a.position ?? 0) - (b.position ?? 0)));
  const stays: { name: string; town: string | null }[] = [];
  for (const c of planned) {
    if (!STAY.has(c.place!.sub_type ?? "")) continue;
    if (stays.some((s) => s.name === c.place!.title)) continue;
    stays.push({ name: c.place!.title!, town: townFromAddress(c.place!.address) });
  }
  const plans = planned.filter((c) => c.place!.type === "activity").map((c) => c.place!.title!);
  return { destination, stays, plans };
}

/** Read the trip's days and scheduled cards with the caller's client (the owner, under RLS). */
export async function loadInviteSummary(db: SupabaseClient, tripId: string, destination: string | null): Promise<InviteSummary> {
  try {
    const [{ data: days }, { data: cards }] = await Promise.all([
      db.from("days").select("id, day_number").eq("trip_id", tripId),
      db.from("cards").select("status, day_id, position, place:places (title, type, sub_type, address)").eq("trip_id", tripId).eq("status", "in_itinerary"),
    ]);
    return summaryFrom(destination, (days ?? []) as { id: string; day_number: number | null }[], (cards ?? []) as unknown as SummaryCard[]);
  } catch {
    // The email still goes; it just says nothing about the plan.
    return { destination };
  }
}
