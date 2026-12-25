import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin/guard";
import { createAdminClient } from "@/lib/supabase/admin";
import { setAutopilot } from "@/lib/admin/autopilot";

/** The Autopilot switch on the dashboard (25 Dec 2026). Sends nothing itself: the daily run does (api/cron/autopilot). */
export async function POST(req: NextRequest) {
  const gate = await requireAdmin();
  if ("response" in gate) return gate.response;
  const j = (await req.json().catch(() => null)) as { on?: unknown } | null;
  if (typeof j?.on !== "boolean") return NextResponse.json({ error: "Not found" }, { status: 404 });
  return (await setAutopilot(createAdminClient(), j.on)) ? NextResponse.json({ on: j.on }) : NextResponse.json({ error: "Couldn't save that. Try again." }, { status: 503 });
}
