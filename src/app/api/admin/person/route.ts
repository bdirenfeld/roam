import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin/guard";
import { createAdminClient } from "@/lib/supabase/admin";
import { decide } from "@/lib/admin/decide";

/** What Brennan decides about one person: a note, suspicious or not, not now, block (lib/admin/decide). */
export async function POST(req: NextRequest) {
  const gate = await requireAdmin();
  if ("response" in gate) return gate.response;
  const j = (await req.json().catch(() => null)) as { id?: unknown; action?: unknown; value?: unknown } | null;
  const out = await decide(createAdminClient(), j?.id, j?.action, j?.value);
  return "error" in out ? NextResponse.json({ error: out.error }, { status: out.status }) : NextResponse.json(out);
}
