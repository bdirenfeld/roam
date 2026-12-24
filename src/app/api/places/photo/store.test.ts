import { describe, it, expect, vi } from "vitest";
import type { createAdminClient } from "@/lib/supabase/admin";
import { PLACES_A_DAY, roomToday } from "./store";

/** The whole app's daily stop on buying photos (23 Dec 2026): one person's allowance does not bound a thousand people. */
const asked: string[] = [];
const admin = (count: number | null, error: { message: string } | null = null) => ({ from: () => ({ select: () => ({ gte: async (_: string, since: string) => { asked.push(since); return { count, error }; } }) }) }) as unknown as ReturnType<typeof createAdminClient>;
const noon = Date.parse("2026-12-24T12:00:00Z"), MIN = 61_000;

describe("roomToday", () => {
  it("buys until the day's places are used up, then stops, and starts again tomorrow", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await roomToday(admin(PLACES_A_DAY - 1), noon)).toBe(true);
    expect(asked).toEqual(["2026-12-24T00:00:00Z"]);
    // Counted once a minute, not once a photo.
    expect(await roomToday(admin(PLACES_A_DAY), noon + 1000)).toBe(true);
    expect(asked).toHaveLength(1);
    expect(await roomToday(admin(PLACES_A_DAY), noon + MIN)).toBe(false);
    expect(await roomToday(admin(0), noon + 86_400_000)).toBe(true);
    expect(asked.at(-1)).toBe("2026-12-25T00:00:00Z");
  });
  it("a count that fails never takes the photos down", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await roomToday(admin(null, { message: "x" }), noon + 3 * 86_400_000)).toBe(true);
  });
});
