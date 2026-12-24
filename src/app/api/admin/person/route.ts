import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin/guard";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAdmin } from "@/lib/adminView";
import { isUuid } from "@/lib/help/message";
import { STOPS } from "@/lib/admin/model";

const FOREVER = "876000h";

/** What Brennan decides about one person: a note, suspicious or not, not now, block. */
export async function POST(req: NextRequest) {
  const gate = await requireAdmin();
  if ("response" in gate) return gate.response;
  const j = (await req.json().catch(() => null)) as { id?: unknown; action?: unknown; value?: unknown } | null;
  // Never his own account: a block there would lock him out.
  if (!isUuid(j?.id) || isAdmin(j.id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const id = j.id, db = createAdminClient(), now = new Date().toISOString();
  let set: Record<string, string | null>;
  switch (j.action) {
    case "note": set = { note: typeof j.value === "string" && j.value.trim() ? j.value.trim().slice(0, 2000) : null }; break;
    case "flag": set = { flag: "flagged" }; break;
    case "clear": set = { flag: "cleared" }; break;
    case "skip":
      if (!(STOPS as readonly unknown[]).includes(j.value)) return NextResponse.json({ error: "Not found" }, { status: 404 });
      set = { skipped_step: j.value as string, skipped_at: now }; break;
    case "unskip": set = { skipped_step: null, skipped_at: null }; break;
    case "block": case "unblock": {
      const on = j.action === "block";
      const { error } = await db.auth.admin.updateUserById(id, { ban_duration: on ? FOREVER : "none" });
      if (error) return NextResponse.json({ error: "Couldn't do that. Try again." }, { status: 503 });
      // Their connected AI signs in with its own key, so a block has to end that too. They can connect it again.
      if (on) {
        const { error: keys } = await db.from("mcp_tokens").delete().eq("user_id", id);
        if (keys) return NextResponse.json({ error: "Blocked, but their AI is still connected. Try again." }, { status: 503 });
      }
      set = { blocked_at: on ? now : null }; break;
    }
    default: return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const { error } = await db.from("admin_people").upsert({ user_id: id, ...set, updated_at: now });
  if (error) return NextResponse.json({ error: "Couldn't save that. Try again." }, { status: 503 });
  return NextResponse.json({ saved: true });
}
