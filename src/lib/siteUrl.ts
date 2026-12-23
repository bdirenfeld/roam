/** Roam's address (23 Dec 2026), for links it writes itself. */
export const LIVE_SITE = "https://planwithroam.com";
/** Every address the live app answers on. The old one, roam-roan.vercel.app, keeps working for old links, home screens and AI connectors. */
export const LIVE_HOSTS = ["planwithroam.com", "roam-roan.vercel.app"];

/**
 * This copy of the app's own address, for links that come back to it (sign-in).
 *
 * A test version of a branch has its own address (20 Dec 2026, phone-first), so
 * signing in there must return there and not to the live app. That address has
 * to be in Supabase → Auth → Redirect URLs, exactly.
 *
 * The live app has two addresses, and sign-in returns to the one it started on (`host`):
 * the sign-in's cookie belongs to that address, so finishing on the other one fails.
 */
export function siteUrl(env: Record<string, string | undefined> = process.env, host?: string | null): string {
  if (env.VERCEL_ENV === "preview" && env.VERCEL_BRANCH_URL) return `https://${env.VERCEL_BRANCH_URL}`;
  if (host && LIVE_HOSTS.includes(host)) return `https://${host}`;
  return env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
}
