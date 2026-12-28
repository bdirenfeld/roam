import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkAdvisories } from "@/lib/alerts/run";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const maxDuration = 60;

/** Vercel sends the secret with its own cron calls. Not set means nobody gets in, not everybody. */
function fromCron(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const want = Buffer.from(`Bearer ${secret}`), got = Buffer.from(req.headers.get("authorization") ?? "");
  return want.length === got.length && timingSafeEqual(want, got);
}

/** Once a day (vercel.json): travel advisories. Writes what changed for Brennan to look at; sends nothing. */
export async function GET(req: NextRequest) {
  if (!fromCron(req)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  try {
    const ran = await checkAdvisories(createAdminClient(), new Date().toLocaleDateString("en-CA", { timeZone: "America/Toronto" }));
    if (ran.missed.length) console.error("[alerts] couldn't read:", ran.missed.join(", "));
    console.log("[alerts]", JSON.stringify(ran));
    return NextResponse.json(ran);
  } catch (e) {
    // The tables may not be there yet (migration 044). Tomorrow tries again.
    console.error("[alerts]", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Couldn't check" }, { status: 503 });
  }
}
