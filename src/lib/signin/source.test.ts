import { describe, it, expect } from "vitest";
import { cleanSource, readSource, sourceName, sourceOf } from "./source";

const of = (url: string, referrer?: string) => { const u = new URL(url, "https://planwithroam.com"); return sourceOf({ path: u.pathname, params: u.searchParams, referrer, host: "planwithroam.com" }); };

describe("where a new person came from", () => {
  it("reads the outreach links", () => {
    expect(["/?from=ig-dm", "/?from=ig-dm-a", "/?from=tiktok-bio", "/?from=email-2", "/?utm_source=instagram", "/?utm_source=TikTok&utm_medium=video"].map((u) => of(u)))
      .toEqual(["instagram-dm", "instagram-dm-a", "tiktok-bio", "email-2", "instagram", "tiktok-video"]);
  });
  it("keeps nothing personal, whatever the link says", () => {
    expect(cleanSource("ig-dm-olivia")).toBe("instagram-dm");
    expect(cleanSource("olivia")).toBe("other");
    for (const v of ["olivia@example.com", "11111111-1111-4111-8111-111111111111", "abcdefab-1111-4111-8111-111111111111", "<script>", "olivia chen", "", null, "constructor-a-b-c"]) expect(cleanSource(v)).toBeNull();
    expect(cleanSource("constructor")).toBe("other");
  });
  it("falls back to the site they were on, never Roam's own or a step of signing in", () => {
    expect(of("/", "https://l.instagram.com/?u=x")).toBe("instagram");
    expect(of("/", "https://www.google.ca/")).toBe("google");
    expect(of("/", "https://www.nytimes.com/2026/travel?reader=olivia")).toBe("nytimes.com");
    expect(of("/?from=ig-dm", "https://www.reddit.com/")).toBe("instagram-dm");
    for (const r of ["https://planwithroam.com/privacy", "https://roam-roan.vercel.app/", "https://accounts.google.com/", "https://x.supabase.co/", "https://checkout.stripe.com/", "not a url"]) expect(of("/", r)).toBeNull();
  });
  it("a shared trip is an invite, and sign-in pages say nothing", () => {
    expect(of("/journey/tok", "https://web.whatsapp.com/")).toBe("invite");
    for (const p of ["/auth/email?t=1", "/auth/callback", "/login", "/api/note", "/oauth/authorize"]) expect(of(p, "https://mail.google.com/")).toBeNull();
  });
  it("a cookie someone has changed is checked again, and what is kept reads as a name", () => {
    expect(["invite", "direct", "instagram-dm-a", "nytimes.com"].map(readSource)).toEqual(["invite", "direct", "instagram-dm-a", "nytimes.com"]);
    for (const v of ["a b", "x".repeat(60), "o@b.com", undefined]) expect(readSource(v)).toBeNull();
    expect(["invite", "direct", "instagram-dm-a", "tiktok", "email-2", "nytimes.com"].map(sourceName)).toEqual(["Trip invite", "Direct", "Instagram DM A", "TikTok", "Email 2", "nytimes.com"]);
  });
});
