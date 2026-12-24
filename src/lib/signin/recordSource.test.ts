import { afterEach, describe, expect, it, vi } from "vitest";
import { isNew, recordSource } from "./recordSource";

const NOW = Date.parse("2026-12-24T17:00:00Z");
const db = (error: unknown = null) => { const calls: unknown[][] = []; return { calls, from: (t: string) => ({ upsert: async (...a: unknown[]) => { calls.push([t, ...a]); if (error === "throw") throw new Error("down"); return { error }; } }) }; };
const keep = async (cookie: string | undefined, invited = false, error: unknown = null) => { const d = db(error); await recordSource(d as never, "u1", cookie, invited); return d.calls[0]; };
afterEach(() => { vi.restoreAllMocks(); });

describe("keeping where a new person came from", () => {
  it("first touch wins, and a trip invite beats it", async () => {
    expect(await keep("instagram-dm")).toEqual(["signup_sources", { user_id: "u1", source: "instagram-dm" }, { onConflict: "user_id", ignoreDuplicates: true }]);
    expect(await keep("instagram-dm", true)).toEqual(["signup_sources", { user_id: "u1", source: "invite" }, { onConflict: "user_id", ignoreDuplicates: false }]);
    expect((await keep(undefined))[1]).toEqual({ user_id: "u1", source: "direct" });
    expect((await keep("olivia@example.com"))[1]).toEqual({ user_id: "u1", source: "direct" });
  });
  it("never stops a sign-in, before the table is there or when the database is down", async () => {
    const said = vi.spyOn(console, "error").mockImplementation(() => {});
    await keep("tiktok", false, { code: "PGRST205", message: "no table" });
    expect(said).not.toHaveBeenCalled();
    await keep("tiktok", false, { code: "X", message: "x" }); await keep("tiktok", false, "throw");
    expect(said).toHaveBeenCalledTimes(2);
  });
  it("is only for someone who has just signed up", () => {
    expect([isNew("2026-12-24T16:30:00Z", NOW), isNew("2026-12-20T16:30:00Z", NOW), isNew(undefined, NOW)]).toEqual([true, false, false]);
  });
});
