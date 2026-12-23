/** Google's answer: the right one signs in and goes on to the callback; anything else goes to sign-in. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ cookie: "st.no" as string | undefined, sets: [] as unknown[][], signIn: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => (h.cookie ? { value: h.cookie } : undefined), set: (...a: unknown[]) => { h.sets.push(a); } }) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { signInWithIdToken: h.signIn } }) }));

import { GET, POST } from "./route";

const post = (fields: Record<string, string>) => POST(new Request("https://planwithroam.com/auth/google", { method: "POST", body: new URLSearchParams(fields) }));

beforeEach(() => { h.cookie = "st.no"; h.sets = []; h.signIn.mockReset().mockResolvedValue({ data: { user: { id: "u" } }, error: null }); });

describe("/auth/google", () => {
  it("signs in with Google's token and carries on, on the same address", async () => {
    const res = await post({ id_token: "tok", state: "st" });
    expect(h.signIn).toHaveBeenCalledWith({ provider: "google", token: "tok", nonce: "no" });
    expect([res.status, res.headers.get("location")]).toEqual([303, "https://planwithroam.com/auth/callback?signed_in=1"]);
    expect(h.sets[0][0]).toBe("google_signin"); // used once
  });
  it("someone else's answer, a cancelled sign-in, or none waiting: back to sign-in, nothing tried", async () => {
    const bad = [await post({ id_token: "tok", state: "other" }), await post({ error: "access_denied", state: "st" })];
    h.cookie = undefined;
    bad.push(await post({ id_token: "tok", state: "st" }));
    expect(bad.map((r) => r.headers.get("location"))).toEqual(Array(3).fill("https://planwithroam.com/login?error=auth_failed"));
    expect(h.signIn).not.toHaveBeenCalled();
  });
  it("a token Supabase refuses goes back to sign-in", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    h.signIn.mockResolvedValue({ data: { user: null }, error: { message: "bad" } });
    expect((await post({ id_token: "tok", state: "st" })).headers.get("location")).toContain("/login?error=auth_failed");
  });
  it("opened as a page, it goes home", () => {
    expect(GET(new Request("https://planwithroam.com/auth/google")).headers.get("location")).toBe("https://planwithroam.com/");
  });
});
