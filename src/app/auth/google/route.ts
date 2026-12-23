import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { GOOGLE_COOKIE, readGoogleReturn } from "@/lib/googleSignIn";

// Google posts the person back here (lib/googleSignIn). The post comes from Google's site, so the
// browser holds back the cookie that says which page they were on; the last steps are done by
// /auth/callback, which the browser opens as an ordinary page.
export async function POST(request: Request) {
  const { origin } = new URL(request.url);
  const failed = () => NextResponse.redirect(new URL("/login?error=auth_failed", origin), 303);

  const store = await cookies();
  const waiting = store.get(GOOGLE_COOKIE)?.value;
  store.set(GOOGLE_COOKIE, "", { path: "/auth/google", maxAge: 0, httpOnly: true, sameSite: "none", secure: true });

  const form = await request.formData().catch(() => null);
  const back = form && readGoogleReturn(form, waiting);
  if (!back) return failed();

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithIdToken({ provider: "google", token: back.token, nonce: back.nonce });
  if (error || !data.user) {
    console.error("[auth/google] sign-in refused:", error?.message);
    return failed();
  }
  return NextResponse.redirect(new URL("/auth/callback?signed_in=1", origin), 303);
}

// A reload, or the back button.
export function GET(request: Request) {
  return NextResponse.redirect(new URL("/", new URL(request.url).origin));
}
