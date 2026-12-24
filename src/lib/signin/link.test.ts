import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LIMITS, readLink, sendSignInLink, signInMail } from "./link";

const TOKEN = "a".repeat(56), NOW = new Date("2026-12-24T17:00:00Z");
let store: Map<string, { n: number }>, posts: { to: string[]; html: string; text: string }[], ok: boolean, type: string, broken: boolean, kept: unknown[];
const db = () => ({
  from: (t: string) => t === "signup_sources" ? { upsert: async (v: unknown) => { kept.push(v); return { error: null }; } } : ({
    select: () => ({ in: async (_: string, keys: string[]) => (broken ? { data: null, error: { message: "down" } } : { data: keys.filter((k) => store.has(k)).map((key) => ({ key, results: store.get(key) })), error: null }) }),
    upsert: async (rows: { key: string; results: { n: number } }[]) => { rows.forEach((r) => store.set(r.key, r.results)); return { error: null }; },
  }),
  auth: { admin: { generateLink: async () => (type ? { data: { properties: { hashed_token: TOKEN, verification_type: type }, user: { id: "u1" } }, error: null } : { data: { properties: null }, error: { message: "no" } }) } },
}) as unknown as Parameters<typeof sendSignInLink>[0];
const ask = (email = "ana@example.com", ip = "1.1.1.1", now = NOW) => sendSignInLink(db(), { email, ip, origin: "https://planwithroam.com", key: "k", from: "Roam <hi@planwithroam.com>", now });
beforeEach(() => { store = new Map(); posts = []; ok = true; type = "magiclink"; broken = false; kept = []; vi.stubGlobal("fetch", async (_: string, o: { body: string }) => { posts.push(JSON.parse(o.body)); return new Response("{}", { status: ok ? 200 : 422 }); }); vi.spyOn(console, "error").mockImplementation(() => {}); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("sign-in links Roam sends itself", () => {
  it("reach the address that asked, and open Roam's own page", async () => {
    expect(await ask()).toBe("sent");
    expect(posts).toHaveLength(1);
    expect(posts[0].to).toEqual(["ana@example.com"]);
    expect(posts[0].text).toContain(`https://planwithroam.com/auth/email?t=${TOKEN}&k=magiclink`);
    type = "signup"; await ask("new@example.com"); expect(posts[1].text).toContain("k=signup");
  });
  it("ten people in an hour all get one, which Supabase's two an hour never allowed", async () => {
    for (let i = 0; i < 10; i++) expect(await ask(`p${i}@example.com`, `1.1.1.${i}`)).toBe("sent");
  });
  it("stop at too many to one address or from one place, and start again the next hour", async () => {
    for (let i = 0; i < LIMITS.to; i++) expect(await ask("ana@example.com", `2.2.2.${i}`)).toBe("sent");
    expect(await ask("ana@example.com", "9.9.9.9")).toBe("wait");
    expect(await ask("ana@example.com", "9.9.9.9", new Date("2026-12-24T18:00:00Z"))).toBe("sent");
    for (let i = 0; i < LIMITS.by; i++) await ask(`x${i}@example.com`, "3.3.3.3");
    expect(await ask("last@example.com", "3.3.3.3")).toBe("wait");
    expect(await ask("last@example.com", "4.4.4.4")).toBe("sent");
    expect(Array.from(store.keys()).join()).not.toMatch(/example\.com|3\.3\.3\.3/);
  });
  it("keeps where someone new came from as they ask, so the link can open in any browser", async () => {
    const from = (source: string | null, email: string) => sendSignInLink(db(), { email, ip: "5.5.5.5", origin: "https://planwithroam.com", key: "k", now: NOW, source });
    await from("instagram-dm", "old@example.com"); expect(kept).toEqual([]);
    type = "signup"; await from("instagram-dm", "new@example.com"); await from(null, "plain@example.com");
    expect(kept).toEqual([{ user_id: "u1", source: "instagram-dm" }, { user_id: "u1", source: "direct" }]);
  });
  it("never says sent when nothing went", async () => {
    ok = false; expect(await ask()).toBe("failed");
    ok = true; type = ""; expect(await ask()).toBe("failed");
    type = "magiclink"; broken = true; expect(await ask()).toBe("failed");
    expect(posts).toHaveLength(1);
  });
  it("a rush waits its turn: 200 people at once all get their link when the sender turns half away", async () => {
    vi.useFakeTimers({ now: NOW });
    let second = 0, inSecond = 0, turned = 0;
    vi.stubGlobal("fetch", async () => { const at = Math.floor(Date.now() / 1000); if (at !== second) { second = at; inSecond = 0; } if (++inSecond > 100) { turned++; return new Response("{}", { status: 429 }); } return new Response("{}", { status: 200 }); });
    const all = Promise.all(Array.from({ length: 200 }, (_, i) => ask(`r${i}@example.com`, `5.5.${i}.1`)));
    await vi.runAllTimersAsync();
    expect(new Set(await all)).toEqual(new Set(["sent"]));
    expect(turned).toBeGreaterThan(0);
    vi.useRealTimers();
  });
  it("only one of ours opens", () => {
    expect(readLink(TOKEN, "magiclink")).toEqual({ token_hash: TOKEN, type: "magiclink" });
    for (const [t, k] of [[undefined, "magiclink"], ["x", "signup"], [TOKEN, "recovery"], ["<script>".repeat(5), "signup"]]) expect(readLink(t, k)).toBeNull();
    expect(signInMail("a@b.co", "https://x/?t=1&k=2").html).toContain("?t=1&amp;k=2");
  });
});
