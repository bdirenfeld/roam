/**
 * Who Autopilot writes to (25 Dec 2026). Everyone is one of three kinds, asked in this order: not a customer, leave
 * alone, stuck. Only the stuck hear from Roam, once, the way most likely to reach them. No picking by hand.
 */
import { STOPS, nextStep, type Model, type Person } from "./model";
import { daysBetween } from "./period";
import { WITHIN_DAYS, cameBack } from "./results";
import { MOST, waysTo, type By } from "./shown";

export type Kind = "Not a customer" | "Leave alone" | "Stuck";
export const KINDS: Kind[] = ["Stuck", "Leave alone", "Not a customer"];

/** Nobody hears from Roam by itself until they have been away from it this long: someone who joined this morning isn't stuck. */
export const WAIT_DAYS = 3;
/** And never two messages close together, whatever they are about or whoever sent the first: one a month at most. */
export const GAP_DAYS = 30;
/** A message inside Roam is only seen by someone who opens Roam: after this long away, it is an email. */
export const AWAY_DAYS = 14;
/** Signed up and never signed in, this long ago: not coming. */
export const DEAD_DAYS = 30;
/** Leaving this soon: they are packing, not planning. */
export const SOON_DAYS = 3;
const TEST = /\btest\b/i;

/**
 * The way most likely to reach them: their AI when they connected one; inside Roam when they were in it lately and
 * haven't left a message there unread; otherwise an email. Null when nothing can reach them.
 */
export function bestWay(p: Person, today: string): By | null {
  const ways = waysTo(p), unread = p.messages.some((x) => x.channel === "app" && !x.read);
  if (ways.includes("ai")) return "ai";
  if (ways.includes("app") && !unread && daysBetween(p.last ?? p.joined, today) < AWAY_DAYS) return "app";
  return ways.includes("email") ? "email" : ways.includes("app") ? "app" : null;
}

/** One kind each. Not a real customer (the owner's own and family accounts included); real, but a message now would annoy or do nothing; or stuck. */
export function kindOf(p: Person, today: string): Kind {
  if (p.ignored || p.own || p.suspicion || TEST.test(p.label) || TEST.test(p.main?.name ?? "") || (!p.in && daysBetween(p.joined, today) > DEAD_DAYS)) return "Not a customer";
  const leaving = !!p.main?.start && p.main.start >= today && daysBetween(today, p.main.start) < SOON_DAYS;
  // Heard from Roam and hasn't been back since: nothing more until they come back by themselves.
  const ignored = p.messages.some((x) => (p.last ?? "") <= x.on.slice(0, 10)), lately = p.messages.some((x) => daysBetween(x.on.slice(0, 10), today) < GAP_DAYS);
  if (p.skip || p.wrote || p.messaged || p.now || leaving || ignored || lately || daysBetween(p.last ?? p.joined, today) < WAIT_DAYS || !nextStep(p, today) || !bestWay(p, today)) return "Leave alone";
  return "Stuck";
}
/** The People list's Needs attention: the same people Autopilot would write to. */
export const needsAttention = (p: Person, today: string): boolean => kindOf(p, today) === "Stuck";
export const autoReady = (p: Person, today: string): boolean => kindOf(p, today) === "Stuck";
export function kinds(m: Model): Record<Kind, number> {
  const out: Record<Kind, number> = { Stuck: 0, "Leave alone": 0, "Not a customer": 0 };
  for (const p of m.people) out[kindOf(p, m.today)]++;
  return out;
}

/** A message has to have gone to this many people, long enough ago to know, before it can be called a dud. */
export const DUD_SENT = 20;
/** Fewer than one in twenty came back. */
export const DUD_BACK = 0.05;
/** The steps whose message brings almost nobody back: Autopilot stops sending those. Unknown is not a dud. */
export function duds(m: Model): string[] {
  if (!m.tracked) return [];
  return STOPS.filter((step) => {
    let sent = 0, back = 0;
    for (const p of m.people) for (const x of p.messages) if (x.step === step && x.status === "sent" && daysBetween(x.on.slice(0, 10), m.today) >= WITHIN_DAYS) { sent++; back += +cameBack(x); }
    return sent >= DUD_SENT && back / sent < DUD_BACK;
  });
}

/** The most emails one run sends (the mail service allows 100 a day); the rest go the next day. */
export const EMAILS_A_RUN = 50;
/** One message of the next run: who, how it goes and what it says. */
export interface Next { person: Person; step: string; by: By; message: string }
const lastSeen = (p: Person): string => p.last ?? p.joined;
/**
 * Everything the next run sends, as the run itself picks it (lib/admin/autopilot): the stuck, less any paused message,
 * whoever was in Roam most lately first, so many a step and so many emails a run.
 */
export function nextList(m: Model): Next[] {
  const off = duds(m), all: Next[] = [];
  for (const step of STOPS) {
    if (off.includes(step)) continue;
    for (const p of m.people.filter((x) => x.why === step && autoReady(x, m.today)).sort((x, y) => lastSeen(y).localeCompare(lastSeen(x))).slice(0, MOST)) all.push({ person: p, step, by: bestWay(p, m.today)!, message: nextStep(p, m.today)!.message });
  }
  const mail = new Set(all.filter((x) => x.by === "email").sort((x, y) => lastSeen(y.person).localeCompare(lastSeen(x.person))).slice(0, EMAILS_A_RUN).map((x) => x.person.id));
  return all.filter((x) => x.by !== "email" || mail.has(x.person.id));
}
/**
 * The message with a blank wherever it changes from person to person: the name, the trip, the counts, the dates and
 * the link. So a hundred people's messages read as one, and nobody's name is on it.
 */
export function blank(x: Next): string {
  const t = x.person.main;
  let s = x.message.replace(/^Hi [^,]+,/, "Hi [first name],").replace(/https?:\/\/\S+/g, "[link]");
  if (t?.name) s = s.split(t.name).join("[trip]");
  return s
    .replace(/\b(in )?\d+ (day|week|month|year)s? to /g, "[time] to ").replace(/\b(tomorrow|today) to /g, "[time] to ")
    .replace(/\b\d+ of your \d+ days? (is|are) /g, "[N] of your [N] days are ").replace(/\bnone of your \d+ days are /g, "none of your [N] days are ")
    .replace(/ to your trip, and /g, " to [trip], and ").replace(/\byour trip in Roam /g, "your [trip] trip in Roam ")
    .replace(/fill it in\b/g, "fill them in").replace(/ in Roam was [^.]+\./g, " in Roam was [dates].").replace(/\s*\n\s*/g, " ");
}
/** The next run as he reads it: the same words together, most people first within a step. */
export function nextGroups(list: Next[]): { step: string; words: string; rows: Next[] }[] {
  const out: { step: string; words: string; rows: Next[] }[] = [];
  for (const x of list) {
    const words = blank(x), g = out.find((o) => o.step === x.step && o.words === words);
    if (g) g.rows.push(x); else out.push({ step: x.step, words, rows: [x] });
  }
  return out.sort((a, b) => STOPS.indexOf(a.step as (typeof STOPS)[number]) - STOPS.indexOf(b.step as (typeof STOPS)[number]) || b.rows.length - a.rows.length);
}
/** How many people the next run writes to. */
export const nextBatch = (m: Model): number => nextList(m).length;

/** The daily run starts at this hour UTC (vercel.json), and Vercel may start it any time in the hour after. */
export const RUN_HOUR_UTC = 14;
/** When the next run starts. */
export function nextRun(now: Date): Date {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), RUN_HOUR_UTC));
  if (d <= now) d.setUTCDate(d.getUTCDate() + 1);
  return d;
}
/** "26 Dec, 9–10 am", in Toronto time: the hour it may start in. hourCycle, not hour12: with en-GB, hour12 gives an 11-hour clock on some Node versions and noon came out as "0 pm" (GitHub's checks, 26 Dec 2026). */
export function runText(at: Date): string {
  const part = (d: Date) => Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "America/Toronto", day: "numeric", month: "short", hour: "numeric", hourCycle: "h12" }).formatToParts(d).map((x) => [x.type, x.value]));
  const a = part(at), b = part(new Date(at.getTime() + 3600000)), ap = (x: Record<string, string>) => x.dayPeriod.toLowerCase().replace(/\./g, "");
  return `${a.day} ${a.month}, ${a.hour}${ap(a) === ap(b) ? "" : " " + ap(a)}–${b.hour} ${ap(b)}`;
}
/** What the last run did (kept by lib/admin/autopilot). */
export interface LastRun { at: string; sent: number; failed: number }
