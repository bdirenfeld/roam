import { createClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { isNew, recordSource } from "@/lib/signin/recordSource";
import { SOURCE_COOKIE } from "@/lib/signin/source";
import { claimInvites, landingAfterSignIn } from "@/lib/invites/claim";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const error = searchParams.get("error");

  // Read the post-login destination from the cookie set in signInWithGoogle,
  // fall back to /trips if absent.
  const cookieStore = await cookies();
  const next = cookieStore.get("auth_redirect_next")?.value ?? "/trips";
  cookieStore.delete("auth_redirect_next");

  // OAuth provider returned an error (e.g. user denied permission)
  if (error) {
    const loginUrl = new URL("/login", origin);
    loginUrl.searchParams.set("error", "auth_failed");
    return NextResponse.redirect(loginUrl);
  }

  // Google signed them in on our own address (auth/google): the session is already there.
  const signedIn = searchParams.get("signed_in") === "1";
  if (!code && !signedIn) {
    const loginUrl = new URL("/login", origin);
    loginUrl.searchParams.set("error", "no_code");
    return NextResponse.redirect(loginUrl);
  }

  const supabase = await createClient();
  const { data, error: exchangeError } = code
    ? await supabase.auth.exchangeCodeForSession(code)
    : await supabase.auth.getUser();

  if (exchangeError || !data.user) {
    const loginUrl = new URL("/login", origin);
    loginUrl.searchParams.set("error", "auth_failed");
    return NextResponse.redirect(loginUrl);
  }

  // Upsert user profile — safe to call every login, and the reason stored
  // avatars stay fresh: Google rotates the photo URL when someone changes
  // their picture, and the old one starts 404ing. Google returns it under
  // `avatar_url` or `picture` depending on the flow, so read both — taking
  // only the first would blank a perfectly good face on some sign-ins.
  const meta = data.user.user_metadata ?? {};
  const { error: upsertError } = await supabase.from("users").upsert(
    {
      id: data.user.id,
      email: data.user.email!,
      name: (meta.full_name as string | undefined) ?? (meta.name as string | undefined) ?? null,
      avatar_url:
        (meta.avatar_url as string | undefined) ??
        (meta.picture as string | undefined) ??
        null,
    },
    { onConflict: "id" }
  );

  // Upsert failure means the schema isn't set up yet — still let the user in,
  // they'll just see empty data. Logged for debugging.
  if (upsertError) {
    console.error("[auth/callback] users upsert failed:", upsertError.message);
  }

  // Any journey this address was invited to is joined now, however they signed
  // in; with nowhere else to go they land on it (7 Oct 2026, Isha). Best-effort:
  // a failure here never blocks the sign-in.
  let invited: string | null = null;
  try { invited = await claimInvites(createAdminClient(), data.user.id, data.user.email); }
  catch (e) { console.error("[auth/callback] claiming invites failed:", e); }

  // Someone new: where they came from. An emailed link has usually kept it already (lib/signin/link).
  if (isNew(data.user.created_at)) await recordSource(createAdminClient(), data.user.id, cookieStore.get(SOURCE_COOKIE)?.value, !!invited || next.startsWith("/journey/"));

  // landingAfterSignIn also refuses anything but a relative path (no open redirect).
  return NextResponse.redirect(`${origin}${landingAfterSignIn(next, invited)}`);
}
