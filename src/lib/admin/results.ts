/**
 * What happened after each message (24 Dec 2026). admin_tracking (migration 042) gives the first time each person
 * opened Roam and did what the message asked, after it reached them; the counting is here. Counts only: no winner is named.
 */
import { SENT_DAYS, type Model, type SnapMessage, type Snapshot } from "./model";

export interface Tracked { wording: string | null; from: string | null; back: string | null; did: string | null }
export interface Tracking { messages: Record<string, Tracked>; sources: Record<string, string> }

/** Puts it on the snapshot. Without the migration there is nothing to put, and the screens are as they were. */
export function addTracking(s: Snapshot, t: Tracking | null | undefined): Snapshot {
  if (!t) return s;
  return { ...s, tracked: true, people: s.people.map((p) => ({ ...p, source: t.sources?.[p.id] })), messages: s.messages.map((m) => ({ ...m, ...t.messages?.[m.id] })) };
}

/** Within this many days of the message reaching them. After that the same step can be asked again. */
export const WITHIN_DAYS = SENT_DAYS;
const soon = (from: string | null | undefined, at: string | null | undefined): boolean => {
  const gap = from && at ? Date.parse(at) - Date.parse(from) : -1;
  return gap > 0 && gap <= WITHIN_DAYS * 86_400_000;
};
export const cameBack = (m: SnapMessage): boolean => soon(m.from, m.back);
export const didIt = (m: SnapMessage): boolean => soon(m.from, m.did);

/** What doing it is called, for each step. */
export const DONE: Record<string, string> = { "Sign in": "got in", "First trip": "started planning", Plan: "planned something", "Next trip": "made a new trip" };
export const BY_NAME: Record<string, string> = { app: "In Roam", email: "Email", ai: "AI" };

/** Sent before the wording was kept. */
export const UNKNOWN = "Unknown";
export interface Result { wording: string; channel: string; sent: number; seen: number | null; back: number; did: number; /** The newest one, to read the words. */ body: string }
/** One line for each wording and way of sending. An email can't say whether it was seen. */
export function resultsFor(m: Model, step: string): Result[] {
  const by = new Map<string, Result>(), newest = new Map<string, string>();
  for (const p of m.people) for (const x of p.messages) {
    if (x.step !== step || x.status !== "sent") continue;
    const wording = x.wording ?? UNKNOWN, key = `${wording} ${x.channel}`;
    const r = by.get(key) ?? { wording, channel: x.channel, sent: 0, seen: x.channel === "email" ? null : 0, back: 0, did: 0, body: x.body };
    r.sent++; r.back += +cameBack(x); r.did += +didIt(x);
    if (r.seen !== null) r.seen += +x.read;
    if (x.on > (newest.get(key) ?? "")) { newest.set(key, x.on); r.body = x.body; }
    by.set(key, r);
  }
  return Array.from(by.values()).sort((a, b) => a.channel.localeCompare(b.channel) || a.wording.localeCompare(b.wording));
}
