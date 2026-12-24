import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin/guard";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendEmail, type Wanted } from "@/lib/admin/send";

/** One message Brennan approved, by email (lib/admin/send). */
export async function POST(req: NextRequest) {
  const gate = await requireAdmin();
  if ("response" in gate) return gate.response;
  const out = await sendEmail(createAdminClient(), gate.userId, (await req.json().catch(() => null)) as Wanted | null);
  return "error" in out ? NextResponse.json({ error: out.error }, { status: out.status }) : NextResponse.json(out);
}
