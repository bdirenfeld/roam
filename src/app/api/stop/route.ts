import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { stopAllowed, stopEmails } from "@/lib/admin/stop";

export const runtime = "nodejs";

/** The button on /stop (25 Dec 2026). No sign-in: the signed link is the proof, and it can only stop that one person's emails. */
export async function POST(req: NextRequest) {
  const form = await req.formData().catch(() => null), u = form?.get("u"), k = form?.get("k");
  if (!stopAllowed(u, k)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const ok = await stopEmails(createAdminClient(), u);
  return NextResponse.redirect(new URL(`/stop?u=${u}&k=${k}&done=${ok ? 1 : 0}`, req.url), 303);
}
