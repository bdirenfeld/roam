import { beforeEach, describe, expect, it, vi } from "vitest";
import { ADMIN_USER_IDS } from "@/lib/adminView";
import { fake, fakeDb } from "@/components/admin/fakeDb";
import { snap } from "@/components/admin/fixture";

const s = vi.hoisted(() => ({ user: "", db: null as unknown }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => s.db }));
vi.mock("@/lib/mcp/store", () => ({ tokenOwner: async () => (s.user ? { userId: s.user, clientId: "c" } : null) }));
import { POST } from "./route";
import { NextRequest } from "next/server";

const THEM = "11111111-1111-4111-8111-111111111111";
const rpc = async (method: string, params: object = {}) => (await POST(new NextRequest("http://x/api/mcp", { method: "POST", headers: { authorization: "Bearer t" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }))).json();
const f = fake({ snapshot: snap([]) });
beforeEach(() => { s.db = fakeDb(f); f.log = []; });

describe("the connector, as the owner and as anyone else (24 Dec 2026)", () => {
  it("lists the admin tools, and says they exist, for the owner's token only", async () => {
    const tools = async () => ((await rpc("tools/list")).result.tools as { name: string }[]).filter((t) => t.name.startsWith("admin_")).length;
    s.user = ADMIN_USER_IDS[0]; expect(await tools()).toBe(11);
    expect((await rpc("initialize")).result.instructions).toContain("admin_today");
    s.user = THEM; expect(await tools()).toBe(0);
    expect((await rpc("initialize")).result.instructions).not.toContain("admin_");
  });
  it("runs one for the owner; for anyone else it doesn't exist and no admin data is read", async () => {
    s.user = ADMIN_USER_IDS[0];
    expect((await rpc("tools/call", { name: "admin_today", arguments: {} })).result.isError).toBe(false);
    expect(f.log).toContainEqual(["rpc", "admin_snapshot"]);
    f.log = []; s.user = THEM;
    const r = (await rpc("tools/call", { name: "admin_today", arguments: {} })).result;
    expect(r).toMatchObject({ isError: true, content: [{ text: "Unknown tool admin_today" }] });
    expect(f.log).toEqual([]);
  });
  it("answers nobody without a token", async () => { s.user = ""; expect((await rpc("tools/list")).error).toBe("unauthorized"); });
});
