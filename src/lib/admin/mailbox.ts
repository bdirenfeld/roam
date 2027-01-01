import { signedHtml } from "@/lib/mail/signature";
/**
 * Email people send to admin@planwithroam.com (29 Dec 2026): replies to Roam's emails land in that Microsoft 365
 * mailbox, and the admin's Inbox shows them beside the Help chat. A reply goes out from the mailbox itself
 * (Mail.Send), so it lands in the same email thread and in Sent Items. Settings: MS_TENANT_ID, MS_CLIENT_ID,
 * MS_CLIENT_SECRET. Only ever this one mailbox. A reply is to an email that is in it; a new email (30 Dec 2026, the
 * owner's outreach to people who don't have Roam yet) goes only through lib/admin/outreach, which he approves name by name.
 */
export const MAILBOX = "admin@planwithroam.com";
export interface MailIn { id: string; from: string; name: string; subject: string; body: string; at: string; /** Opened in Outlook. */ read: boolean; /** When the mailbox answered in the same thread, from Roam or from Outlook. */ answered?: string | null; /** What the mailbox sent in the same thread, oldest first, in its own words: the chain under the email (1 Jan 2027). */ replies?: { at: string; body: string }[] }

/** What they wrote, without the email they were answering quoted underneath. */
export function ownWords(text: string): string {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const cut = lines.findIndex((l, i) => i > 0 && (/^\s*On .{6,200}wrote:\s*$/.test(l) || /^\s*-{2,}\s*Original Message\s*-{2,}/i.test(l) || /^\s*_{10,}\s*$/.test(l) || /^\s*From: .+/.test(l) || /^\s*>/.test(l)));
  const kept = (cut > 0 ? lines.slice(0, cut) : lines).join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return kept || text.trim();
}

/** Pages of 100 read at most, on top of the newest 100: unread mail in the Inbox, and what the mailbox sent. */
export const UNREAD_PAGES = 10, SENT_PAGES = 3;
interface GraphMail { conversationId?: string; sentDateTime?: string; id?: string; subject?: string | null; receivedDateTime?: string; isRead?: boolean; from?: { emailAddress?: { address?: string; name?: string } } | null; body?: { content?: string } | null; bodyPreview?: string }
/** Microsoft's answer as the Inbox's rows. Mail with no sender address, or from the mailbox itself, is left out. */
export function mailRows(json: unknown, sent?: unknown): MailIn[] {
  const out0 = (sent as { value?: GraphMail[] } | null)?.value, went = Array.isArray(out0) ? out0 : [];
  const list = (json as { value?: GraphMail[] } | null)?.value;
  if (!Array.isArray(list)) return [];
  const out: MailIn[] = [];
  for (const x of list) {
    const from = x.from?.emailAddress?.address?.trim().toLowerCase();
    if (!x.id || !from || !x.receivedDateTime || from === MAILBOX) continue;
    const chain = x.conversationId ? went.filter((w) => w.conversationId === x.conversationId && !!w.sentDateTime).sort((a, b) => a.sentDateTime!.localeCompare(b.sentDateTime!)).map((w) => ({ at: w.sentDateTime!, body: ownWords(w.body?.content ?? w.bodyPreview ?? "") })).filter((r) => r.body) : [];
    out.push({ ...(chain.length ? { replies: chain } : {}), id: `mail-${x.id}`, from, name: x.from?.emailAddress?.name?.trim() || from, subject: (x.subject ?? "").trim() || "(no subject)", body: ownWords(x.body?.content ?? x.bodyPreview ?? ""), at: x.receivedDateTime, read: !!x.isRead,
      answered: (x.conversationId && went.filter((w) => w.conversationId === x.conversationId && !!w.sentDateTime && w.sentDateTime > x.receivedDateTime!).map((w) => w.sentDateTime!).sort()[0]) || null });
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

const signal = () => AbortSignal.timeout(8000);
const BOX = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(MAILBOX)}`;
/** Microsoft's sign-in for the app. Null when refused. */
async function signIn(s: Required<{ [K in keyof MailSettings]: string }>, get: typeof fetch): Promise<string | null> {
    const tok = await get(`https://login.microsoftonline.com/${encodeURIComponent(s.tenant)}/oauth2/v2.0/token`, { method: "POST", cache: "no-store", signal: signal(),
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "client_credentials", client_id: s.client, client_secret: s.secret, scope: "https://graph.microsoft.com/.default" }).toString() });
    const token = tok.ok ? ((await tok.json()) as { access_token?: string }).access_token : null;
    if (!token) console.error("[Roam] admin mailbox: sign-in refused", tok.status);
    return token ?? null;
}

/** Page after page, as far as Microsoft's own "next" link goes or `most` pages. What can't be read is left out: the rest still counts. */
async function pages(get: typeof fetch, first: string, headers: Record<string, string>, most: number): Promise<GraphMail[]> {
  const rows: GraphMail[] = [];
  let url: string | null = first;
  for (let n = 0; url && n < most; n++) {
    const at: string = url;
    const res = await Promise.resolve().then(() => get(at, { cache: "no-store", signal: signal(), headers })).catch(() => null);
    const j = res?.ok ? ((await res.json().catch(() => null)) as { value?: GraphMail[]; "@odata.nextLink"?: unknown } | null) : null;
    if (!j) break;
    if (Array.isArray(j.value)) rows.push(...j.value);
    const next = j["@odata.nextLink"];
    // Only ever Microsoft's own address: the sign-in goes with it.
    url = typeof next === "string" && next.startsWith("https://graph.microsoft.com/") ? next : null;
    if (url && n === most - 1) console.error("[Roam] admin mailbox: more than", most, "pages; the oldest were not read");
  }
  return rows;
}

/**
 * The newest 100 in the mailbox's Inbox, and every unread email older than those (30 Dec 2026: an email nobody has
 * answered must not drop out of sight when a hundred newer ones arrive). [] when the settings aren't there; null when Microsoft couldn't be read. */
export async function readMailbox(s: MailSettings = mailSettings(), get: typeof fetch = fetch): Promise<MailIn[] | null> {
  if (!s.tenant || !s.client || !s.secret) return [];
  try {
    const token = await signIn({ tenant: s.tenant, client: s.client, secret: s.secret }, get);
    if (!token) return null;
    const url = `${BOX}/mailFolders/inbox/messages?$top=100&$orderby=${encodeURIComponent("receivedDateTime desc")}&$select=id,conversationId,subject,from,receivedDateTime,isRead,body,bodyPreview`;
    const res = await get(url, { cache: "no-store", signal: signal(), headers: { Authorization: `Bearer ${token}`, Prefer: 'outlook.body-content-type="text"' } });
    if (!res.ok) {
      // Microsoft's own reason (a code and a sentence, nothing secret), and what the sign-in was allowed to do.
      const why = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
      console.error("[Roam] admin mailbox: read refused", res.status, why?.error?.code ?? "", (why?.error?.message ?? "").slice(0, 300), "allowed:", rolesOf(token).join(",") || "nothing");
      return null;
    }
    // What the mailbox sent, to know which emails were answered. If it can't be read, nothing is marked answered.
    const SELECT = "id,conversationId,subject,from,receivedDateTime,isRead,body,bodyPreview", auth = { Authorization: `Bearer ${token}` };
    const newest = ((await res.json()) as { value?: GraphMail[] } | null)?.value, first = Array.isArray(newest) ? newest : [], have = new Set(first.map((x) => x.id));
    // A full first page means there may be older mail: whatever is still unread there is read too. No order asked for: Microsoft refuses one beside this filter.
    const older = first.length >= 100 ? (await pages(get, `${BOX}/mailFolders/inbox/messages?$top=100&$filter=${encodeURIComponent("isRead eq false")}&$select=${SELECT}`, { ...auth, Prefer: 'outlook.body-content-type="text"' }, UNREAD_PAGES)).filter((x) => !have.has(x.id)) : [];
    const sent = await pages(get, `${BOX}/mailFolders/sentitems/messages?$top=100&$orderby=${encodeURIComponent("sentDateTime desc")}&$select=conversationId,sentDateTime,body,bodyPreview`, { ...auth, Prefer: 'outlook.body-content-type="text"' }, first.length >= 100 ? SENT_PAGES : 1);
    return mailRows({ value: [...first, ...older] }, { value: sent }).sort((a, b) => b.at.localeCompare(a.at));
  } catch (e) {
    console.error("[Roam] admin mailbox:", e instanceof Error ? e.message : e);
    return null;
  }
}

/** Roam's id for an email, back to Microsoft's. Null for anything else. */
export const graphId = (id: unknown): string | null => (typeof id === "string" && /^mail-[A-Za-z0-9_\-=+/]{10,400}$/.test(id) ? id.slice(5) : null);

/**
 * Answers one email in the mailbox, from the mailbox: Microsoft addresses it to whoever wrote, in the same thread.
 * Null when it went; otherwise what to tell him.
 */
export async function replyInMailbox(id: string, text: string, s: MailSettings = mailSettings(), get: typeof fetch = fetch, /** Leave out to keep the thread's own "RE: …". */ subject?: string | null): Promise<string | null> {
  const gid = graphId(id), body = text.trim();
  if (!gid || !body) return "Write a reply first.";
  if (!s.tenant || !s.client || !s.secret) return "The mailbox isn't connected.";
  try {
    const token = await signIn({ tenant: s.tenant, client: s.client, secret: s.secret }, get);
    if (!token) return "Microsoft refused the sign-in. Try again.";
    const res = await get(`${BOX}/messages/${encodeURIComponent(gid)}/reply`, { method: "POST", cache: "no-store", signal: signal(), headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ message: { ...(subject?.trim() ? { subject: subject.trim().slice(0, 200) } : {}), body: { contentType: "HTML", content: signedHtml(body) } } }) });
    if (res.ok) return null;
    const why = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
    console.error("[Roam] admin mailbox: reply refused", res.status, why?.error?.code ?? "", (why?.error?.message ?? "").slice(0, 300), "allowed:", rolesOf(token).join(",") || "nothing");
    return res.status === 403 ? "Microsoft won't let Roam send from the mailbox yet. Reply from Outlook." : res.status === 404 ? "That email is no longer in the mailbox." : "Couldn't send that. Try again.";
  } catch (e) {
    console.error("[Roam] admin mailbox reply:", e instanceof Error ? e.message : e);
    return "Couldn't send that. Try again.";
  }
}

export interface NewMail { to: string; name?: string | null; subject: string; text: string; /** The same email with his signature; sent in place of the plain words when given. */ html?: string }
/**
 * New emails from the mailbox, one to each person: never a group, never a copy to anyone. Each is kept in Sent Items.
 * One answer per email, in order: null when it went, otherwise what to say. Only lib/admin/outreach calls this.
 */
export async function sendFromMailbox(list: NewMail[], s: MailSettings = mailSettings(), get: typeof fetch = fetch): Promise<(string | null)[]> {
  const all = (why: string) => list.map(() => why);
  if (!s.tenant || !s.client || !s.secret) return all("The mailbox isn't connected.");
  let token: string | null = null;
  try { token = await signIn({ tenant: s.tenant, client: s.client, secret: s.secret }, get); } catch { token = null; }
  if (!token) return all("Microsoft refused the sign-in. Try again.");
  const out: (string | null)[] = [];
  for (const m of list) {
    try {
      const res = await get(`${BOX}/sendMail`, { method: "POST", cache: "no-store", signal: signal(), headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ message: { subject: m.subject, body: m.html ? { contentType: "HTML", content: m.html } : { contentType: "Text", content: m.text }, toRecipients: [{ emailAddress: { address: m.to, ...(m.name ? { name: m.name } : {}) } }] }, saveToSentItems: true }) });
      if (res.ok) { out.push(null); continue; }
      const why = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
      console.error("[Roam] admin mailbox: send refused", res.status, why?.error?.code ?? "", (why?.error?.message ?? "").slice(0, 300), "allowed:", rolesOf(token).join(",") || "nothing");
      out.push(res.status === 403 ? "Microsoft won't let Roam send from the mailbox." : res.status === 429 ? "Microsoft says too many at once. Try this one again later." : "Couldn't send that. Try again.");
    } catch (e) {
      console.error("[Roam] admin mailbox send:", e instanceof Error ? e.message : e);
      out.push("Couldn't send that. Try again.");
    }
  }
  return out;
}
