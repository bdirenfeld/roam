import { NextRequest, NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { requireUser, underQuota, quotaExceeded, QUOTA } from "@/lib/api/guard";
import { overBudget } from "@/lib/api/spend";
import { createAdminClient } from "@/lib/supabase/admin";
import { cachedAirports, lookupAirports } from "@/lib/booking/airportLookup";

// ── The airports a journey flies into, for the To book checklist (6 Oct 2026) ──
//
// Kayak's flight search needs IATA codes (a town in the route is dropped).
// Claude Haiku is asked once per destination, ever: the answer is kept in
// public.find_cache under "airports|<destination>" with no expiry, because an
// airport does not move. The Bookings sheet asks lazily, only for its owner,
// only while Flights or Car is open and the journey's own flight cards carry
// no codes (lib/booking/checklist needsAirports).

export async function POST(req: NextRequest) {
  const gate = await requireUser();
  if ("response" in gate) return gate.response;
  const body = await req.json().catch(() => null) as { tripId?: string } | null;
  const tripId = body?.tripId;
  if (!tripId) return NextResponse.json({ error: "tripId is required" }, { status: 400 });

  // RLS returns the journey to its owner and its guests; only the owner gets this.
  const { data: trip } = await gate.supabase.from("trips").select("id, user_id, destination, destination_lat, destination_lng").eq("id", tripId).maybeSingle();
  if (!trip || trip.user_id !== gate.user.id) return NextResponse.json({ error: "Journey not found" }, { status: 404 });
  const destination = String(trip.destination ?? "").trim();
  if (!destination) return NextResponse.json({ airports: [] });

  let admin: ReturnType<typeof createAdminClient> | null = null;
  try { admin = createAdminClient(); } catch { admin = null; }
  const cached = await cachedAirports(admin, destination);
  if (cached) return NextResponse.json({ airports: cached, cached: true });

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return NextResponse.json({ error: "Airports are unavailable just now" }, { status: 502 });
  if (!(await underQuota(gate.supabase, "bookingAirports", QUOTA.bookingAirports))) return quotaExceeded("airport lookups");
  if (await overBudget(admin)) return NextResponse.json({ error: "Airports are paused until tomorrow" }, { status: 503 });

  // The same lookup the connector's get_booking_links uses (lib/booking/airportLookup).
  const airports = await lookupAirports(admin, new Anthropic({ apiKey }), destination, trip.destination_lat as number | null, trip.destination_lng as number | null);
  if (!airports) return NextResponse.json({ error: "Airports are unavailable just now" }, { status: 502 });
  return NextResponse.json({ airports });
}
