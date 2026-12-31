import { NextResponse } from "next/server";
import { requireUser } from "@/lib/api/guard";
import { createAdminClient } from "@/lib/supabase/admin";
import { statusFrom, type AiStatus, type TokenRow } from "@/lib/connect/ai";

// A GET-only route keeps every answer for good unless told not to (28 Dec 2026, the cron).
export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

const UNKNOWN: AiStatus = { connected: false, ever: false, name: null };

/**
 * Whether the signed-in person's AI is connected, and which AI it is. Read from the
 * connector's own sign-in records, which only the service role can see, and only ever
 * for the person asking. `known: false` when the records could not be read: the screen
 * then changes nothing rather than telling a connected person to connect.
 */
export async function GET() {
  const gate = await requireUser();
  if ("response" in gate) return gate.response;
  const db = createAdminClient();
  const { data, error } = await db.from("mcp_tokens").select("kind, client_id, expires_at, created_at").eq("user_id", gate.user.id).order("created_at", { ascending: false }).limit(200);
  if (error) return NextResponse.json({ known: false, ...UNKNOWN });
  const rows = (data ?? []) as TokenRow[];
  const ids = Array.from(new Set(rows.map((r) => r.client_id)));
  const names: Record<string, string | null> = {};
  if (ids.length) {
    const { data: clients } = await db.from("mcp_clients").select("id, name").in("id", ids);
    for (const c of (clients ?? []) as { id: string; name: string | null }[]) names[c.id] = c.name;
  }
  return NextResponse.json({ known: true, ...statusFrom(rows, names, Date.now()) });
}
