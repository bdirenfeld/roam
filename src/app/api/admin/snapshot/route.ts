import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin/guard";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadAdmin } from "@/lib/admin/load";

// A GET-only route keeps every answer for good unless told not to (28 Dec 2026).
export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

/** Everything the admin shows, read again (1 Jan 2027): the same read the page makes when it opens. Admin only, read only. */
export async function GET() {
  const gate = await requireAdmin();
  if ("response" in gate) return gate.response;
  const all = await loadAdmin(createAdminClient());
  if (!all) return NextResponse.json({ error: "Couldn't load that." }, { status: 503 });
  return NextResponse.json({ snapshot: all.snapshot, today: all.today, waiting: all.waiting.length }, { headers: { "cache-control": "no-store" } });
}
