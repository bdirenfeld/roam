import { NextResponse } from "next/server";
import { requireUser } from "@/lib/api/guard";
import { isAdmin } from "@/lib/adminView";

/** Brennan's account, or the 404 everyone else gets. Every admin route calls this before it touches the service role. */
export async function requireAdmin(): Promise<{ userId: string } | { response: NextResponse }> {
  const gate = await requireUser();
  if ("response" in gate) return gate;
  return isAdmin(gate.user.id) ? { userId: gate.user.id } : { response: NextResponse.json({ error: "Not found" }, { status: 404 }) };
}
