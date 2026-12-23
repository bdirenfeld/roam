// ── Google sign-in on Roam's own address (23 Dec 2026) ────────────────────
// Supabase's own Google sign-in goes through <project>.supabase.co, so Google asked people to
// "continue to ejluvgjiqcwvqhzqpkrz.supabase.co" (Brennan: "that weird supabase message thing").
// Here Google sends its signed ID token straight to /auth/google on the address the person is on,
// and Supabase checks that token (signInWithIdToken). Same Google client, same accounts.
//
// Every address here must be in Google Cloud → Roam → Clients → Web client 1 → Authorised redirect
// URIs, as https://<host>/auth/google. A test version or localhost still goes through Supabase.

import { createHash, randomBytes } from "crypto";
import { LIVE_HOSTS } from "@/lib/siteUrl";

/** Roam's Google client. Public: it is in every sign-in address. The same one Supabase holds. */
export const GOOGLE_CLIENT_ID = "510842677-ghkfkiecr28vhldv2v8n1i1ctd5gatuk.apps.googleusercontent.com";
/** Holds "<state>.<nonce>" while the person is at Google. */
export const GOOGLE_COOKIE = "google_signin";

/** Whether this host signs in directly with Google. */
export function directGoogleHost(host: string | null | undefined): host is string {
  return !!host && LIVE_HOSTS.includes(host);
}

export interface GoogleStart { url: string; cookie: string }

/** Where to send the person, and what to remember until they are back. */
export function startGoogle(host: string, state = randomBytes(16).toString("hex"), nonce = randomBytes(16).toString("hex")): GoogleStart {
  const q = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: `https://${host}/auth/google`,
    response_type: "id_token",
    // Posted, so the token is never in an address, the history or a log.
    response_mode: "form_post",
    scope: "openid email profile",
    state,
    // Google signs the hash into the token; Supabase hashes the original and compares.
    nonce: createHash("sha256").update(nonce).digest("hex"),
  });
  return { url: `https://accounts.google.com/o/oauth2/v2/auth?${q}`, cookie: `${state}.${nonce}` };
}

/** The token and its nonce when the answer belongs to this browser's own sign-in; null otherwise. */
export function readGoogleReturn(form: { get(name: string): unknown }, cookie: string | null | undefined): { token: string; nonce: string } | null {
  const [state, nonce, extra] = (cookie ?? "").split(".");
  const token = form.get("id_token");
  if (!state || !nonce || extra !== undefined) return null;
  if (form.get("state") !== state || typeof token !== "string" || !token) return null;
  return { token, nonce };
}
