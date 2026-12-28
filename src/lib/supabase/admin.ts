// ⚠️ ADMIN / SERVICE-ROLE Supabase client — BYPASSES RLS.
//
// This client uses SUPABASE_SERVICE_ROLE_KEY and ignores Row Level Security.
// It must ONLY be imported by server-side, non-user-facing code that has
// independently verified the authenticity of its caller — today, that means
// the Stripe webhook at /api/stripe/webhook (signature-verified by Stripe).
//
// NEVER import this from:
//   - any client component ("use client")
//   - any route or server action triggered by a user request
//   - any module reachable from a NEXT_PUBLIC_* boundary
//
// Doing so would let an authenticated user read or mutate any other user's
// data, defeating the entire RLS model.
//
// Exception by design: tables no user owns and no policy exposes, such as
// public.find_cache (api/find), where the service role is the point: it stops
// anyone signed in from writing into results others will read.
import { createClient } from "@supabase/supabase-js";

/**
 * `headers` ride on every request this client makes. The connector tags its writes with them
 * (x-roam-source / x-roam-actor / x-roam-client) so the trip activity log (migration 026) can say
 * the change came from the connector, for whom and through which AI client.
 */
export function createAdminClient(headers?: Record<string, string>) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url) throw new Error("NEXT_PUBLIC_SUPABASE_URL is not set");
  if (!serviceKey) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set");

  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: freshFetch, ...(headers ? { headers } : {}) },
  });
}

/**
 * Every read is asked of the database now, never answered from Next's saved copy (28 Dec 2026). A GET-only
 * route (the daily crons) keeps each fetch's answer for good, `force-dynamic` or not, so Autopilot's "have they
 * had this message" read came back empty every morning: the same 12 people got the same message three days running.
 */
export const freshFetch: typeof fetch = (input, init) => fetch(input, { ...init, cache: "no-store" });
