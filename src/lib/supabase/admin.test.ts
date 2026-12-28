import { afterEach, describe, expect, it, vi } from "vitest";
import { createAdminClient } from "./admin";

describe("the service client never reads a saved copy (28 Dec 2026)", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

  it("asks the database with cache: no-store, with and without its own headers", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "k");
    const seen: (RequestInit | undefined)[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: unknown, init?: RequestInit) => { seen.push(init); return new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } }); }));
    await createAdminClient().from("admin_messages").select("user_id");
    await createAdminClient({ "x-roam-source": "connector" }).rpc("admin_snapshot");
    expect(seen.length).toBe(2);
    expect(seen.every((i) => i?.cache === "no-store")).toBe(true);
    // Its own headers still ride along.
    expect(new Headers(seen[1]?.headers).get("x-roam-source")).toBe("connector");
  });
});
