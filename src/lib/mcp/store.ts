/**
 * The connector's sign-in records (supabase/migrations/024_mcp_oauth): registered clients,
 * one-time codes and tokens, read and written with the service role only.
 */
import { createAdminClient } from "@/lib/supabase/admin";
import { randomToken, hashToken, pkceOk, redirectOk, CODE_TTL_S, ACCESS_TTL_S, REFRESH_TTL_S } from "@/lib/mcp/oauth";

type Admin = ReturnType<typeof createAdminClient>;
const later = (s: number) => new Date(Date.now() + s * 1000).toISOString();

export async function registerClient(db: Admin, name: unknown, uris: unknown): Promise<{ id: string; redirect_uris: string[] } | { error: string }> {
  const list = Array.isArray(uris) ? uris : [];
  if (!list.length || list.length > 10 || !list.every(redirectOk)) return { error: "invalid_redirect_uri" };
  const id = `roam_${randomToken(18)}`;
  const { error } = await db.from("mcp_clients").insert({ id, name: typeof name === "string" ? name.slice(0, 100) : null, redirect_uris: list });
  if (error) return { error: "server_error" };
  return { id, redirect_uris: list as string[] };
}

export async function getClient(db: Admin, id: string | null): Promise<{ id: string; name: string | null; redirect_uris: string[] } | null> {
  if (!id) return null;
  const { data } = await db.from("mcp_clients").select("id, name, redirect_uris").eq("id", id).maybeSingle();
  return (data as { id: string; name: string | null; redirect_uris: string[] } | null) ?? null;
}

/** A hand-made client's first Allow fixes where it may send people back (oauth.redirectAllowed). */
export async function lockRedirect(db: Admin, clientId: string, uri: string): Promise<void> {
  await db.from("mcp_clients").update({ redirect_uris: [uri] }).eq("id", clientId);
}

export async function issueCode(db: Admin, a: { clientId: string; userId: string; redirectUri: string; challenge: string }): Promise<string | null> {
  const code = randomToken();
  const { error } = await db.from("mcp_codes").insert({
    code_hash: hashToken(code), client_id: a.clientId, user_id: a.userId, redirect_uri: a.redirectUri, code_challenge: a.challenge, expires_at: later(CODE_TTL_S),
  });
  return error ? null : code;
}

export interface Tokens { access_token: string; refresh_token: string; token_type: "Bearer"; expires_in: number; scope: string }

async function issueTokens(db: Admin, clientId: string, userId: string): Promise<Tokens | null> {
  const access = randomToken(), refresh = randomToken();
  const { error } = await db.from("mcp_tokens").insert([
    { token_hash: hashToken(access), kind: "access", client_id: clientId, user_id: userId, expires_at: later(ACCESS_TTL_S) },
    { token_hash: hashToken(refresh), kind: "refresh", client_id: clientId, user_id: userId, expires_at: later(REFRESH_TTL_S) },
  ]);
  return error ? null : { access_token: access, refresh_token: refresh, token_type: "Bearer", expires_in: ACCESS_TTL_S, scope: "trips" };
}

/** A code is good once, for five minutes, for the client and redirect it was made for, with PKCE. */
export async function redeemCode(db: Admin, a: { code: string; clientId: string; redirectUri: string | null; verifier: string | null }): Promise<Tokens | null> {
  const h = hashToken(a.code);
  const { data } = await db.from("mcp_codes").select("*").eq("code_hash", h).maybeSingle();
  await db.from("mcp_codes").delete().eq("code_hash", h);
  const row = data as { client_id: string; user_id: string; redirect_uri: string; code_challenge: string; expires_at: string } | null;
  if (!row || row.client_id !== a.clientId || Date.parse(row.expires_at) < Date.now()) return null;
  if (a.redirectUri && a.redirectUri !== row.redirect_uri) return null;
  if (!pkceOk(a.verifier, row.code_challenge)) return null;
  return issueTokens(db, row.client_id, row.user_id);
}

/** A refresh token is swapped for a new pair; the old one stops working. */
export async function refresh(db: Admin, token: string, clientId: string | null): Promise<Tokens | null> {
  const h = hashToken(token);
  const { data } = await db.from("mcp_tokens").select("*").eq("token_hash", h).eq("kind", "refresh").maybeSingle();
  const row = data as { client_id: string; user_id: string; expires_at: string } | null;
  if (!row || Date.parse(row.expires_at) < Date.now() || (clientId && clientId !== row.client_id)) return null;
  await db.from("mcp_tokens").delete().eq("token_hash", h);
  return issueTokens(db, row.client_id, row.user_id);
}

/** Who a bearer token signs in as, and through which client, or null. */
export async function tokenOwner(db: Admin, token: string | null): Promise<{ userId: string; clientId: string } | null> {
  if (!token) return null;
  const { data } = await db.from("mcp_tokens").select("user_id, client_id, expires_at").eq("token_hash", hashToken(token)).eq("kind", "access").maybeSingle();
  const row = data as { user_id: string; client_id: string; expires_at: string } | null;
  return row && Date.parse(row.expires_at) > Date.now() ? { userId: row.user_id, clientId: row.client_id } : null;
}

/** Who a bearer token signs in as, or null. */
export async function userForToken(db: Admin, token: string | null): Promise<string | null> {
  return (await tokenOwner(db, token))?.userId ?? null;
}
