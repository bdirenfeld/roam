import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

// Signed out on a page of the app (29 Nov 2026): the link a connected AI hands its user
// (/trips/<id>) must come back to that trip after sign-in, not the trip list.
const who = vi.hoisted(() => ({ user: null as { id: string } | null }));
vi.mock("@supabase/ssr", () => ({ createServerClient: () => ({}) }));
vi.mock("@/lib/supabase/authUser", () => ({ getAuthUser: async () => who.user }));

async function load() {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
  return (await import("./middleware")).updateSession;
}

describe("signed-out visits to the app", () => {
  beforeEach(() => { who.user = null; });
  it("a trip link opens sign-in on the front door and keeps the trip for after", async () => {
    const res = await (await load())(new NextRequest("https://roam.test/trips/abc-123"));
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("https://roam.test/?signin=1");
    expect(res.cookies.get("auth_redirect_next")?.value).toBe("/trips/abc-123");
  });
  it("signed in, the trip link goes straight through", async () => {
    who.user = { id: "u1" };
    const res = await (await load())(new NextRequest("https://roam.test/trips/abc-123"));
    expect(res.headers.get("location")).toBeNull();
  });
  it("public pages are left alone", async () => {
    const res = await (await load())(new NextRequest("https://roam.test/journey/tok"));
    expect(res.headers.get("location")).toBeNull();
    expect(res.cookies.get("auth_redirect_next")).toBeUndefined();
  });
});
