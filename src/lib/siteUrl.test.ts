import { describe, it, expect } from "vitest";
import { siteUrl } from "./siteUrl";

describe("where sign-in returns to", () => {
  const LIVE = "https://roam-roan.vercel.app";
  it("the live app returns to the live address", () => {
    expect(siteUrl({ NEXT_PUBLIC_SITE_URL: LIVE, VERCEL_ENV: "production", VERCEL_BRANCH_URL: "roam-git-main.vercel.app" })).toBe(LIVE);
  });
  it("a branch's test version returns to itself, even with the live address set", () => {
    expect(siteUrl({ NEXT_PUBLIC_SITE_URL: LIVE, VERCEL_ENV: "preview", VERCEL_BRANCH_URL: "roam-git-x.vercel.app" })).toBe("https://roam-git-x.vercel.app");
  });
  it("each live address signs in on itself; an unknown host never decides where sign-in goes", () => {
    const env = { NEXT_PUBLIC_SITE_URL: LIVE, VERCEL_ENV: "production" };
    expect(siteUrl(env, "planwithroam.com")).toBe("https://planwithroam.com");
    expect(siteUrl(env, "roam-roan.vercel.app")).toBe(LIVE);
    expect(siteUrl(env, "evil.example")).toBe(LIVE);
    expect(siteUrl({ ...env, VERCEL_ENV: "preview", VERCEL_BRANCH_URL: "roam-git-x.vercel.app" }, "planwithroam.com")).toBe("https://roam-git-x.vercel.app");
  });
  it("a computer without either uses localhost", () => { expect(siteUrl({})).toBe("http://localhost:3000"); });
});
