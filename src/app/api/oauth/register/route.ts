import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { registerClient } from "@/lib/mcp/store";

// OAuth dynamic client registration (RFC 7591) for the Roam connector: Claude registers itself
// with its callback address. A public client: no secret, PKCE instead.
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null) as { client_name?: unknown; redirect_uris?: unknown } | null;
  const out = await registerClient(createAdminClient(), body?.client_name, body?.redirect_uris);
  if ("error" in out) return NextResponse.json({ error: out.error }, { status: 400 });
  return NextResponse.json({
    client_id: out.id, client_name: body?.client_name ?? null, redirect_uris: out.redirect_uris,
    grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none",
    client_id_issued_at: Math.floor(Date.now() / 1000),
  }, { status: 201 });
}
