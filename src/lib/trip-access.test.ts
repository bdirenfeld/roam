import { describe, it, expect, vi } from "vitest";
vi.mock("@/lib/adminView", () => ({ isAdmin: () => false }));
import { getTripAccess, canEditPlan } from "./trip-access";

// A client whose trips row is owned by `owner` and whose membership row (if any) has `role`.
function db(owner: string, role: string | null) {
  return {
    from: (table: string) => ({
      select: () => {
        const q = {
          eq: () => q,
          maybeSingle: () => Promise.resolve({ data: table === "trips" ? { user_id: owner } : role ? { user_id: "me", role } : null }),
        };
        return q;
      },
    }),
  } as never;
}

describe("who may change the plan (20 Dec 2026: the Can edit switch)", () => {
  it("a member switched to Can edit is a cohost and may edit; a guest may not", async () => {
    expect(await getTripAccess(db("owner", "cohost"), "t", "me")).toBe("cohost");
    expect(await getTripAccess(db("owner", "guest"), "t", "me")).toBe("guest");
    expect(await getTripAccess(db("me", null), "t", "me")).toBe("owner");
    expect(canEditPlan("cohost")).toBe(true);
    expect(canEditPlan("owner")).toBe(true);
    expect(canEditPlan("guest")).toBe(false);
    expect(canEditPlan("none")).toBe(false);
  });
});
