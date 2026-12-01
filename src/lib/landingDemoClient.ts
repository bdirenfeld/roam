// The public sample never constructs a real Supabase client or reads cookies.
// Its adapter fills this object before mounting the native app components.
const demoClient: Record<string, unknown> = {
  auth: { getSession: async () => ({ data: { session: null }, error: null }) },
};
export function isLandingDemoPath(path: string) {
  return path === '/demo' || path.startsWith('/demo/') || /^\/trips\/landing-(?:sample|practice|italy|cruise|japan)(?:\/|$)/.test(path);
}
export function getLandingDemoClient() { return demoClient; }

// The example trips' sharing (1 Dec 2026): Settings reads it from the server, which the demo never calls,
// so the demo hands each example its link and guests here.
type DemoShare = { shareAvailable: boolean; shareToken: string | null; guests: { userId: string; name: string | null; email: string | null; avatarUrl: string | null }[]; invites: { email: string; sentAt: string; acceptedAt: string | null }[] };
let demoShare: ((tripId: string) => DemoShare | undefined) | null = null;
export function setLandingDemoShare(fn: (tripId: string) => DemoShare | undefined) { demoShare = fn; }
/** On a demo page, the example's sharing; elsewhere nothing, and Settings asks the server as usual. */
export function landingDemoShare(tripId: string): DemoShare | undefined {
  if (typeof window === 'undefined' || !isLandingDemoPath(window.location.pathname)) return undefined;
  return demoShare?.(tripId);
}
