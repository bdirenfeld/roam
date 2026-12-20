// ── What revoking a share link actually does, in words ─────────────────────
// Revoking nulls the link. People who already joined keep the journey —
// membership, not the link, is what lets them in (share-actions.ts). Until
// 23 Sep 2026 the screen said "Everyone loses access" and then hid the guest
// list, so the owner could neither see nor remove the people still inside.

function people(n: number): string {
  return n === 1 ? "The 1 person who joined" : `The ${n} people who joined`;
}

/** The inline confirmation beside the Revoke button. */
export function revokeWarning(joined: number): string {
  if (joined <= 0) return "The link stops working.";
  return `New people can't use the link. ${people(joined)} keep${joined === 1 ? "s" : ""} access.`;
}

/** The toast after a revoke succeeds. */
export function revokeToast(joined: number): string {
  if (joined <= 0) return "Link turned off.";
  return `Link turned off. ${people(joined)} still ${joined === 1 ? "has" : "have"} it. Tap a name to remove them.`;
}

/** "Mar 4–12" / "Apr 30 – May 3" — the dates people check first. */
export function shortRange(start: string | null | undefined, end: string | null | undefined): string | null {
  if (!start || !end) return null;
  const s = new Date(start + "T12:00:00"), e = new Date(end + "T12:00:00");
  const m = (d: Date) => d.toLocaleDateString("en-US", { month: "short" });
  return s.getMonth() === e.getMonth() && s.getFullYear() === e.getFullYear()
    ? `${m(s)} ${s.getDate()}–${e.getDate()}`
    : `${m(s)} ${s.getDate()} – ${m(e)} ${e.getDate()}`;
}

/** What the trip holds, for the invite email's two lines (lib/invites/summary). */
export interface InviteSummary {
  destination?: string | null;
  /** Where they sleep, in trip order: the hotel's name and its town. */
  stays?: { name: string; town: string | null }[];
  /** Activities on the days, in trip order. */
  plans?: string[];
}

/** "A", "A and B", "A, B and C". */
function andList(xs: string[]): string {
  return xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}

/** The first word of a name: "Brennan" from "Brennan Direnfeld"; an address stays whole. */
export function firstWord(name: string): string {
  return name.includes("@") ? name : (name.trim().split(/\s+/)[0] || name);
}

/**
 * The words of the invite email (20 Dec 2026, mocked with Brennan until it was
 * this simple). Someone who has never heard of Roam learns who invited them and
 * to what, then sees the trip: where they stay and what is planned, each line
 * only when the trip has it. A brand-new trip says so, rather than nothing.
 */
export function inviteLines(sender: string, journey: string, start?: string | null, end?: string | null, sum: InviteSummary = {}) {
  const who = firstWord(sender);
  const lines: string[] = [];
  const stays = (sum.stays ?? []).filter((s) => s.name);
  const towns = Array.from(new Set(stays.map((s) => s.town).filter((t): t is string => !!t)));
  if (stays.length === 1) lines.push(`Staying at ${stays[0].name}${stays[0].town && !stays[0].name.includes(stays[0].town) ? ` in ${stays[0].town}` : ""}.`);
  else if (towns.length > 1) lines.push(`Staying in ${andList(towns)}.`);
  else if (stays.length > 1) lines.push(`Staying at ${andList(Array.from(new Set(stays.map((s) => s.name))).slice(0, 3))}.`);
  const plans = Array.from(new Set((sum.plans ?? []).filter(Boolean))).slice(0, 3);
  if (plans.length) lines.push(`Plans include ${andList(plans)}.`);
  if (!lines.length) {
    const place = (sum.destination ?? "").trim();
    lines.push(`${place ? `${place}. ` : ""}Nothing planned yet.`, `You’ll see the plan as ${who} adds to it.`);
  }
  return {
    subject: `${who} invited you to ${journey}`,
    lead: `${who} invited you to see a trip they’re planning.`,
    dates: shortRange(start, end),
    lines,
  };
}
