import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";

const gate = vi.hoisted(() => ({ value: null as unknown }));
const asked = vi.hoisted(() => ({ calls: [] as [string, string, unknown][] }));
const answers = vi.hoisted(() => ({ tokens: { data: [] as unknown[], error: null as unknown }, clients: { data: [] as unknown[] } }));

vi.mock("@/lib/api/guard", () => ({ requireUser: async () => gate.value }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      const q = {
        select: () => q,
        eq: (col: string, v: unknown) => { asked.calls.push([table, col, v]); return q; },
        in: (col: string, v: unknown) => { asked.calls.push([table, col, v]); return Promise.resolve(answers.clients); },
        order: () => q,
        limit: () => Promise.resolve(answers.tokens),
      };
      return q;
    },
  }),
}));

import { GET } from "./route";

beforeEach(() => {
  asked.calls = [];
  gate.value = { user: { id: "user-1" }, supabase: {} };
  answers.tokens = { data: [], error: null };
  answers.clients = { data: [] };
});

describe("GET /api/connect/status", () => {
  it("turns away someone who is not signed in", async () => {
    gate.value = { response: NextResponse.json({ error: "Not signed in" }, { status: 401 }) };
    expect((await GET()).status).toBe(401);
    expect(asked.calls).toEqual([]);
  });

  it("reads only the asker's own records", async () => {
    await GET();
    expect(asked.calls).toEqual([["mcp_tokens", "user_id", "user-1"]]);
  });

  it("says which AI is connected", async () => {
    answers.tokens = { data: [{ kind: "refresh", client_id: "c1", expires_at: "2999-01-01T00:00:00Z", created_at: "2026-12-30T00:00:00Z" }], error: null };
    answers.clients = { data: [{ id: "c1", name: "Muse (typed Client ID)" }] };
    expect(await (await GET()).json()).toEqual({ known: true, connected: true, ever: true, name: "Muse" });
  });

  it("says it does not know when the records cannot be read, rather than 'not connected'", async () => {
    answers.tokens = { data: [], error: { message: "down" } };
    expect(await (await GET()).json()).toEqual({ known: false, connected: false, ever: false, name: null });
  });
});
