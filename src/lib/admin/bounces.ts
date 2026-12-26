/**
 * What became of each email (25 Dec 2026). The mail service is asked once a day about the emails of the last week
 * that have no answer yet. A bounce or a spam complaint means that person is never emailed again: enough of those
 * and real emails land in spam for everyone.
 */
import type { createAdminClient } from "@/lib/supabase/admin";

type Admin = ReturnType<typeof createAdminClient>;
/** The most emails asked about in one run. */
export const CHECK_MOST = 100;
const BAD = ["bounced", "complained"], GOOD = ["delivered", "opened", "clicked"];
type Ask = (url: string, init: { headers: Record<string, string> }) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;

/** How many were asked about, and how many of those had bounced. Quiet when the mail service or the columns (migration 046) aren't there. */
export async function checkBounces(db: Admin, key: string | undefined, ask: Ask = fetch, wait = 550): Promise<{ checked: number; bounced: number }> {
  const out = { checked: 0, bounced: 0 };
  if (!key) return out;
  const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const { data, error } = await db.from("admin_messages").select("id, user_id, mail_id, mail_status, sent_at").eq("channel", "email").not("mail_id", "is", null).is("mail_status", null).gte("sent_at", since).limit(CHECK_MOST);
  if (error) return out;
  for (const m of data ?? []) {
    let last: unknown = null;
    try {
      const res = await ask(`https://api.resend.com/emails/${encodeURIComponent(String(m.mail_id))}`, { headers: { Authorization: `Bearer ${key}` } });
      if (res.ok) last = ((await res.json()) as { last_event?: unknown } | null)?.last_event;
    } catch { /* asked again tomorrow */ }
    out.checked++;
    const bad = BAD.includes(String(last));
    if (bad || GOOD.includes(String(last))) await db.from("admin_messages").update({ mail_status: String(last) }).eq("id", m.id);
    if (bad) {
      const now = new Date().toISOString();
      const saved = await db.from("admin_people").upsert({ user_id: m.user_id, bounced_at: now, no_email_at: now, updated_at: now });
      if (!saved.error) out.bounced++;
    }
    // The mail service takes two questions a second.
    if (wait) await new Promise((r) => setTimeout(r, wait));
  }
  return out;
}
