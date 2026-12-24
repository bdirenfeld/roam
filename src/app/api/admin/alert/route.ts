import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin/guard";
import { createAdminClient } from "@/lib/supabase/admin";
import { isUuid } from "@/lib/help/message";

/** Not now: the warning goes away and doesn't come back for that trip. Sends nothing. */
export async function POST(req: NextRequest) {
  const gate = await requireAdmin();
  if ("response" in gate) return gate.response;
  const j = (await req.json().catch(() => null)) as { id?: unknown } | null;
  if (!isUuid(j?.id)) return NextResponse.json({ error: "Not found" }, { status: 400 });
  const { error } = await createAdminClient().from("trip_alerts").update({ status: "skipped", decided_at: new Date().toISOString() }).eq("id", j!.id as string).eq("status", "open");
  return error ? NextResponse.json({ error: "Couldn't save that. Try again." }, { status: 503 }) : NextResponse.json({ ok: true });
}
