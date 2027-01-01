/**
 * The Messages page (29 Dec 2026), laid out like Outlook: folders, a list by date or in columns, and the open
 * message as it was seen, with the rest of the conversation under it. Pure: built from the model and the snapshot.
 */
import { STOPS, firstName, nextStep, type Model, type Person, type SnapMessage, type Snapshot, type Trip } from "./model";
import { autoReady, bestWay } from "./kinds";
import { FROM_NAME, adminMail, subjectOf } from "./email";
import { inviteMail } from "@/lib/invites/send";
import { OWN_WORDS } from "./note";
import { BY_NAME, DONE, cameBack, didIt } from "./results";
import { MONTHS, dm, dayNo, rangeLabel } from "./period";

/** sent: his messages and answers. waiting: ready, not sent (Drafts). in: what someone wrote. invite: the email Roam sends for a host. */
export type MsgKind = "sent" | "waiting" | "in" | "invite";
export interface Msg extends SnapMessage {
  kind: MsgKind; who: Person | null; name: string; email: string | null; about: Trip | null;
  /** Written in and not answered. */ unread?: boolean; /** When he answered what they wrote. */ answered?: string | null;
  /** His answer in the Help chat. */ reply?: boolean; /** An email he sent from the mailbox itself (Outlook or Roam), read back from its Sent Items: shown as its words, not redrawn as a Roam email. */ fromBox?: boolean; /** An invite: who sent it, and when the guest joined. */ by?: string; joined?: string | null;
}

/** Outlook's folders, with Roam's own under Sent. */
export const MSG_LISTS = ["Inbox", "Drafts", "Sent", "In Roam", "Email", "AI", "Trip invites", "Bounced"] as const;
export const UNDER_SENT: readonly string[] = ["In Roam", "Email", "AI", "Trip invites"];
/** The email came back, or they marked it as spam. */
export const bounced = (x: SnapMessage): boolean => x.mail === "bounced" || x.mail === "complained";
export function inMsgList(x: Msg, list: string): boolean {
  if (list === "Inbox") return x.kind === "in";
  if (list === "Drafts") return x.kind === "waiting";
  if (list === "Sent") return x.kind === "sent" || x.kind === "invite";
  if (list === "Trip invites") return x.kind === "invite";
  if (list === "Bounced") return x.kind !== "in" && bounced(x);
  return x.kind === "sent" && BY_NAME[x.channel] === list;
}

const base = { trip: null, read: false, status: "sent", subject: null } as const;
const dayIn = (at: string) => new Date(at).toLocaleDateString("en-CA", { timeZone: "America/Toronto" });

/** Drafts: the people who need attention, with the words and the way each would go (the People list's "Needs attention"). */
export function waiting(m: Model): Msg[] {
  const out: Msg[] = [];
  for (const step of STOPS) for (const p of m.people) {
    if (p.why !== step || !autoReady(p, m.today)) continue;
    const by = bestWay(p, m.today), next = nextStep(p, m.today);
    if (by && next) out.push({ id: `w-${p.id}`, kind: "waiting", user: p.id, trip: p.main?.id ?? null, step, channel: by, subject: by === "email" ? subjectOf(p, step) : null, body: next.message, wording: next.wording, status: "waiting", on: "", read: false, who: p, name: p.label, email: p.email, about: p.main });
  }
  return out.sort((a, b) => (b.who!.last ?? b.who!.joined).localeCompare(a.who!.last ?? a.who!.joined) || a.id.localeCompare(b.id));
}

const when = (x: Msg) => x.at ?? x.on;
// Drafts have no date: they stay in the order they came in, whoever was in Roam most lately first.
const newest = (a: Msg, b: Msg) => (a.on ? 0 : 1) - (b.on ? 0 : 1) || (a.on ? when(b).localeCompare(when(a)) || a.id.localeCompare(b.id) : 0);
/** Everything, newest first; drafts come last (they have no date). */
export function allMessages(m: Model, s: Pick<Snapshot, "help" | "invites" | "mail">): Msg[] {
  const out: Msg[] = [], trip = new Map(m.trips.map((t) => [t.id, t]));
  for (const p of m.people) for (const x of p.messages) out.push({ ...x, kind: "sent", who: p, name: p.label, email: p.email, about: x.trip ? trip.get(x.trip) ?? null : null });
  // The Help chat: one thread per person and trip. What they wrote is answered by his first message after it.
  const help = (s.help ?? []).slice().sort((a, b) => a.at.localeCompare(b.at));
  for (const h of help) {
    const p = m.byId.get(h.user);
    if (!p) continue;
    const rest = { ...base, id: h.id, user: h.user, trip: h.trip, channel: "app", body: h.body, on: dayIn(h.at), at: h.at, who: p, name: p.label, email: p.email, about: h.trip ? trip.get(h.trip) ?? null : null };
    if (h.admin) { out.push({ ...rest, kind: "sent", step: "Reply", reply: true, read: !!h.read }); continue; }
    const answered = help.find((r) => r.admin && r.user === h.user && r.trip === h.trip && r.at > h.at)?.at ?? null;
    out.push({ ...rest, kind: "in", step: "Help", answered, unread: !answered });
  }
  for (const v of s.invites ?? []) { const t = trip.get(v.trip) ?? null, host = m.byId.get(v.by), guest = m.people.find((p) => p.email === v.email) ?? null; out.push({ ...base, id: v.id, kind: "invite", user: v.by, trip: v.trip, step: "Trip invite", channel: "email", subject: `${host ? firstName(host) : "Someone"} invited you to ${t?.name ?? "a trip"}`, body: `${host ? firstName(host) : "Someone"} invited you to see a trip they're planning.`, mail: v.mail ?? null, on: dayIn(v.at), at: v.at, who: guest, name: guest?.label ?? v.email, email: v.email, about: t, by: host?.label ?? "Someone", joined: v.joined }); }
  // Email to admin@planwithroam.com. Answered when the mailbox replied in its thread (from Roam or Outlook), or by his first Roam email to them after it; opening it in Outlook also clears it.
  const byMail = new Map(m.people.filter((p) => p.email).map((p) => [p.email!.toLowerCase(), p])), shown = new Set<string>();
  for (const e of s.mail ?? []) {
    const p = byMail.get(e.from) ?? null;
    const answered = e.answered ?? p?.messages.filter((y) => y.channel === "email" && !!y.at && y.at > e.at).map((y) => y.at!).sort()[0] ?? null;
    // His answers in the same thread, read from the mailbox's Sent Items: the chain, as Outlook shows it. One already kept as a Roam message is not said twice.
    const kept = (p?.messages ?? []).filter((y) => y.channel === "email" && !!y.at).map((y) => Date.parse(y.at!));
    (e.replies ?? []).forEach((r, i) => {
      // Two emails of theirs in one thread carry the same answers: each is shown once.
      if (shown.has(`${e.from}|${r.at}`) || kept.some((t) => Math.abs(t - Date.parse(r.at)) < 180000)) return;
      shown.add(`${e.from}|${r.at}`);
      out.push({ ...base, id: `${e.id}-r${i}`, kind: "sent", user: p?.id ?? "", step: OWN_WORDS, channel: "email", subject: /^re:/i.test(e.subject) ? e.subject : `RE: ${e.subject}`, body: r.body, on: dayIn(r.at), at: r.at, who: p, name: p?.label ?? e.name, email: e.from, about: null, fromBox: true });
    });
    out.push({ ...base, id: e.id, kind: "in", user: p?.id ?? "", step: "Email", channel: "email", subject: e.subject, body: e.body, on: dayIn(e.at), at: e.at, who: p, name: p?.label ?? e.name, email: e.from, about: null, answered, unread: !answered && !e.read });
  }
  return [...out.sort(newest), ...waiting(m)];
}

/** Why it was sent: the step they were stuck at, a travel warning, his own words, or the kind of email. */
export const reasonOf = (x: SnapMessage): string => (x.step === OWN_WORDS ? "Own words" : x.step);
/** An email's subject; anything else is known by why it was sent. */
export const subjectLine = (x: Msg): string => (x.kind === "in" && x.channel !== "email" ? "Help chat" : (x.subject ?? "").trim() || reasonOf(x));
/** An email someone sent to admin@planwithroam.com. */
export const isMailIn = (x: Msg): boolean => x.kind === "in" && x.channel === "email";
/** He can answer it from here: the Help chat in the chat, an email from the mailbox itself, whoever wrote it. */
export const canReply = (x: Msg): boolean => x.kind === "in";
/** The words on one line. */
export const preview = (x: Msg): string => x.body.replace(/\s+/g, " ").trim();
/** Written in the Help chat, or his answer there: the list shows the words themselves, as a chat does. */
export const isChat = (x: Msg): boolean => (x.kind === "in" && x.channel !== "email") || !!x.reply;
/** Where it came from or how it went. */
export const sourceOf = (x: Msg): string => (x.kind === "in" && x.channel !== "email" ? "Help chat" : BY_NAME[x.channel] ?? x.channel);
/** Whether they read it. An email can't say. */
export const seenOf = (x: Msg): "Yes" | "No" | "" => (x.kind !== "sent" || x.channel === "email" ? "" : x.read ? "Yes" : "No");
const cap = (s: string) => s.replace(/^./, (c) => c.toUpperCase());
/** The "What happened" column: the furthest thing known. */
export function outcomeOf(x: Msg, tracked: boolean): string {
  if (x.kind === "waiting" || bounced(x)) return "";
  if (x.kind === "in") return x.answered ? "Replied" : "";
  if (x.kind === "invite") return x.joined ? "Joined" : "Not joined";
  if (tracked && DONE[x.step] && didIt(x)) return cap(DONE[x.step]);
  if (tracked && cameBack(x)) return "Came back";
  return seenOf(x) === "Yes" ? "Read" : seenOf(x) === "No" ? "Not read" : "";
}

const clock = (at: string) => new Date(at).toLocaleTimeString("en-CA", { timeZone: "America/Toronto", hour: "numeric", minute: "2-digit" }).replace(/\.m\./, "M").replace("a", "A").replace("p", "P").replace(/\u202f/g, " ");
const WD = "Sun Mon Tue Wed Thu Fri Sat".split(" ");
const weekday = (d: string) => WD[new Date(d + "T12:00:00Z").getUTCDay()];
/** In the list, as Outlook has it: the time for today, the weekday this week, the day before that. */
export function whenShort(x: Msg, today: string): string {
  if (!x.on) return "";
  const ago = dayNo(today) - dayNo(x.on);
  if (ago <= 0) return x.at ? clock(x.at) : "Today";
  if (ago < 7) return x.at ? `${weekday(x.on)} ${clock(x.at)}` : weekday(x.on);
  return x.on.slice(0, 4) === today.slice(0, 4) ? dm(x.on) : `${dm(x.on)} ${x.on.slice(0, 4)}`;
}
/** On the open message: the day in full, and the time when it is known. */
export function whenFull(x: Msg): string {
  if (!x.on) return "Not sent";
  const day = `${weekday(x.on)} ${+x.on.slice(8)} ${MONTHS[+x.on.slice(5, 7) - 1]} ${x.on.slice(0, 4)}`;
  return x.at ? `${day}, ${clock(x.at)}` : day;
}
/** The headings the list is cut into, as Outlook cuts a mailbox by date. A week starts on Sunday. */
export function groupOf(x: Msg, today: string): string {
  if (!x.on) return "Not sent";
  const ago = dayNo(today) - dayNo(x.on), dow = new Date(today + "T12:00:00Z").getUTCDay();
  return ago <= 0 ? "Today" : ago === 1 ? "Yesterday" : ago <= dow ? "This week" : ago <= dow + 7 ? "Last week" : x.on.slice(0, 7) === today.slice(0, 7) ? "Earlier this month" : "Older";
}

/** The Filter menu. A line is drawn before each of FILTER_BREAKS: read or not, what happened, where it came from. */
export const FILTERS = ["All messages", "Unread", "Read by them", "Not read by them", "Came back", "Replied", "Bounced", "In Roam", "Email", "AI", "Help chat"] as const;
export type Filter = (typeof FILTERS)[number];
export const FILTER_BREAKS: readonly string[] = ["Unread", "Came back", "In Roam"];
export function passes(x: Msg, f: Filter, tracked: boolean): boolean {
  if (f === "All messages") return true;
  if (f === "Unread") return !!x.unread;
  if (f === "Read by them") return seenOf(x) === "Yes";
  if (f === "Not read by them") return seenOf(x) === "No";
  if (f === "Came back") return x.kind === "sent" && tracked && cameBack(x);
  if (f === "Replied") return !!x.answered;
  if (f === "Bounced") return x.kind !== "in" && bounced(x);
  return sourceOf(x) === f;
}
/** The tab beside All: his own unread in the Inbox, theirs everywhere else. */
export const secondTab = (list: string): string => (list === "Inbox" ? "Unread" : "Not read");

export type SortBy = "date" | "person" | "subject" | "by" | "what";
export interface Shown { list: string; filter: Filter; /** The tab beside All is on. */ second: boolean; /** What was typed in the search, lower case. */ lower: string; by: SortBy; oldest: boolean; /** The list is wide enough for columns, so a heading can sort it. */ cols: boolean; tracked: boolean }
/** The rows of a folder. A search looks in every folder, as Outlook's does. */
export function msgRows(all: Msg[], o: Shown): Msg[] {
  const r = all.filter((x) => passes(x, o.filter, o.tracked) && (o.lower ? `${x.name} ${x.email ?? ""} ${x.subject ?? ""} ${x.body} ${x.about?.name ?? ""}`.toLowerCase().includes(o.lower)
    : inMsgList(x, o.list) && (!o.second || (o.list === "Inbox" ? !!x.unread : seenOf(x) === "No"))));
  const key = o.cols ? { date: null, person: (x: Msg) => x.name, subject: (x: Msg) => (isChat(x) ? x.body : subjectLine(x)), by: sourceOf, what: (x: Msg) => outcomeOf(x, o.tracked) }[o.by] : null;
  // Blanks go last whichever way a column runs.
  r.sort(key ? (a, b) => (key(a) ? 0 : 1) - (key(b) ? 0 : 1) || key(a).localeCompare(key(b)) || newest(a, b) : newest);
  return o.oldest ? r.reverse() : r;
}
/** As Outlook counts: the Inbox says how many wait for him; Drafts and Bounced say how many they hold; the rest say nothing. */
export const countOf = (all: Msg[], list: string): number => (list === "Inbox" ? all.filter((x) => x.kind === "in" && x.unread).length : list === "Drafts" || list === "Bounced" ? all.filter((x) => inMsgList(x, list)).length : 0);

/** The line under the open message's heading, like Outlook's "You replied on…": only what is known. */
export function noteOf(x: Msg, tracked: boolean): { text: string; bad?: boolean } | null {
  const day = (at: string) => dm(dayIn(at));
  if (x.kind === "waiting") return { text: `Not sent yet. It goes by ${sourceOf(x)}.` };
  if (bounced(x)) return { text: x.mail === "complained" ? "Marked as spam." : "This email did not arrive.", bad: true };
  if (x.kind === "in") return { text: x.answered ? `You replied ${day(x.answered)}.` : "You have not replied." };
  if (x.kind === "invite") return { text: x.joined ? `Joined ${day(x.joined)}.` : "Not joined yet." };
  const parts: string[] = [];
  if (seenOf(x)) parts.push(seenOf(x) === "Yes" ? "Read" : "Not read yet");
  if (tracked && cameBack(x)) parts.push(`Came back ${day(x.back!)}`);
  if (tracked && DONE[x.step] && didIt(x)) parts.push(`${cap(DONE[x.step])} ${day(x.did!)}`);
  if (tracked && x.from && !cameBack(x)) parts.push("Has not come back");
  return parts.length ? { text: `${parts.join(" · ")}.` } : null;
}

/** Who it is from, as the person saw it. */
export const fromOf = (x: Msg): string => (x.kind === "in" ? x.name : x.kind === "invite" ? `${x.by} via Roam` : FROM_NAME);
/** The short name on a conversation row. */
export const whoShort = (x: Msg): string => (x.kind === "in" ? (x.who ? firstName(x.who) : x.name) : x.kind === "invite" ? (x.by ?? "Someone").split(" ")[0] : "You");
/** Everything else to and from the same person, newest first: Outlook's conversation. Drafts are not part of it. */
export function threadOf(all: Msg[], x: Msg): Msg[] {
  const same = (y: Msg) => (x.who ? y.who === x.who : !!x.email && y.email === x.email);
  return all.filter((y) => y !== x && y.kind !== "waiting" && same(y)).sort(newest);
}

/** Which conversation a message belongs to, as classic Outlook groups them: one person's emails under one subject ("Re:" and "Fw:" aside), or their Help chat about one trip. Anything else stands alone. */
export function convKey(x: Msg): string {
  const p = x.who?.id ?? x.email ?? "";
  if (!p || x.kind === "invite" || x.kind === "waiting") return x.id;
  if (isChat(x)) return `${p}|chat|${x.trip ?? ""}`;
  if (x.channel !== "email") return x.id;
  const s = (x.subject ?? "").replace(/^(\s*(re|fw|fwd)\s*:\s*)+/i, "").trim().toLowerCase();
  return s ? `${p}|mail|${s}` : x.id;
}
/** The rest of one conversation, newest first. */
export function convOf(all: Msg[], x: Msg): Msg[] {
  const k = convKey(x);
  return all.filter((y) => y !== x && y.kind !== "waiting" && convKey(y) === k).sort(newest);
}

/** An email exactly as it arrived: the same builders that send it. Null for anything that was not an email. */
export function mailHtml(x: Msg): string | null {
  if (x.channel !== "email" || x.kind === "in" || x.fromBox) return null;
  const to = x.email ?? "";
  if (x.kind === "invite") return inviteMail({ to, url: "https://planwithroam.com/journey/…", senderName: x.by ?? "Someone", journey: x.about?.name ?? "A trip", start: x.about?.start, end: x.about?.end, cover: x.about?.cover }).html;
  const t = x.about;
  return adminMail({ to, subject: subjectLine(x), body: x.body, joined: x.who?.joined, trip: t ? { name: t.name, dates: t.start ? `${rangeLabel(t.start, t.end ?? t.start)} ${(t.end ?? t.start).slice(0, 4)}` : null, cover: t.cover } : null, stop: "https://planwithroam.com/stop" }).html;
}

/** From this width the list is in columns; narrower, each message is stacked on two or three lines. */
export const COLS_FROM = 540;
/** How wide the list is: what he dragged it to, kept between 300 and what leaves the reading pane 340. */
export function listWidth(want: number | null, page: number, roomy: boolean): number {
  return Math.min(Math.max(320, page - 200 - 340), Math.max(300, want ?? (roomy ? 640 : 390)));
}
