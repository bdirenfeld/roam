import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin/guard";
import { createAdminClient } from "@/lib/supabase/admin";
import { isUuid } from "@/lib/help/message";
import { loadActivity } from "@/lib/admin/activityLoad";

// A GET-only route keeps every answer for good unless told not to (28 Dec 2026).
export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

/** What one person did in the last sixty days, for their window in the admin. Admin only, read when the window opens. */
export async function GET(req: NextRequest) {
  const gate = await requireAdmin();
  if ("response" in gate) return gate.response;
  const id = req.nextUrl.searchParams.get("user");
  if (!isUuid(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(await loadActivity(createAdminClient(), id));
}
