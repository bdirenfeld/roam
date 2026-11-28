import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { redeemCode, refresh } from "@/lib/mcp/store";
import { basicClientId } from "@/lib/mcp/oauth";

// The connector's token endpoint: a one-time code (with its PKCE verifier) or a refresh token
// becomes an access token. Form-encoded, as OAuth clients send it; JSON accepted too.
export async function POST(req: NextRequest) {
  const type = req.headers.get("content-type") ?? "";
  const f: Record<string, string> = {};
  if (type.includes("application/json")) Object.assign(f, await req.json().catch(() => ({})));
  else new URLSearchParams(await req.text()).forEach((v, k) => { f[k] = v; });
  // Some apps (Muse) send their client id in a Basic header rather than the form.
  f.client_id = f.client_id || basicClientId(req.headers.get("authorization")) || "";
  const db = createAdminClient();
  const bad = (error: string) => NextResponse.json({ error }, { status: 400, headers: { "cache-control": "no-store" } });
  let tokens = null;
  if (f.grant_type === "authorization_code") {
    if (!f.code || !f.client_id) return bad("invalid_request");
    tokens = await redeemCode(db, { code: f.code, clientId: f.client_id, redirectUri: f.redirect_uri ?? null, verifier: f.code_verifier ?? null });
  } else if (f.grant_type === "refresh_token") {
    if (!f.refresh_token) return bad("invalid_request");
    tokens = await refresh(db, f.refresh_token, f.client_id ?? null);
  } else return bad("unsupported_grant_type");
  if (!tokens) return bad("invalid_grant");
  return NextResponse.json(tokens, { headers: { "cache-control": "no-store" } });
}
