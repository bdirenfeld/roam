/**
 * Sign-in links Roam sends itself (24 Dec 2026). Supabase's own sender allows 2 emails an hour for the whole
 * app, so the third person to ask got an error. Supabase still makes the one-time link; Resend carries it.
 */
import { createHash } from "node:crypto";
import type { createAdminClient } from "@/lib/supabase/admin";
import { REPLY_TO } from "@/lib/admin/email";
import { recordSource } from "./recordSource";
import { FROM_DEFAULT, sendInviteMail, type InviteMail } from "@/lib/invites/send";

type Admin = ReturnType<typeof createAdminClient>;
/** In an hour: to one address, from one connection (an office or a hotel shares one), and in all: a stop for abuse, far above a busy launch. */
export const LIMITS = { to: 5, by: 60, all: 5000 };
export const LINK_TYPES = ["magiclink", "signup"] as const;
export type LinkType = (typeof LINK_TYPES)[number];
/** What the link carries, or null when it isn't one of ours. */
export function readLink(token: unknown, type: unknown): { token_hash: string; type: LinkType } | null {
  return typeof token === "string" && /^[\w-]{20,200}$/.test(token) && (LINK_TYPES as readonly unknown[]).includes(type) ? { token_hash: token, type: type as LinkType } : null;
}

export function signInMail(to: string, url: string, from?: string): InviteMail {
  const once = "The link works once, for an hour.";
  return {
    from: from ?? FROM_DEFAULT, to: [to], reply_to: REPLY_TO, subject: "Sign in to Roam",
    text: `Sign in to Roam: ${url}\n\n${once}\n`,
    html: `<div style="font-family:system-ui,-apple-system,'Segoe UI',sans-serif;color:#1A1A2E;line-height:1.5;max-width:440px"><p style="font-size:22px;font-weight:700;margin:0 0 18px">Roam</p><a href="${url.replace(/&/g, "&amp;")}" style="display:inline-block;background:#1A1A2E;color:#fff;text-decoration:none;font-size:16px;font-weight:600;padding:13px 28px;border-radius:99px">Sign in</a><p style="font-size:14px;color:#6B6B7B;margin:18px 0 0">${once}</p></div>`,
  };
}

/** Counts this ask, and says whether it is one too many. Addresses are kept only as a fingerprint. */
async function tooMany(db: Admin, email: string, ip: string, now: Date): Promise<boolean> {
  const hour = now.toISOString().slice(0, 13), mark = (s: string) => createHash("sha256").update(`${hour}|${s}`).digest("hex").slice(0, 24);
  const keys: [string, number][] = [[`signin|${hour}|to|${mark(email)}`, LIMITS.to], [`signin|${hour}|by|${mark(ip)}`, LIMITS.by], [`signin|${hour}|all`, LIMITS.all]];
  const { data, error } = await db.from("find_cache").select("key, results").in("key", keys.map((k) => k[0]));
  if (error) throw new Error(error.message);
  const n = new Map((data ?? []).map((r) => [r.key as string, Number((r.results as { n?: number } | null)?.n ?? 0)]));
  if (keys.some(([k, max]) => (n.get(k) ?? 0) >= max)) return true;
  const saved = await db.from("find_cache").upsert(keys.map(([key]) => ({ key, results: { n: (n.get(key) ?? 0) + 1 }, created_at: now.toISOString() })));
  if (saved.error) throw new Error(saved.error.message);
  return false;
}

/** "failed" means nothing went out, so the old way can still be tried. */
export async function sendSignInLink(db: Admin, o: { email: string; ip: string; origin: string; key: string; from?: string; now?: Date; source?: string | null }): Promise<"sent" | "wait" | "failed"> {
  try {
    if (await tooMany(db, o.email, o.ip, o.now ?? new Date())) return "wait";
    const { data, error } = await db.auth.admin.generateLink({ type: "magiclink", email: o.email });
    const link = readLink(data?.properties?.hashed_token, data?.properties?.verification_type);
    if (error || !link) { console.error("[Roam] sign-in link:", error?.message ?? "no link"); return "failed"; }
    // Someone new: where they came from is kept now, because the link may open in another browser.
    if (link.type === "signup" && data.user && o.source !== undefined) await recordSource(db, data.user.id, o.source);
    const url = `${o.origin}/auth/email?${new URLSearchParams({ t: link.token_hash, k: link.type })}`;
    // Resend takes 10 a second from the whole app: in a rush, wait a turn instead of failing.
    for (let turn = 0; ; turn++) {
      const r = await sendInviteMail(o.key, signInMail(o.email, url, o.from));
      if (r.ok) return "sent";
      if (r.status !== 429 || turn === 4) return "failed";
      await new Promise((go) => setTimeout(go, 400 * (turn + 1) + Math.random() * 600));
    }
  } catch (e) {
    console.error("[Roam] sign-in link:", e);
    return "failed";
  }
}
