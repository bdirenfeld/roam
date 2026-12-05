/**
 * The Roam connector's sign-in (28 Nov 2026, Brennan: "so that if I wanted [Claude] to log in
 * and use my app ... it could just do that"). OAuth 2.1 with PKCE and dynamic client
 * registration, which is what Claude's custom connectors speak. Pure helpers here; the database
 * side is lib/mcp/store.
 */
import { createHash, randomBytes } from "crypto";

/** A long random token, URL-safe. */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

/** Only hashes are stored: a leaked table holds nothing that signs in. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** PKCE S256: the verifier the client kept must hash to the challenge it sent first. */
export function pkceOk(verifier: string | null | undefined, challenge: string): boolean {
  if (!verifier || verifier.length < 43 || verifier.length > 128) return false;
  return createHash("sha256").update(verifier).digest("base64url") === challenge;
}

/** A redirect a client may register: https anywhere, or http on this computer (local tools). */
export function redirectOk(uri: unknown): uri is string {
  if (typeof uri !== "string" || uri.length > 500) return false;
  try {
    const u = new URL(uri);
    if (u.hash) return false;
    if (u.protocol === "https:") return true;
    // A phone app's own callback (RFC 8252 private-use scheme, reverse domain: com.example.app:/cb).
    // 5 Dec 2026: a new Muse user on a phone was asked for a Client ID; a refused registration is one way
    // that happens. PKCE still guards the code.
    if (/^[a-z][a-z0-9+-]*(\.[a-z0-9+-]+)+:$/.test(u.protocol)) return true;
    return u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1" || u.hostname === "[::1]");
  } catch {
    return false;
  }
}

/**
 * May this client send the user back to `uri`? Its registered addresses, or — for a client made by
 * hand for an app that asks for a Client ID (Meta's Muse, 28 Nov 2026) and has none yet — any
 * https address, which the first Allow then locks in for good (store.lockRedirect).
 */
export function redirectAllowed(client: { redirect_uris: string[] }, uri: string): boolean {
  if (client.redirect_uris.length) return client.redirect_uris.includes(uri);
  return redirectOk(uri) && uri.startsWith("https://");
}

/** "client_id" from an HTTP Basic header (client_secret_basic), for clients that send it that way. */
export function basicClientId(header: string | null): string | null {
  const m = /^Basic\s+(.+)$/i.exec(header ?? "");
  if (!m) return null;
  try {
    const raw = Buffer.from(m[1], "base64").toString("utf8");
    const id = raw.slice(0, raw.includes(":") ? raw.indexOf(":") : raw.length);
    return decodeURIComponent(id) || null;
  } catch {
    return null;
  }
}

/** How long each piece lives. */
export const CODE_TTL_S = 5 * 60;
export const ACCESS_TTL_S = 24 * 3600;
export const REFRESH_TTL_S = 90 * 24 * 3600;

/** The site's own address, as the request reached it (Vercel or localhost). */
export function originOf(req: { headers: { get(n: string): string | null }; url: string }): string {
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  const proto = req.headers.get("x-forwarded-proto") ?? new URL(req.url).protocol.replace(":", "");
  return host ? `${proto}://${host}` : new URL(req.url).origin;
}

/** The authorization server's metadata (RFC 8414). */
export function serverMetadata(origin: string) {
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/oauth/authorize`,
    token_endpoint: `${origin}/api/oauth/token`,
    registration_endpoint: `${origin}/api/oauth/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    scopes_supported: ["trips"],
  };
}

/**
 * The protected resource's metadata (RFC 9728). The resource is the whole site, not /api/mcp
 * (5 Dec 2026): Muse's chat fills in only "roam-roan.vercel.app", and MCP clients refuse to sign in
 * when the resource named here is not a prefix of the address they were given, falling back to a
 * Client ID box. The site's root is a prefix of both "/" and "/api/mcp", so either address signs in.
 */
export function resourceMetadata(origin: string) {
  return {
    resource: `${origin}/`,
    authorization_servers: [origin],
    scopes_supported: ["trips"],
    bearer_methods_supported: ["header"],
    resource_name: "Roam",
  };
}
