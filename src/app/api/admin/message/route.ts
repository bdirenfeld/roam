import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin/guard";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendNotes, type Wanted } from "@/lib/admin/send";

/** Messages Brennan approved, one or a whole list, inside Roam or (`by: "ai"`) through their AI (lib/admin/send). */
export async function POST(req: NextRequest) {
  const gate = await requireAdmin();
  if ("response" in gate) return gate.response;
  const j = (await req.json().catch(() => null)) as { messages?: unknown; by?: unknown } | null;
  const out = await sendNotes(createAdminClient(), (Array.isArray(j?.messages) ? j.messages : []) as Wanted[], j?.by === "ai" ? "ai" : "app");
  return "error" in out ? NextResponse.json({ error: out.error }, { status: out.status }) : NextResponse.json(out);
}
