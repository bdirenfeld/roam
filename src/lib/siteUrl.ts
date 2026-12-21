/**
 * This copy of the app's own address, for links that come back to it (sign-in).
 *
 * A test version of a branch has its own address (20 Dec 2026, phone-first), so
 * signing in there must return there and not to the live app. That address has
 * to be in Supabase → Auth → Redirect URLs, exactly.
 */
export function siteUrl(env: Record<string, string | undefined> = process.env): string {
  if (env.VERCEL_ENV === "preview" && env.VERCEL_BRANCH_URL) return `https://${env.VERCEL_BRANCH_URL}`;
  return env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
}
