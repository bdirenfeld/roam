import { describe, it, expect, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

vi.mock("@/lib/supabase/middleware", () => ({ updateSession: async (r: NextRequest) => (r.nextUrl.pathname.startsWith("/trips") ? NextResponse.redirect(new URL("/?signin=1", r.url)) : NextResponse.next()) }));
import { middleware } from "./middleware";

const visit = async (path: string, headers: Record<string, string> = {}, method = "GET") => (await middleware(new NextRequest(`https://planwithroam.com${path}`, { method, headers: { host: "planwithroam.com", ...headers } }))).cookies.get("roam_from");

describe("remembering the link that brought someone", () => {
  it("on the first page, whichever it is, for 30 days, out of reach of scripts", async () => {
    expect(await visit("/?from=ig-dm")).toMatchObject({ value: "instagram-dm", httpOnly: true, sameSite: "lax", path: "/", maxAge: 30 * 86400 });
    for (const p of ["/welcome?from=tiktok", "/demo?from=tiktok", "/trips/new?from=tiktok"]) expect((await visit(p))?.value, p).toBe("tiktok");
    expect((await visit("/journey/tok"))?.value).toBe("invite");
  });
  it("first touch wins, and someone signed in is left alone", async () => {
    expect(await visit("/?from=tiktok", { cookie: "roam_from=instagram-dm" })).toBeUndefined();
    expect(await visit("/?from=tiktok", { cookie: "sb-abc-auth-token.0=x" })).toBeUndefined();
  });
  it("sets nothing when there is nothing to remember, or it isn't a page", async () => {
    expect(await visit("/")).toBeUndefined();
    expect(await visit("/?from=ig-dm", { "sec-fetch-dest": "empty" })).toBeUndefined();
    expect(await visit("/?from=ig-dm", {}, "POST")).toBeUndefined();
  });
});
