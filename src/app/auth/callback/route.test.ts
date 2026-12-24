import { describe, it, expect, vi, beforeEach } from "vitest";

const s = vi.hoisted(() => ({ made: "", cookies: {} as Record<string, string>, invited: null as string | null, kept: [] as unknown[][] }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (k: string) => (s.cookies[k] ? { value: s.cookies[k] } : undefined), delete: () => {} }) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { exchangeCodeForSession: async () => ({ data: { user: { id: "u1", email: "ana@example.com", created_at: s.made } }, error: null }) }, from: () => ({ upsert: async () => ({ error: null }) }) }) }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ from: () => ({ upsert: async (...a: unknown[]) => { s.kept.push(a); return { error: { code: "PGRST205", message: "no table" } }; } }) }) }));
vi.mock("@/lib/invites/claim", async (o) => ({ ...(await o<typeof import("@/lib/invites/claim")>()), claimInvites: async () => s.invited }));
import { GET } from "./route";

const back = () => GET(new Request("https://planwithroam.com/auth/callback?code=c"));
beforeEach(() => { Object.assign(s, { made: new Date().toISOString(), cookies: { roam_from: "instagram-dm" }, invited: null, kept: [] }); });

describe("signing in with Google", () => {
  it("keeps where someone new came from, and lets them in even without the table", async () => {
    expect((await back()).headers.get("location")).toBe("https://planwithroam.com/trips");
    expect(s.kept).toEqual([[{ user_id: "u1", source: "instagram-dm" }, { onConflict: "user_id", ignoreDuplicates: true }]]);
  });
  it("an invite beats the link, whether by email or a shared trip", async () => {
    s.invited = "11111111-1111-4111-8111-111111111111"; await back();
    s.invited = null; s.cookies.auth_redirect_next = "/journey/tok"; await back();
    expect(s.kept.map((k) => (k[0] as { source: string }).source)).toEqual(["invite", "invite"]);
  });
  it("says nothing about an account that was already here", async () => { s.made = "2026-10-01T00:00:00Z"; await back(); expect(s.kept).toEqual([]); });
});
