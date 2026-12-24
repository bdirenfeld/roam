"use server";

import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import { siteUrl } from "@/lib/siteUrl";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendSignInLink } from "@/lib/signin/link";
import { SOURCE_COOKIE } from "@/lib/signin/source";
import { directGoogleHost, GOOGLE_COOKIE, startGoogle } from "@/lib/googleSignIn";

// The live address, a branch's own test address, or localhost (lib/siteUrl).
const returnTo = async () => `${siteUrl({
  NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
  VERCEL_ENV: process.env.VERCEL_ENV,
  VERCEL_BRANCH_URL: process.env.VERCEL_BRANCH_URL,
}, (await headers()).get("host"))}/auth/callback`;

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

  // The live addresses go straight to Google and back (lib/googleSignIn). The cookie has to come
  // along on Google's post, so it is the one cookie here that is not "lax".
  const host = (await headers()).get("host");
  if (process.env.VERCEL_ENV !== "preview" && directGoogleHost(host)) {
    const { url, cookie } = startGoogle(host);
    (await cookies()).set(GOOGLE_COOKIE, cookie, { path: "/auth/google", maxAge: 60 * 10, httpOnly: true, sameSite: "none", secure: true });
    redirect(url);
  }

  // Clean URL with no query params — add exactly this to Supabase → Auth → Redirect URLs:
  // https://planwithroam.com/auth/callback and https://roam-roan.vercel.app/auth/callback
  const redirectTo = await returnTo();

  const supabase = await createClient();
  const { data } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo },
  });

  if (data.url) {
    redirect(data.url);
  }
}

/**
 * Sign in by email, for anyone without a Google account (scale audit, Sept 2026): Roam sends the link
 * through Resend (lib/signin/link, 24 Dec 2026) and it finishes on the same /auth/callback as Google.
 * Supabase's own sender, 2 an hour for everyone, is only the fallback. Returns a message, never throws.
 */
export async function signInWithEmail(email: string, next?: string): Promise<{ sent: boolean; message: string }> {
  const clean = email.trim().toLowerCase();
  // Like Google: the page they were on comes back after the link (7 Oct 2026).
  // An hour, because people open the email later than an OAuth round-trip.
  if (next && next.startsWith("/") && !next.startsWith("//") && !(await connectorPending(next))) {
    (await cookies()).set("auth_redirect_next", next, { path: "/", maxAge: 60 * 60, httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" });
  }
  if (!/^\S+@\S+\.\S+$/.test(clean)) return { sent: false, message: "That doesn't look like an email address." };
  const sent = { sent: true, message: `Check ${clean} for your sign-in link.` };
  const key = process.env.RESEND_API_KEY;
  if (key) {
    const ip = ((await headers()).get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
    const how = await sendSignInLink(createAdminClient(), { email: clean, ip, origin: (await returnTo()).replace(/\/auth\/callback$/, ""), key, source: (await cookies()).get(SOURCE_COOKIE)?.value ?? null });
    if (how === "sent") return sent;
    if (how === "wait") return { sent: false, message: "Too many links asked for. Try again in an hour." };
  }
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: clean,
    options: { emailRedirectTo: await returnTo() },
  });
  if (error) return { sent: false, message: "Couldn't send the link. Try again in a minute." };
  return sent;
}

export async function signOut() {
  const supabase = await createClient();
  // This device only (23 Dec 2026). Supabase's default ends every session, so signing out on the phone
  // logged the computer out too, and its saved trips went with it.
  await supabase.auth.signOut({ scope: "local" });
  redirect("/login");
}
