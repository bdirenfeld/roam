import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin/guard";
import { replyInMailbox } from "@/lib/admin/mailbox";

/**
 * Brennan's answer to one email in the admin@planwithroam.com mailbox, sent from that mailbox (29 Dec 2026).
 * Only a reply to an email that is there: Microsoft addresses it, so nothing here can write to a new address.
 */
export async function POST(req: NextRequest) {
  const gate = await requireAdmin();
  if ("response" in gate) return gate.response;
  const j = (await req.json().catch(() => null)) as { id?: unknown; body?: unknown } | null;
  const body = typeof j?.body === "string" ? j.body.trim().slice(0, 8000) : "";
  if (typeof j?.id !== "string" || !body) return NextResponse.json({ error: "Write a reply first." }, { status: 400 });
  const err = await replyInMailbox(j.id, body);
  return err ? NextResponse.json({ error: err }, { status: 502 }) : NextResponse.json({ sent: true });
}
