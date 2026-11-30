import type Stripe from "stripe";
import { isPlan, type Plan } from "@/lib/paywall/allowance";

/**
 * A paid Checkout session, turned into what it bought (30 Nov 2026). The plan rides on the session's
 * metadata, set by /checkout. A session from before the new prices has no plan: it was the old C$5
 * unlock, so it still means unlimited.
 */
export function purchaseOf(session: Pick<Stripe.Checkout.Session, "id" | "client_reference_id" | "payment_status" | "metadata" | "amount_total" | "currency">):
  | { kind: "plan"; sessionId: string; userId: string; plan: Plan; amount: number | null; currency: string | null }
  | { kind: "legacy"; userId: string }
  | null {
  const userId = session.client_reference_id;
  if (!userId || session.payment_status !== "paid") return null;
  const plan = session.metadata?.plan;
  if (isPlan(plan)) return { kind: "plan", sessionId: session.id, userId, plan, amount: session.amount_total ?? null, currency: session.currency ?? null };
  return { kind: "legacy", userId };
}

type Db = { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ error: { message: string } | null }>; from: (t: string) => { upsert: (v: Record<string, unknown>, o: { onConflict: string }) => PromiseLike<{ error: { message: string } | null }> } };

/** Count it once (apply_purchase records the session), whether the webhook or the success page gets there first. */
export async function applyPurchase(db: Db, p: NonNullable<ReturnType<typeof purchaseOf>>): Promise<string | null> {
  if (p.kind === "legacy") {
    const { error } = await db.from("users").upsert({ id: p.userId, has_paid: true }, { onConflict: "id" });
    return error?.message ?? null;
  }
  const { error } = await db.rpc("apply_purchase", { p_session: p.sessionId, p_user: p.userId, p_plan: p.plan, p_amount: p.amount, p_currency: p.currency });
  return error?.message ?? null;
}
