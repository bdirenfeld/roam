/**
 * Junk sign-ups, decided by pattern (30 Dec 2026): everyone at one email domain, or everyone who never confirmed
 * their email and never came back. Pure. A pattern never takes in someone who pays or has really used Roam.
 */
import { THROWAWAY, type Model, type Person } from "./model";
import { daysBetween, dm } from "./period";

/** All given parts must hold. One of domain or never_confirmed is needed: a date alone would take in everyone. */
export interface Match { domain?: string; never_confirmed?: true; joined_before?: string; joined_after?: string }
/** The most people one yes can block or ignore. */
export const BULK_MOST = 200;
/** Never confirmed for this long = not coming back. */
export const STALE_DAYS = 14;
/** Where real people have their email: never a pattern. */
export const FREE_MAIL: ReadonlySet<string> = new Set(["gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "hotmail.ca", "hotmail.co.uk", "live.com", "live.ca", "msn.com", "yahoo.com", "yahoo.ca", "yahoo.co.uk", "ymail.com", "icloud.com", "me.com", "mac.com", "aol.com", "proton.me", "protonmail.com", "pm.me", "gmx.com", "gmx.net", "mail.com", "zoho.com", "fastmail.com", "hey.com", "rogers.com", "bell.net", "sympatico.ca", "shaw.ca", "telus.net", "videotron.ca", "cogeco.ca", "comcast.net", "verizon.net", "att.net", "sbcglobal.net", "btinternet.com", "qq.com", "163.com", "web.de", "orange.fr", "free.fr", "libero.it"]);

export const domainOf = (email: string | null | undefined): string => (email ?? "").trim().toLowerCase().split("@")[1] ?? "";
const DAY = /^20\d\d-\d\d-\d\d$/, DOMAIN = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;

/** What the caller sent, as a pattern; or what is wrong with it, in words. */
export function readMatch(v: unknown): Match | string {
  if (!v || typeof v !== "object" || Array.isArray(v)) return "match must be an object, as { domain: \"example.com\" } or { never_confirmed: true, joined_before: \"2026-12-01\" }";
  const o = v as Record<string, unknown>, extra = Object.keys(o).filter((k) => !["domain", "never_confirmed", "joined_before", "joined_after"].includes(k)), out: Match = {};
  if (extra.length) return `match doesn't take ${extra.join(", ")}: only domain, never_confirmed, joined_before and joined_after`;
  if (o.domain != null) {
    const d = typeof o.domain === "string" ? o.domain.trim().toLowerCase().replace(/^@/, "") : "";
    if (!DOMAIN.test(d)) return "match.domain must be an email domain, as example.com";
    if (FREE_MAIL.has(d)) return `${d} is where real people have their email, so it can't be a pattern. Name the people instead.`;
    out.domain = d;
  }
  if (o.never_confirmed != null) { if (o.never_confirmed !== true) return "match.never_confirmed can only be true"; out.never_confirmed = true; }
  for (const k of ["joined_before", "joined_after"] as const) if (o[k] != null) { const d = o[k]; if (typeof d !== "string" || !DAY.test(d) || Number.isNaN(Date.parse(d))) return `match.${k} must be a day, as 2026-12-01`; out[k] = d; }
  if (!out.domain && !out.never_confirmed) return "match needs a domain or never_confirmed: dates alone would take in everyone who joined then";
  return out;
}
/** Never clicked the link in the sign-up email, and never got in. */
export const neverConfirmed = (p: Pick<Person, "confirmed" | "in">): boolean => p.confirmed === false && !p.in;
export const fits = (p: Person, m: Match): boolean =>
  (!m.domain || domainOf(p.email) === m.domain) && (!m.never_confirmed || neverConfirmed(p)) && (!m.joined_before || p.joined < m.joined_before) && (!m.joined_after || p.joined > m.joined_after);
/** "everyone at dpvmx.com who never confirmed their email, joined before 1 Dec 2026" */
export const matchText = (m: Match): string => {
  const day = (d: string) => `${dm(d)} ${d.slice(0, 4)}`;
  return ["everyone", m.domain ? `at ${m.domain}` : "", m.never_confirmed ? "who never confirmed their email" : "", [m.joined_after ? `joined after ${day(m.joined_after)}` : "", m.joined_before ? `joined before ${day(m.joined_before)}` : ""].filter(Boolean).join(" and ")].filter(Boolean).join(" ").replace(/ (joined )/, ", $1");
};

/** Why a pattern must leave this person alone; null when it may take them. */
export function shieldOf(p: Person, action: "block" | "ignore"): string | null {
  if (p.paid) return "Paying";
  if (p.worked.length >= 2) return "Planned on 2 or more days";
  if (p.own) return "The owner's own or family account";
  if (action === "block" && p.ignored) return "Already ignored";
  return null;
}
export interface Picked { /** Who it would change, `BULK_MOST` at most. */ to: Person[]; /** Matched, and left alone. */ shielded: { p: Person; why: string }[]; /** Everyone the pattern fits. */ matched: number; /** Fits and unprotected, but past the most one call takes. */ over: number }
/** Who a pattern takes for blocking or ignoring: never the paying, the active, the owner's own, or (for a block) the ignored. Undoing has nobody to protect. */
export function pick(people: Person[], m: Match, action: "block" | "unblock" | "ignore" | "unignore"): Picked {
  const hit = people.filter((p) => fits(p, m)).sort((a, b) => b.joined.localeCompare(a.joined) || a.label.localeCompare(b.label)), shielded: Picked["shielded"] = [], ok: Person[] = [];
  for (const p of hit) { const why = action === "block" || action === "ignore" ? shieldOf(p, action) : null; if (why) shielded.push({ p, why }); else ok.push(p); }
  return { to: ok.slice(0, BULK_MOST), shielded, matched: hit.length, over: Math.max(0, ok.length - BULK_MOST) };
}

export interface JunkGroup { pattern: string; match: Match; /** Fits the pattern. */ people: number; /** Of those, who a block would take. */ would_change: number; protected: number; examples: string[] }
/**
 * Sign-ups that look alike, most people first: a disposable domain (any number), another domain shared by three or
 * more accounts, and everyone who never confirmed and never came back. Blocked and ignored people are already decided.
 */
export function junkGroups(m: Model): JunkGroup[] {
  const open = m.people.filter((p) => !p.blocked && !p.ignored), by = new Map<string, Person[]>(), out: JunkGroup[] = [];
  const group = (pattern: string, match: Match): JunkGroup | null => { const g = pick(open, match, "block"); return g.matched ? { pattern, match, people: g.matched, would_change: g.to.length + g.over, protected: g.shielded.length, examples: g.to.slice(0, 3).map((p) => p.email ?? p.label) } : null; };
  for (const p of open) { const d = domainOf(p.email); if (d && !FREE_MAIL.has(d) && DOMAIN.test(d)) by.set(d, [...(by.get(d) ?? []), p]); }
  for (const [d, ps] of Array.from(by.entries())) {
    const throwaway = THROWAWAY.test(`@${d}`);
    if (!throwaway && ps.length < 3) continue;
    const g = group(throwaway ? "Disposable email domain" : "Same email domain", { domain: d });
    if (g) out.push(g);
  }
  const before = new Date(Date.parse(`${m.today}T00:00:00Z`) - STALE_DAYS * 86400000).toISOString().slice(0, 10);
  if (open.some((p) => neverConfirmed(p) && daysBetween(p.joined, m.today) > STALE_DAYS)) { const g = group("Never confirmed their email, never came back", { never_confirmed: true, joined_before: before }); if (g) out.push(g); }
  return out.filter((g) => g.would_change > 0).sort((a, b) => b.would_change - a.would_change || a.pattern.localeCompare(b.pattern)).slice(0, 20);
}
