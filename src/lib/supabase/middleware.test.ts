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

// A redirect from the page itself came after its loading screen, and React logged error 419 for five people (24 Dec 2026).
describe("a trip's own address in a browser", () => {
  const ID = "e5ecd66f-2fdf-4d29-8956-f97b25a7c963", url = `https://roam.test/trips/${ID}`;
  const open = async (door: () => Promise<string | null>, dest = "document", path = url) => {
    vi.doMock("@/lib/trips/door", async (real) => ({ ...(await real<object>()), tripDoor: door }));
    who.user = { id: "u1" };
    const res = await (await load())(new NextRequest(path, { headers: { "sec-fetch-dest": dest } }));
    vi.doUnmock("@/lib/trips/door");
    return res.headers.get("location");
  };
  it("goes straight to its screen, or to Trips with the reason", async () => {
    expect(await open(async () => `/trips/${ID}/plan`)).toBe(`${url}/plan`);
    expect(await open(async () => "/trips?unshared=1")).toBe("https://roam.test/trips?unshared=1");
  });
  it("is left to the page for taps inside the app, other screens, and a database that didn't answer", async () => {
    expect(await open(async () => "/x", "empty")).toBeNull();
    expect(await open(async () => "/x", "document", `${url}/map`)).toBeNull();
    expect(await open(async () => { throw new Error("down"); })).toBeNull();
  });
});
