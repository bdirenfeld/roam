import { describe, it, expect } from "vitest";
import { createHash } from "crypto";
import { pkceOk, redirectOk, hashToken, randomToken, serverMetadata, resourceMetadata } from "./oauth";

describe("the connector's sign-in helpers (28 Nov 2026)", () => {
  it("PKCE: only the verifier that hashes to the challenge passes", () => {
    const v = randomToken(40);
    const ch = createHash("sha256").update(v).digest("base64url");
    expect(pkceOk(v, ch)).toBe(true);
    expect(pkceOk(v + "x", ch)).toBe(false);
    expect(pkceOk(null, ch)).toBe(false);
    expect(pkceOk("short", createHash("sha256").update("short").digest("base64url"))).toBe(false);
  });
  it("redirects: https anywhere (Claude's callback), http only on this computer", () => {
    expect(redirectOk("https://claude.ai/api/mcp/auth_callback")).toBe(true);
    expect(redirectOk("http://localhost:6274/oauth/callback")).toBe(true);
    expect(redirectOk("http://evil.example/cb")).toBe(false);
    expect(redirectOk("javascript:alert(1)")).toBe(false);
    expect(redirectOk("com.meta.muse:/oauth/callback")).toBe(true);
    expect(redirectOk("data:text/html,x")).toBe(false);
    expect(redirectOk("https://claude.ai/cb#frag")).toBe(false);
  });
  it("stores hashes, not tokens", () => {
    const t = randomToken();
    expect(hashToken(t)).toHaveLength(64);
    expect(hashToken(t)).not.toContain(t);
  });
  it("metadata points Claude at the right endpoints", () => {
    const m = serverMetadata("https://roam-roan.vercel.app");
    expect(m.authorization_endpoint).toBe("https://roam-roan.vercel.app/oauth/authorize");
    expect(m.code_challenge_methods_supported).toEqual(["S256"]);
    // The whole site (5 Dec 2026): a prefix of both the bare address Muse's chat fills in and /api/mcp.
    const res = resourceMetadata("https://roam-roan.vercel.app").resource;
    expect(res).toBe("https://roam-roan.vercel.app/");
    for (const typed of ["https://roam-roan.vercel.app/", "https://roam-roan.vercel.app/api/mcp"]) expect(typed.startsWith(res)).toBe(true);
  });
});

describe("a client made by hand for Muse (28 Nov 2026: Muse asks for a Client ID)", () => {
  it("with no address yet it takes any https one (the first Allow locks it); after that only its own", async () => {
    const { redirectAllowed } = await import("./oauth");
    expect(redirectAllowed({ redirect_uris: [] }, "https://muse.meta.com/oauth/callback")).toBe(true);
    expect(redirectAllowed({ redirect_uris: [] }, "http://localhost:3000/cb")).toBe(false);
    expect(redirectAllowed({ redirect_uris: ["https://muse.meta.com/oauth/callback"] }, "https://evil.example/cb")).toBe(false);
    expect(redirectAllowed({ redirect_uris: ["https://muse.meta.com/oauth/callback"] }, "https://muse.meta.com/oauth/callback")).toBe(true);
  });
  it("reads a client id sent in a Basic header", async () => {
    const { basicClientId } = await import("./oauth");
    expect(basicClientId(`Basic ${Buffer.from("roam_muse:").toString("base64")}`)).toBe("roam_muse");
    expect(basicClientId(`Basic ${Buffer.from("roam_muse:secret").toString("base64")}`)).toBe("roam_muse");
    expect(basicClientId("Bearer x")).toBeNull();
  });
});
