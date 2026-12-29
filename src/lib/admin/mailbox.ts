/**
 * Email people send to admin@planwithroam.com (29 Dec 2026): replies to Roam's emails land in that Microsoft 365
 * mailbox, and the admin's Inbox shows them beside the Help chat. Read only (Mail.Read). In Microsoft the app is
 * limited to this one mailbox by an application access policy. Settings: MS_TENANT_ID, MS_CLIENT_ID, MS_CLIENT_SECRET.
 */
export const MAILBOX = "admin@planwithroam.com";
export interface MailIn { id: string; from: string; name: string; subject: string; body: string; at: string; /** Opened in Outlook. */ read: boolean }

/** What they wrote, without the email they were answering quoted underneath. */
export function ownWords(text: string): string {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const cut = lines.findIndex((l, i) => i > 0 && (/^\s*On .{6,200}wrote:\s*$/.test(l) || /^\s*-{2,}\s*Original Message\s*-{2,}/i.test(l) || /^\s*_{10,}\s*$/.test(l) || /^\s*From: .+/.test(l) || /^\s*>/.test(l)));
  const kept = (cut > 0 ? lines.slice(0, cut) : lines).join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return kept || text.trim();
}

interface GraphMail { id?: string; subject?: string | null; receivedDateTime?: string; isRead?: boolean; from?: { emailAddress?: { address?: string; name?: string } } | null; body?: { content?: string } | null; bodyPreview?: string }
/** Microsoft's answer as the Inbox's rows. Mail with no sender address, or from the mailbox itself, is left out. */
export function mailRows(json: unknown): MailIn[] {
  const list = (json as { value?: GraphMail[] } | null)?.value;
  if (!Array.isArray(list)) return [];
  const out: MailIn[] = [];
  for (const x of list) {
    const from = x.from?.emailAddress?.address?.trim().toLowerCase();
    if (!x.id || !from || !x.receivedDateTime || from === MAILBOX) continue;
    out.push({ id: `mail-${x.id}`, from, name: x.from?.emailAddress?.name?.trim() || from, subject: (x.subject ?? "").trim() || "(no subject)", body: ownWords(x.body?.content ?? x.bodyPreview ?? ""), at: x.receivedDateTime, read: !!x.isRead });
  }
  return out;
}

/** What Microsoft's sign-in says the app may do ("Mail.Read"). Read from the middle part of the token; never logged whole. */
export function rolesOf(token: string): string[] {
  try {
    const part = token.split(".")[1] ?? "";
    const roles = (JSON.parse(Buffer.from(part.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8")) as { roles?: unknown }).roles;
    return Array.isArray(roles) ? roles.filter((r): r is string => typeof r === "string") : [];
  } catch { return []; }
}

export interface MailSettings { tenant?: string; client?: string; secret?: string }
export const mailSettings = (): MailSettings => ({ tenant: process.env.MS_TENANT_ID, client: process.env.MS_CLIENT_ID, secret: process.env.MS_CLIENT_SECRET });

/** The newest 100 in the mailbox's Inbox. [] when the settings aren't there; null when Microsoft couldn't be read. */
export async function readMailbox(s: MailSettings = mailSettings(), get: typeof fetch = fetch): Promise<MailIn[] | null> {
  if (!s.tenant || !s.client || !s.secret) return [];
  try {
    const signal = () => AbortSignal.timeout(8000);
    const tok = await get(`https://login.microsoftonline.com/${encodeURIComponent(s.tenant)}/oauth2/v2.0/token`, { method: "POST", cache: "no-store", signal: signal(),
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "client_credentials", client_id: s.client, client_secret: s.secret, scope: "https://graph.microsoft.com/.default" }).toString() });
    const token = tok.ok ? ((await tok.json()) as { access_token?: string }).access_token : null;
    if (!token) { console.error("[Roam] admin mailbox: sign-in refused", tok.status); return null; }
    const url = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(MAILBOX)}/mailFolders/inbox/messages?$top=100&$orderby=${encodeURIComponent("receivedDateTime desc")}&$select=id,subject,from,receivedDateTime,isRead,body,bodyPreview`;
    const res = await get(url, { cache: "no-store", signal: signal(), headers: { Authorization: `Bearer ${token}`, Prefer: 'outlook.body-content-type="text"' } });
    if (!res.ok) {
      // Microsoft's own reason (a code and a sentence, nothing secret), and what the sign-in was allowed to do.
      const why = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
      console.error("[Roam] admin mailbox: read refused", res.status, why?.error?.code ?? "", (why?.error?.message ?? "").slice(0, 300), "allowed:", rolesOf(token).join(",") || "nothing");
      return null;
    }
    return mailRows(await res.json());
  } catch (e) {
    console.error("[Roam] admin mailbox:", e instanceof Error ? e.message : e);
    return null;
  }
}
