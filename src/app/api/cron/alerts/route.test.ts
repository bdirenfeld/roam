import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

const s = vi.hoisted(() => ({ ran: 0, fail: false }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/alerts/run", () => ({ checkAdvisories: async () => { s.ran++; if (s.fail) throw new Error("no table"); return { read: ["ca"], missed: [], added: 0, over: 0 }; } }));
import { GET } from "./route";

const call = (auth?: string) => GET(new Request("http://x/api/cron/alerts", { headers: auth ? { authorization: auth } : {} }) as never);
beforeEach(() => { Object.assign(s, { ran: 0, fail: false }); vi.spyOn(console, "error").mockImplementation(() => {}); vi.spyOn(console, "log").mockImplementation(() => {}); });
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("the daily cron", () => {
  it("answers only the secret, and nobody when there isn't one", async () => {
    vi.stubEnv("CRON_SECRET", undefined);
    for (const a of [undefined, "Bearer ", "Bearer undefined"]) expect((await call(a)).status).toBe(404);
    vi.stubEnv("CRON_SECRET", "abc");
    for (const a of [undefined, "abc", "Bearer abd", "Bearer abcd"]) expect((await call(a)).status).toBe(404);
    expect(s.ran).toBe(0);
    expect((await call("Bearer abc")).status).toBe(200);
  });
  it("without the tables it says so and carries on", async () => { vi.stubEnv("CRON_SECRET", "abc"); s.fail = true; expect((await call("Bearer abc")).status).toBe(503); });
  it("is on the schedule, and past the sign-in check", () => {
    expect(JSON.parse(readFileSync("vercel.json", "utf8")).crons.map((c: { path: string }) => c.path)).toContain("/api/cron/alerts");
    expect(readFileSync("src/lib/supabase/middleware.ts", "utf8")).toMatch(/publicPaths = \[[^\]]*'\/api\/cron\/'/);
  });
});
