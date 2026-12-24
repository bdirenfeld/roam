import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/api/guard";
import { createAdminClient } from "@/lib/supabase/admin";
import { isUuid } from "@/lib/help/message";
import { pendingNote } from "@/lib/admin/pending";

export const dynamic = "force-dynamic";

/** The newest message for the signed-in person, if its moment hasn't passed. */
export async function GET() {
  const gate = await requireUser();
  if ("response" in gate) return gate.response;
  return NextResponse.json({ note: await pendingNote(createAdminClient(), gate.user.id, "app") });
}

/** They closed it, answered it or used its button: it and anything older is done. */
export async function POST(req: NextRequest) {
  const gate = await requireUser();
  if ("response" in gate) return gate.response;
  const j = (await req.json().catch(() => null)) as { id?: unknown } | null;
  if (!isUuid(j?.id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { error } = await createAdminClient().from("admin_messages").update({ read_at: new Date().toISOString() }).eq("user_id", gate.user.id).eq("channel", "app").is("read_at", null);
  if (error) return NextResponse.json({ error: "Couldn't save that." }, { status: 503 });
  return NextResponse.json({ read: true });
}
