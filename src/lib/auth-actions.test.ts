// Signing out (23 Dec 2026): on this device, not on every one of them.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ signOut: vi.fn(async () => ({ error: null })), redirect: vi.fn(), otp: vi.fn(async () => ({ error: null })), link: vi.fn() }));
vi.mock("@/lib/signin/link", () => ({ sendSignInLink: h.link }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { signOut: h.signOut, signInWithOtp: h.otp } }) }));
vi.mock("next/navigation", () => ({ redirect: h.redirect }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (k: string) => (k === "roam_from" ? { value: "instagram-dm" } : undefined) }), headers: async () => new Headers() }));

import { signInWithEmail, signOut } from "./auth-actions";

it("signs out this device only, then shows sign-in", async () => {
  await signOut();
  expect(h.signOut).toHaveBeenCalledWith({ scope: "local" });
  expect(h.redirect).toHaveBeenCalledWith("/login");
});

describe("a sign-in link by email", () => {
  const ask = async (how: string) => { h.link.mockResolvedValue(how); return signInWithEmail(" Ana@Example.com "); };
  beforeEach(() => { vi.stubEnv("RESEND_API_KEY", "k"); h.otp.mockClear(); });
  afterEach(() => vi.unstubAllEnvs());
  it("goes out from Roam, and Supabase's two an hour is never touched", async () => {
    expect(await ask("sent")).toEqual({ sent: true, message: "Check ana@example.com for your sign-in link." });
    // Sent along, because the link may open in a browser that never saw the outreach link.
    expect(h.link.mock.calls[0][1]).toMatchObject({ email: "ana@example.com", source: "instagram-dm" });
    expect((await ask("wait")).sent).toBe(false);
    expect(h.otp).not.toHaveBeenCalled();
  });
  it("still tries Supabase when Roam's own couldn't go", async () => {
    expect((await ask("failed")).sent).toBe(true);
    expect(h.otp).toHaveBeenCalledTimes(1);
  });
});
