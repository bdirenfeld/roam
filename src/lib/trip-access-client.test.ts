import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * What the app's menus think you are on a trip (20 Dec 2026). Until a co-host could exist, anyone
 * who wasn't the owner was a guest, so a person switched to Can edit still lost Settings and the
 * trip strip.
 */

const db = vi.hoisted(() => ({ user: "me" as string | null, owner: "me", member: null as string | null, readable: true }));
vi.mock("@/lib/supabase/authUser", () => ({ getAuthUser: () => Promise.resolve(db.user ? { id: db.user } : null) }));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    from: (table: string) => {
      const q = {
        select: () => q,
        eq: () => q,
        maybeSingle: () => Promise.resolve({
          data: table === "trips" ? (db.readable ? { user_id: db.owner } : null) : db.member ? { role: db.member } : null,
        }),
      };
      return q;
    },
  }),
}));

import { tripRole, isTripGuest, forgetTripRole } from "./trip-access-client";

beforeEach(() => { forgetTripRole(); Object.assign(db, { user: "me", owner: "me", member: null, readable: true }); });

describe("the menus' view of who you are on a trip", () => {
  it("the owner is the owner", async () => {
    expect(await tripRole("t")).toBe("owner");
    expect(await isTripGuest("t")).toBe(false);
  });

  it("a co-host is not a guest", async () => {
    Object.assign(db, { owner: "brennan", member: "cohost" });
    expect(await tripRole("t")).toBe("cohost");
    expect(await isTripGuest("t")).toBe(false);
  });

  it("a view-only member is a guest, and so is the admin view (no membership row)", async () => {
    Object.assign(db, { owner: "brennan", member: "guest" });
    expect(await isTripGuest("t")).toBe(true);
    forgetTripRole("t");
    Object.assign(db, { member: null });
    expect(await tripRole("t")).toBe("guest");
  });

  it("signed out, or a trip you can't read, is nothing", async () => {
    db.user = null;
    expect(await tripRole("t")).toBe("none");
    forgetTripRole();
    Object.assign(db, { user: "me", readable: false });
    expect(await tripRole("t")).toBe("none");
  });
});
