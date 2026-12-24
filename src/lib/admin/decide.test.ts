import { describe, expect, it } from "vitest";
import { ADMIN_USER_IDS } from "@/lib/adminView";
import { fake, fakeDb, writes } from "@/components/admin/fakeDb";
import { decide } from "./decide";

const A = "11111111-1111-4111-8111-111111111111";
describe("deciding about a person", () => {
  it("never touches the admin's own account", async () => {
    const s = fake();
    expect(await decide(fakeDb(s), ADMIN_USER_IDS[0], "block")).toMatchObject({ status: 404 });
    expect(writes(s)).toEqual([]);
  });
  it("a block ends sign-in and their AI before it is recorded, and a failed one isn't recorded", async () => {
    const s = fake();
    expect(await decide(fakeDb(s), A, "block")).toEqual({ saved: true });
    expect(writes(s).map((w) => [w[0], w[1]])).toEqual([["ban", A], ["delete", "mcp_tokens"], ["upsert", "admin_people"]]);
    const down = fake({ broken: ["auth"] });
    expect(await decide(fakeDb(down), A, "block")).toMatchObject({ status: 503 });
    expect(writes(down)).toEqual([]);
  });
});
