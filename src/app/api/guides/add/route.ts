import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/api/guard";
import { createAdminClient } from "@/lib/supabase/admin";
import { callTool } from "@/lib/mcp/tools";
import { guideAddCall, guideItemAt, shortDate, type GuideContent } from "@/lib/guides/guide";

// The + on a guide's tip (6 Dec 2026). It runs the same connector tool the AI
// would (lib/guides/guide → guideAddCall), so a restaurant arrives with its
// photo and pin and a shore excursion as a real tour card, then remembers the
// card on the tip so the + stays a ✓.
export const maxDuration = 30;

export async function POST(req: NextRequest) {
  const gate = await requireUser();
  if ("response" in gate) return gate.response;
  const { supabase, user } = gate;
  const body = await req.json().catch(() => null) as { guide_id?: string; place?: number; group?: number; item?: number; day?: string | null } | null;
  if (!body?.guide_id) return NextResponse.json({ error: "Which guide?" }, { status: 400 });

  const { data: g } = await supabase.from("trip_guides").select("id, trip_id, title, content, trips!inner(user_id)").eq("id", body.guide_id).maybeSingle();
  const row = g as unknown as { id: string; trip_id: string; title: string; content: GuideContent; trips: { user_id: string } } | null;
  if (!row || row.trips.user_id !== user.id) return NextResponse.json({ error: "Only the trip's owner can add from a guide." }, { status: 403 });
  const at = guideItemAt(row.content, Number(body.place), Number(body.group), Number(body.item));
  if (!at) return NextResponse.json({ error: "That tip isn't in the guide any more." }, { status: 404 });
  if (at.item.card_id) return NextResponse.json({ card_id: at.item.card_id });

  const day = typeof body.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.day) ? body.day : null;
  const { tool, args } = guideAddCall(row.trip_id, row.title, at.place, at.group, at.item, day);
  const db = createAdminClient({ "x-roam-source": "app", "x-roam-actor": user.id });
  const out = await callTool({ db, userId: user.id, key: process.env.GOOGLE_PLACES_API_KEY ?? null, origin: req.nextUrl.origin }, tool, args);
  if (out.isError) return NextResponse.json({ error: out.text }, { status: 400 });

  // add_places answers { added: [...], failed: [...] }; "already in this trip" counts as added.
  const res = JSON.parse(out.text) as { card_id?: string; added?: { card_id: string }[]; failed?: { reason: string; existing_card_id?: string }[] };
  const cardId = res.card_id ?? res.added?.[0]?.card_id ?? res.failed?.[0]?.existing_card_id ?? null;
  if (!cardId) return NextResponse.json({ error: res.failed?.[0]?.reason ?? "Couldn't add that one." }, { status: 400 });

  const where = at.group.kind === "place" ? "on the map" : at.group.kind === "tour" ? (at.place.date ? `on ${shortDate(at.place.date)}` : "on the map") : day ? `on ${shortDate(day)}` : "saved for later";
  at.item.card_id = cardId;
  at.item.where = where;
  await supabase.from("trip_guides").update({ content: row.content }).eq("id", row.id);
  return NextResponse.json({ card_id: cardId, where, content: row.content });
}
