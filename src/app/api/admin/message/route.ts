import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin/guard";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAdmin } from "@/lib/adminView";
import { cleanBody, isUuid } from "@/lib/help/message";
import { SENT_DAYS } from "@/lib/admin/model";
import { OWN_WORDS, forApp, isStep } from "@/lib/admin/note";

/** Messages Brennan approved, one or a whole list. They show the next time the person opens Roam, or (`by: "ai"`) go to the AI they connected the next time it uses Roam. */
export async function POST(req: NextRequest) {
  const gate = await requireAdmin();
  if ("response" in gate) return gate.response;
  const j = (await req.json().catch(() => null)) as { messages?: unknown; by?: unknown } | null, ai = j?.by === "ai";
  const list = (Array.isArray(j?.messages) ? j.messages : []) as { id?: unknown; userId?: unknown; tripId?: unknown; step?: unknown; body?: unknown }[];
  const rows = [];
  for (const m of list) {
    const text = cleanBody(m?.body);
    if (!text || !isUuid(m.id) || !isUuid(m.userId) || isAdmin(m.userId) || !isStep(m.step) || !(m.tripId == null || isUuid(m.tripId))) return NextResponse.json({ error: "Write a message first." }, { status: 400 });
    rows.push({ id: m.id, user_id: m.userId, trip_id: (m.tripId as string | null) ?? null, step: m.step, channel: ai ? "ai" : "app", ...forApp(text), ...(ai ? { body: text, button: null } : {}), status: "sent", sent_at: new Date().toISOString() });
  }
  if (!rows.length || rows.length > 200) return NextResponse.json({ error: "Write a message first." }, { status: 400 });
  const db = createAdminClient(), who = rows.map((r) => r.user_id);
  const [blocked, before, linked] = await Promise.all([
    db.from("admin_people").select("user_id").in("user_id", who).not("blocked_at", "is", null),
    db.from("admin_messages").select("user_id, step").in("user_id", who).gte("created_at", new Date(Date.now() - SENT_DAYS * 86400000).toISOString()),
    ai ? db.from("mcp_tokens").select("user_id").in("user_id", who).limit(1000) : Promise.resolve({ data: [], error: null }),
  ]);
  if (blocked.error || before.error || linked.error) return NextResponse.json({ error: "Couldn't send that. Try again." }, { status: 503 });
  if (ai && who.some((id) => !(linked.data ?? []).some((x) => x.user_id === id))) return NextResponse.json({ error: "They haven't connected an AI." }, { status: 409 });
  // Two tabs, or two taps: nobody gets the same nudge twice.
  const no = new Set((blocked.data ?? []).map((b) => b.user_id)), had = new Set((before.data ?? []).map((b) => `${b.user_id} ${b.step}`));
  const fresh = rows.filter((r) => !no.has(r.user_id) && (r.step === OWN_WORDS || !had.has(`${r.user_id} ${r.step}`)));
  // The screen was out of date: say so, never "sent".
  if (!fresh.length) return NextResponse.json({ error: "Already sent, or they're blocked. Reload the page." }, { status: 409 });
  const { error } = await db.from("admin_messages").upsert(fresh, { onConflict: "id", ignoreDuplicates: true });
  if (error) return NextResponse.json({ error: "Couldn't send that. Try again." }, { status: 503 });
  return NextResponse.json({ sent: fresh.map((r) => r.id) });
}
