import { describe, expect, it, vi } from "vitest";
import { purchaseOf, applyPurchase } from "./purchase";

// A paid Checkout session, turned into what it bought (30 Nov 2026).
const session = (o: Record<string, unknown> = {}) => ({ id: "cs_1", client_reference_id: "u1", payment_status: "paid", metadata: { plan: "year" }, amount_total: 7000, currency: "cad", ...o }) as never;

describe("purchaseOf", () => {
  it("reads the plan from the session", () => {
    expect(purchaseOf(session())).toEqual({ kind: "plan", sessionId: "cs_1", userId: "u1", plan: "year", amount: 7000, currency: "cad" });
    expect(purchaseOf(session({ metadata: { plan: "trip" }, amount_total: 2995 }))).toMatchObject({ plan: "trip", amount: 2995 });
  });
  it("a session from before the new prices is the old unlock", () => {
    expect(purchaseOf(session({ metadata: {} }))).toEqual({ kind: "legacy", userId: "u1" });
  });
  it("unpaid, or nobody to give it to, buys nothing", () => {
    expect(purchaseOf(session({ payment_status: "unpaid" }))).toBeNull();
    expect(purchaseOf(session({ client_reference_id: null }))).toBeNull();
  });
});

describe("applyPurchase", () => {
  it("a plan goes through apply_purchase, which counts the session once", async () => {
    const rpc = vi.fn(async () => ({ error: null }));
    const db = { rpc, from: vi.fn() };
    expect(await applyPurchase(db as never, purchaseOf(session())!)).toBeNull();
    expect(rpc).toHaveBeenCalledWith("apply_purchase", { p_session: "cs_1", p_user: "u1", p_plan: "year", p_amount: 7000, p_currency: "cad" });
  });
  it("the old unlock still sets has_paid", async () => {
    const upsert = vi.fn(async () => ({ error: null }));
    const db = { rpc: vi.fn(), from: () => ({ upsert }) };
    await applyPurchase(db as never, purchaseOf(session({ metadata: {} }))!);
    expect(upsert).toHaveBeenCalledWith({ id: "u1", has_paid: true }, { onConflict: "id" });
  });
});
