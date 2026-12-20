import { NextResponse } from "next/server";

// The build that is live now (components/ui/StayCurrent compares it with its own).
export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json({ build: (process.env.VERCEL_GIT_COMMIT_SHA ?? "").slice(0, 12) }, { headers: { "Cache-Control": "no-store" } });
}
