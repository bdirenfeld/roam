import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { runAutopilot } from "@/lib/admin/autopilot";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const maxDuration = 300;

/** Vercel sends the secret with its own cron calls. Not set means nobody gets in, not everybody. */
function fromCron(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const want = Buffer.from(`Bearer ${secret}`), got = Buffer.from(req.headers.get("authorization") ?? "");
  return want.length === got.length && timingSafeEqual(want, got);
}

/** Once a day (vercel.json), 9 am in Toronto in winter: when Autopilot is on, the messages that are ready go out. Off, it does nothing. */
export async function GET(req: NextRequest) {
  if (!fromCron(req)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  try {
    const ran = await runAutopilot(createAdminClient());
    if (ran.failed.length) console.error("[autopilot] didn't send:", ran.failed.join(", "));
    console.log("[autopilot]", JSON.stringify(ran));
    return NextResponse.json(ran);
  } catch (e) {
    console.error("[autopilot]", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Couldn't run" }, { status: 503 });
  }
}
