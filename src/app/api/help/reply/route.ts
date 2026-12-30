import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/api/guard";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAdmin } from "@/lib/adminView";
import { replyInHelp } from "@/lib/admin/reply";

/**
 * Brennan's answer, into one thread (a person's journey, or their general one).
 * Admin only, and only where that person has written: 404 for anything else.
 */
export async function POST(req: NextRequest) {
  const gate = await requireUser();
  if ("response" in gate) return gate.response;
  if (!isAdmin(gate.user.id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const j = (await req.json().catch(() => null)) as { id?: unknown; userId?: unknown; tripId?: unknown; body?: unknown } | null;
  const out = await replyInHelp(createAdminClient(), gate.user.id, j ?? {});
  return "error" in out ? NextResponse.json({ error: out.error }, { status: out.status }) : NextResponse.json(out);
}
