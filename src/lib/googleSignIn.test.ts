import { createHash } from "crypto";
import { describe, expect, it } from "vitest";
import { directGoogleHost, GOOGLE_CLIENT_ID, readGoogleReturn, startGoogle } from "./googleSignIn";

const form = (o: Record<string, string>) => ({ get: (k: string) => o[k] ?? null });

describe("Google sign-in on Roam's own address", () => {
  it("only on the live addresses; a test version, localhost or a stranger's host goes the old way", () => {
    expect(["planwithroam.com", "roam-roan.vercel.app"].map(directGoogleHost)).toEqual([true, true]);
    expect(["localhost:3000", "roam-git-x.vercel.app", "evil.example", "", null, undefined].some(directGoogleHost)).toBe(false);
  });

  it("sends the person to Google and back to the address they are on, never through Supabase", () => {
    const { url, cookie } = startGoogle("planwithroam.com", "st", "no");
    const u = new URL(url), q = u.searchParams;
    expect(u.origin + u.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(q.get("redirect_uri")).toBe("https://planwithroam.com/auth/google");
    expect(q.get("client_id")).toBe(GOOGLE_CLIENT_ID);
    expect([q.get("response_type"), q.get("response_mode"), q.get("state")]).toEqual(["id_token", "form_post", "st"]);
    expect(q.get("nonce")).toBe(createHash("sha256").update("no").digest("hex"));
    expect(url).not.toContain("supabase");
    expect(cookie).toBe("st.no");
  });

  it("each start is its own", () => {
    expect(startGoogle("planwithroam.com").cookie).not.toBe(startGoogle("planwithroam.com").cookie);
  });

  it("takes the answer only when it belongs to this browser's sign-in", () => {
    const good = form({ id_token: "tok", state: "st" });
    expect(readGoogleReturn(good, "st.no")).toEqual({ token: "tok", nonce: "no" });
    for (const cookie of [null, "", "st", "other.no", "st.no.x", ".no"]) expect(readGoogleReturn(good, cookie)).toBeNull();
    expect(readGoogleReturn(form({ state: "st" }), "st.no")).toBeNull();
    expect(readGoogleReturn(form({ id_token: "tok" }), "st.no")).toBeNull();
  });
});
