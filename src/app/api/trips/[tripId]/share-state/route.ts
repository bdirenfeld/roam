import { NextResponse } from "next/server";
import { loadShareState } from "@/lib/share-actions";

export const dynamic = "force-dynamic";

/**
 * Who a journey is shared with, for Settings (20 Dec 2026). The same read as the
 * server action, which checks the caller is the owner or a co-host. A plain request
 * on purpose: Next runs a server action in its navigation queue, and one still on its
 * way when a screen changes makes Next redraw the page.
 */
export async function GET(_: Request, { params }: { params: Promise<{ tripId: string }> }) {
  const { tripId } = await params;
  try {
    return NextResponse.json(await loadShareState(tripId), { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  }
}
