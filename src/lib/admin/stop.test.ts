import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fake, fakeDb, writes } from "@/components/admin/fakeDb";
import { stopAllowed, stopEmails, stopKey, stopLink, stoppedEmails } from "./stop";

const A = "11111111-1111-4111-8111-111111111111", B = "33333333-3333-4333-8333-333333333333";
beforeEach(() => vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "secret"));
afterEach(() => vi.unstubAllEnvs());

describe("the link that stops emails", () => {
  it("is signed for one person, and opens only for them", () => {
    const link = new URL(stopLink(A)!);
    expect(link.origin + link.pathname).toBe("https://planwithroam.com/stop");
    expect(stopAllowed(link.searchParams.get("u"), link.searchParams.get("k"))).toBe(true);
    expect(stopAllowed(B, link.searchParams.get("k"))).toBe(false);
    expect(stopAllowed(A, stopKey(A)!.slice(1) + "0")).toBe(false);
    for (const bad of [undefined, "", "x", 5]) expect(stopAllowed(A, bad)).toBe(false);
    expect(stopAllowed("not-an-id", stopKey(A))).toBe(false);
  });
  it("changes with the key, and there is none without one", () => {
    const first = stopKey(A);
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "other");
    expect(stopKey(A)).not.toBe(first);
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    expect(stopLink(A)).toBeNull();
    expect(stopAllowed(A, first)).toBe(false);
  });
});

describe("who asked for no emails", () => {
  it("is kept on the person, and read back", async () => {
    const s = fake();
    expect(await stopEmails(fakeDb(s), A)).toBe(true);
    expect(writes(s)[0]).toMatchObject(["upsert", "admin_people", { user_id: A }]);
    expect(Array.from((await stoppedEmails(fakeDb(s)))!.keys())).toEqual([A]);
    expect((await stoppedEmails(fakeDb(s), [B]))!.size).toBe(0);
  });
  it("says when it couldn't save, and is unsure when it can't read", async () => {
    const s = fake({ broken: ["admin_people"] });
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await stopEmails(fakeDb(s), A)).toBe(false);
    expect(await stoppedEmails(fakeDb(s))).toBeNull();
    vi.restoreAllMocks();
  });
});
