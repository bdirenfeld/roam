"use server";

import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";

// NEXT_PUBLIC_SITE_URL should be set in Vercel env vars (e.g. https://roam-roan.vercel.app).
// Fall back to VERCEL_URL (auto-provided by Vercel, no protocol) for preview deployments,
// then localhost for local dev.
const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

/**
 * A page waiting for sign-in: the connector's approval (app/oauth/authorize, 28 Nov 2026) or a trip
 * link opened signed out (middleware, 29 Nov 2026). It waits in the cookie, and the front door's
 * default "/trips" must not replace it.
 */
async function connectorPending(next: string): Promise<boolean> {
  if (next !== "/trips") return false;
  const waiting = (await cookies()).get("auth_redirect_next")?.value ?? "";
  return waiting.startsWith("/oauth/authorize") || waiting.startsWith("/trips/");
}

export async function signInWithGoogle(next?: string) {
  const supabase = await createClient();

  // Store `next` in a short-lived cookie instead of embedding it in the redirectTo
  // URL. Supabase requires an exact allowlist match on redirectTo — any query param
  // (like ?next=/) causes it to fall back to the Site URL and the code never reaches
  // /auth/callback. The cookie survives the OAuth round-trip cleanly.
  if (next && next.startsWith("/") && !next.startsWith("//") && !(await connectorPending(next))) {
    const cookieStore = await cookies();
    cookieStore.set("auth_redirect_next", next, {
      path: "/",
      maxAge: 60 * 10, // 10 minutes — enough for the OAuth round-trip
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
    });
  }

  // Clean URL with no query params — add exactly this to Supabase → Auth → Redirect URLs:
  // https://roam-roan.vercel.app/auth/callback
  const redirectTo = `${SITE_URL}/auth/callback`;

  const { data } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo },
  });

  if (data.url) {
    redirect(data.url);
  }
}

/**
 * Sign in by email: Supabase sends a one-tap link that lands on the same
 * /auth/callback as Google. For anyone without a Google account (scale
 * audit, Sept 2026). Returns a message for the form, never throws.
 */
export async function signInWithEmail(email: string, next?: string): Promise<{ sent: boolean; message: string }> {
  const clean = email.trim().toLowerCase();
  // Like Google: the page they were on comes back after the link (7 Oct 2026).
  // An hour, because people open the email later than an OAuth round-trip.
  if (next && next.startsWith("/") && !next.startsWith("//") && !(await connectorPending(next))) {
    (await cookies()).set("auth_redirect_next", next, { path: "/", maxAge: 60 * 60, httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" });
  }
  if (!/^\S+@\S+\.\S+$/.test(clean)) return { sent: false, message: "That doesn't look like an email address." };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: clean,
    options: { emailRedirectTo: `${SITE_URL}/auth/callback` },
  });
  if (error) return { sent: false, message: "Couldn't send the link. Try again in a minute." };
  return { sent: true, message: `Check ${clean} for your sign-in link.` };
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
