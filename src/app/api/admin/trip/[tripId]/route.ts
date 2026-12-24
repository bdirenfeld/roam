import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/admin/guard";
import { createAdminClient } from "@/lib/supabase/admin";
import { cleanTripId } from "@/lib/adminView";
import { tripPlan } from "@/lib/admin/tripPlan";

export const dynamic = "force-dynamic";

/** One trip's plan, day by day, for the side panel. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ tripId: string }> }) {
  const gate = await requireAdmin();
  if ("response" in gate) return gate.response;
  const id = cleanTripId((await params).tripId);
  if (!id) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const plan = await tripPlan(createAdminClient(), id);
  return plan ? NextResponse.json(plan) : NextResponse.json({ error: "Couldn't load the plan." }, { status: 503 });
}
