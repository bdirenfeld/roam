import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin/guard";
import { createAdminClient } from "@/lib/supabase/admin";

/** One bill for one month. An amount of 0 takes it out. */
export async function POST(req: NextRequest) {
  const gate = await requireAdmin();
  if ("response" in gate) return gate.response;
  const j = (await req.json().catch(() => null)) as { month?: unknown; what?: unknown; amount?: unknown } | null;
  const what = typeof j?.what === "string" ? j.what.trim().slice(0, 60) : "", amount = Number(j?.amount);
  if (typeof j?.month !== "string" || !/^20\d\d-(0[1-9]|1[0-2])$/.test(j.month) || !what || !Number.isInteger(amount) || amount < 0 || amount > 100_000_000) {
    return NextResponse.json({ error: "Add what it was for and how much." }, { status: 400 });
  }
  const db = createAdminClient(), month = `${j.month}-01`;
  const { error } = amount === 0
    ? await db.from("admin_costs").delete().eq("month", month).eq("what", what)
    : await db.from("admin_costs").upsert({ month, what, amount, currency: "cad" });
  if (error) return NextResponse.json({ error: "Couldn't save that. Try again." }, { status: 503 });
  return NextResponse.json({ saved: true });
}
