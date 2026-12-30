/** What Brennan decides about one person (24 Dec 2026): a note, suspicious or not, not now, block. The admin's route and his connector tools both save here. Call it only after checking isAdmin. */
import type { createAdminClient } from "@/lib/supabase/admin";
import { isAdmin } from "@/lib/adminView";
import { isUuid } from "@/lib/help/message";
import { STOPS } from "./model";

const FOREVER = "876000h";
export const NOTE_MOST = 2000;
export const REASON_MOST = 200;
export type Decided = { saved: true } | { error: string; status: number };

export async function decide(db: ReturnType<typeof createAdminClient>, id: unknown, action: unknown, value?: unknown): Promise<Decided> {
  // Never his own account: a block there would lock him out.
  if (!isUuid(id) || isAdmin(id)) return { error: "Not found", status: 404 };
  const now = new Date().toISOString();
  let set: Record<string, string | null>;
  switch (action) {
    case "note": set = { note: typeof value === "string" && value.trim() ? value.trim().slice(0, NOTE_MOST) : null }; break;
    case "flag": set = { flag: "flagged" }; break;
    case "clear": set = { flag: "cleared" }; break;
    case "skip":
      if (!(STOPS as readonly unknown[]).includes(value)) return { error: "Not found", status: 404 };
      set = { skipped_step: value as string, skipped_at: now }; break;
    case "unskip": set = { skipped_step: null, skipped_at: null }; break;
    // Ignored (30 Dec 2026): a test account or family. They keep using Roam; Roam stops counting them and never writes to them.
    case "ignore": set = { ignored_at: now, ignore_reason: typeof value === "string" && value.trim() ? value.trim().slice(0, REASON_MOST) : null }; break;
    case "unignore": set = { ignored_at: null, ignore_reason: null }; break;
    case "block": case "unblock": {
      const on = action === "block";
      const { error } = await db.auth.admin.updateUserById(id, { ban_duration: on ? FOREVER : "none" });
      if (error) return { error: "Couldn't do that. Try again.", status: 503 };
      // Their connected AI signs in with its own key, so a block has to end that too. They can connect it again.
      if (on) {
        const { error: keys } = await db.from("mcp_tokens").delete().eq("user_id", id);
        if (keys) return { error: "Blocked, but their AI is still connected. Try again.", status: 503 };
      }
      // Why: the reason given, or the pattern that took them. Gone with the block.
      set = { blocked_at: on ? now : null, block_reason: on && typeof value === "string" && value.trim() ? value.trim().slice(0, REASON_MOST) : null }; break;
    }
    default: return { error: "Not found", status: 404 };
  }
  const { error } = await db.from("admin_people").upsert({ user_id: id, ...set, updated_at: now });
  return error ? { error: "Couldn't save that. Try again.", status: 503 } : { saved: true };
}
