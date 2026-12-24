import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { readLink } from "@/lib/signin/link";

/** The tap on "Sign in": spends the emailed link, then the usual last steps (auth/callback). */
export async function POST(request: Request) {
  const { origin } = new URL(request.url), form = await request.formData().catch(() => null);
  const failed = () => NextResponse.redirect(new URL("/login?error=auth_failed", origin), 303);
  const link = readLink(form?.get("t"), form?.get("k"));
  if (!link) return failed();
  const { data, error } = await (await createClient()).auth.verifyOtp(link);
  if (error || !data.user) { console.error("[auth/email] refused:", error?.message); return failed(); }
  return NextResponse.redirect(new URL("/auth/callback?signed_in=1", origin), 303);
}

export function GET(request: Request) {
  return NextResponse.redirect(new URL("/", new URL(request.url).origin));
}
