import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

const s = vi.hoisted(() => ({ ran: 0, fail: false }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/admin/autopilot", () => ({ runAutopilot: async () => { s.ran++; if (s.fail) throw new Error("down"); return { on: true, sent: { Plan: 2 }, failed: [] }; } }));
import { GET } from "./route";

const call = (auth?: string) => GET(new Request("http://x/api/cron/autopilot", { headers: auth ? { authorization: auth } : {} }) as never);
beforeEach(() => { Object.assign(s, { ran: 0, fail: false }); vi.spyOn(console, "error").mockImplementation(() => {}); vi.spyOn(console, "log").mockImplementation(() => {}); });
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("the daily autopilot run", () => {
  it("answers only the secret, and nobody when there isn't one", async () => {
    vi.stubEnv("CRON_SECRET", undefined);
    for (const a of [undefined, "Bearer ", "Bearer undefined"]) expect((await call(a)).status).toBe(404);
    vi.stubEnv("CRON_SECRET", "abc");
    for (const a of [undefined, "abc", "Bearer abd", "Bearer abcd"]) expect((await call(a)).status).toBe(404);
    expect(s.ran).toBe(0);
    const ok = await call("Bearer abc");
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ on: true, sent: { Plan: 2 }, failed: [] });
  });
  it("says so when it couldn't run", async () => { vi.stubEnv("CRON_SECRET", "abc"); s.fail = true; expect((await call("Bearer abc")).status).toBe(503); });
  it("is on the schedule once a day, and past the sign-in check", () => {
    const crons = JSON.parse(readFileSync("vercel.json", "utf8")).crons as { path: string; schedule: string }[];
    expect(crons.find((c) => c.path === "/api/cron/autopilot")?.schedule).toBe("0 14 * * *");
    expect(readFileSync("src/lib/supabase/middleware.ts", "utf8")).toMatch(/publicPaths = \[[^\]]*'\/api\/cron\/'/);
  });
});
