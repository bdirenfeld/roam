/**
 * What the admin's screens say about people and trips (24 Dec 2026). Pure: the database hands over one snapshot
 * (admin_snapshot, migration 041) and everything on screen is worked out here.
 */
import { SAMPLE_TITLE } from "@/lib/sampleTrip/itinerary";
import type { Lives } from "./lives";
import { wordingFor, type Wording } from "./wording";
import { countryName } from "@/lib/alerts/countries";
import { WARNING, type SnapAlert } from "./alerts";
import { daysBetween, dm, monthsIn, shareOf, span, within, rangeLabel } from "./period";

export interface SnapPerson {
  id: string; name: string | null; email: string | null; joined: string; in: boolean; /** Clicked the link in the sign-up email (migration 047); Google sign-ins always have. */ confirmed?: boolean; active: string[]; home: string | null; ai: boolean; errors: number;
  flag: "flagged" | "cleared" | null; blocked: string | null; skipped: string | null; skippedAt: string | null; repliesDone: string | null; note: string | null;
  lives?: Lives;
  /** Where they came from (lib/signin/source), for people who joined since it was kept. */
  source?: string;
  /** They pressed "Stop emails from Roam" (lib/admin/stop). */
  noEmail?: boolean;
  /** When they pressed Stop emails, and when an email to them bounced (lib/admin/stop). */ stoppedOn?: string | null; bouncedOn?: string | null;
  /** Ignored since (migration 049): a test account, family, the owner's other account. Left out of every stuck list, count and message until it is cleared. */
  ignored?: string | null; ignoreReason?: string | null;
  /** Why they were blocked (migration 050): the reason given, or the pattern that took them. */
  blockReason?: string | null;
}
export interface SnapTrip {
  id: string; owner: string; title: string | null; place: string | null; start: string | null; end: string | null; made: string; cover: string | null; party: number | null;
  archived: boolean; days: number; filled: number; planned: number; saved: number; worked: string[]; flight: boolean; stay: boolean; /** On a cruise the ship is the stay. */ ship?: boolean;
}
export interface Sale { user: string; plan: string; amount: number; currency: string | null; on: string }
export interface Cost { month: string; what: string; amount: number; currency: string }
/** Something Brennan sent someone. `read` = they closed it, answered it or used its button. */
export interface SnapMessage { id: string; user: string; trip: string | null; step: string; channel: string; /** An email's. */ subject?: string | null; /** The moment it went. */ at?: string | null; /** What the mail service said of an email: delivered, bounced, complained. */ mail?: string | null; body: string; status: string; on: string; read: boolean;
  /** From admin_tracking (lib/admin/results): when it reached them, and the first time they opened Roam and did what it asked after that. */
  wording?: string | null; from?: string | null; back?: string | null; did?: string | null }
export interface Snapshot {
  people: SnapPerson[]; trips: SnapTrip[]; guests: { user: string; trip: string }[]; sales: Sale[]; costs: Cost[];
  messages: SnapMessage[]; replies: { user: string; trip: string | null; body: string; at: string }[];
  /** Migration 042 is in, so what happened after a message is known. */
  tracked?: boolean;
  /** Travel warnings waiting for a yes. */ alerts?: SnapAlert[];
  /** The Help chat, both sides: what people wrote and what he answered (the Messages page). */
  help?: { id: string; user: string; trip: string | null; admin: boolean; body: string; at: string; /** They opened his answer. */ read?: boolean }[];
  /** Email sent to admin@planwithroam.com (lib/admin/mailbox). */
  mail?: { id: string; from: string; name: string; subject: string; body: string; at: string; read: boolean; answered?: string | null; replies?: { at: string; body: string }[] }[];
  /** The email Roam sends when a host invites someone to a trip. */
  invites?: { id: string; trip: string; email: string; by: string; at: string; joined: string | null; mail?: string | null }[];
}

/** One each, in the order people use Roam. */
export const STOPS = ["Sign in", "First trip", "Plan", "Next trip"] as const;
export type Stop = (typeof STOPS)[number];
export type Why = Stop | "Suspicious" | "Guests" | "Doing well" | "Ignored";
export const STEPS = ["Signed up", "Sign in", "First trip", "Plan", "Travel", "Next trip"] as const;
export type Phase = "Away now" | "Upcoming" | "Past" | "No dates";

export interface Trip extends SnapTrip { name: string; country: string; who: Person; phase: Phase; empty: number; last: string }
export interface PersonAlert extends SnapAlert { /** The trip's. */ name: string }
export interface Person extends SnapPerson {
  alerts: PersonAlert[];
  label: string; trips: Trip[]; last: string | null; sample: boolean; guestOn: string | null; paid: boolean;
  why: Why; main: Trip | null; reached: number; worked: string[]; suspicion: string | null; skip: boolean; messages: SnapMessage[]; messaged: SnapMessage | null;
  /** Wrote in Help and Brennan hasn't marked it done: theirs is his to answer. */ wrote: boolean;
  /** The owner's own second account or family: carries the owner's family name. Autopilot never writes to them. */ own: boolean;
  /** The trip they are on today, their own or one they are a guest on. */
  now: SnapTrip | null;
}
export interface Model { today: string; first: string; people: Person[]; trips: Trip[]; sales: Sale[]; costs: Cost[]; byId: Map<string, Person>; tracked: boolean }

/** Quiet for this long after one day of planning = stuck. */
export const QUIET_DAYS = 14;
/** What someone did after a message is counted for this long (lib/admin/results). */
export const SENT_DAYS = 14;
/** Planning and what comes after belong to one trip; signing in and starting belong to the person. */
const PER_TRIP: readonly string[] = ["Plan", "Next trip"];
/**
 * Asked once (25 Dec 2026): the same step is never sent twice, and for Plan and Next trip that means the same trip
 * (one sent about no trip in particular counts for all of them).
 * It used to come round again every 14 days, for ever.
 */
export const askedBefore = (x: { step: string; trip?: string | null }, step: string, trip: string | null | undefined): boolean =>
  x.step === step && (!PER_TRIP.includes(step) || x.trip == null || x.trip === (trip ?? null));
/** Leaving within this many days with empty days = stuck. */
export const SOON_DAYS = 42;
/** Worked on within this many days = still planning, leave them alone. */
export const BUSY_DAYS = 7;
/** Home for less than this: leave them alone. */
export const JUST_BACK_DAYS = 30;

/** "Tuscany, Italy" → "Italy"; "Iceland" → "Iceland". */
export const countryOf = (place: string | null): string => (place ?? "").split(",").map((s) => s.trim()).filter(Boolean).pop() ?? "";

const RUDE = /fuck|shit|cunt|nigg|faggot|porn/i;
export const THROWAWAY = /@(mailinator|guerrillamail|10minutemail|tempmail|temp-mail|yopmail|trashmail|sharklasers|getnada|dispostable)\./i;

export function phaseOf(t: Pick<SnapTrip, "start" | "end">, today: string): Phase {
  if (!t.start) return "No dates";
  if ((t.end ?? t.start) < today) return "Past";
  return t.start <= today ? "Away now" : "Upcoming";
}

/**
 * Is planning this trip stuck? Brennan's rule, 24 Dec 2026: planned on one day only and then quiet for two weeks,
 * or leaving within six weeks with fewer than half its days planned (29 Dec 2026: a few empty days before a trip
 * are rest days, sea days, travel days; his dad's cruise, 10 of 12 planned, was flagged). Going quiet when the trip is far off is normal.
 */
export function planStuck(t: Pick<SnapTrip, "start" | "end" | "days" | "filled" | "worked" | "made">, today: string): boolean {
  const phase = phaseOf(t, today);
  if (phase === "Past" || phase === "Away now" || t.days - t.filled <= 0) return false;
  const last = t.worked[t.worked.length - 1] ?? t.made;
  // Leaving soon: under half planned, and nobody has worked on it for a week. Someone just in there planning isn't stuck.
  if (t.start && daysBetween(today, t.start) <= SOON_DAYS) return t.filled / t.days < 0.5 && daysBetween(last, today) >= BUSY_DAYS;
  return t.worked.length <= 1 && daysBetween(last, today) >= QUIET_DAYS;
}

/**
 * Where a person is in the loop (28 Dec 2026, Brennan: one column, one question). Always exactly one of five, and it
 * goes round: after a trip it is Next trip, then Plan again. Whether they need a nudge is a separate question
 * (kinds.needsAttention), so a flag, a guest seat or a quiet fortnight never changes the stage.
 */
export const STAGES = ["Sign in", "First trip", "Plan", "Travel", "Next trip"] as const;
export type Stage = (typeof STAGES)[number];
export function stageOf(p: Person): Stage {
  if (!p.in) return "Sign in";
  const live = p.trips.filter((t) => !t.archived), ahead = live.filter((t) => t.phase !== "Past");
  if (p.now) return "Travel";
  if (!ahead.length) return live.some((t) => t.phase === "Past") ? "Next trip" : "First trip";
  if (!p.trips.some((t) => t.planned + t.saved > 0)) return "First trip";
  return ahead.some((t) => !t.start || t.empty > 0) ? "Plan" : "Travel";
}

function whyOf(p: Person, today: string): { why: Why; main: Trip | null } {
  const live = p.trips.filter((t) => !t.archived);
  const ahead = live.filter((t) => t.phase !== "Past").sort((a, b) => (a.start ?? "9999").localeCompare(b.start ?? "9999"));
  const done = p.trips.filter((t) => t.phase === "Past").sort((a, b) => (b.end ?? "").localeCompare(a.end ?? ""));
  const main = ahead[0] ?? done[0] ?? p.trips[0] ?? null;
  // Ignored comes first: nothing else is asked of them.
  if (p.ignored) return { why: "Ignored", main };
  if (p.suspicion) return { why: "Suspicious", main };
  if (!p.in) return { why: "Sign in", main };
  if (!p.trips.length) return { why: p.guestOn ? "Guests" : "First trip", main };
  // Someone who is away is never stuck, whatever else they have started, on their own trip or as a guest.
  if (p.now) return { why: "Doing well", main };
  if (ahead.length) {
    if (!p.trips.some((t) => t.planned + t.saved > 0)) return { why: "First trip", main };
    const stuck = ahead.find((t) => planStuck(t, today));
    return stuck ? { why: "Plan", main: stuck } : { why: "Doing well", main };
  }
  if (!done.length) return { why: "Doing well", main };
  return { why: daysBetween(done[0].end ?? done[0].start!, today) < JUST_BACK_DAYS ? "Doing well" : "Next trip", main: done[0] };
}

/** How far they have got, as an index into STEPS. */
function reachedOf(p: Person, today: string): number {
  const half = (t: Trip) => t.days > 0 && t.filled / t.days >= 0.5;
  if (!p.in) return 0;
  if (!p.trips.some((t) => t.planned + t.saved > 0)) return 1;
  if (!p.trips.some(half)) return 2;
  if (!p.trips.some((t) => half(t) && !!t.start && t.start <= today)) return 3;
  return p.trips.length > 1 ? 5 : 4;
}

const maxOf = (days: (string | null | undefined)[]) => days.reduce<string | null>((a, b) => (b && (!a || b > a) ? b : a), null);

/** Brennan's own account is left out: these are the people using Roam. */
/** The owners' family names, from their own accounts. Short ones are left out: too many strangers share them. */
export const familyNames = (owners: { name: string | null }[]): string[] => owners.map((o) => (o.name ?? "").trim().split(/\s+/).pop()!.toLowerCase()).filter((w) => /^[a-z]{5,}$/.test(w));
/** Carries an owner's family name, in their name or their email address. */
export const isOwn = (p: { name: string | null; email: string | null }, family: readonly string[]): boolean =>
  family.some((f) => (p.name ?? "").toLowerCase().split(/[^a-z]+/).includes(f) || (p.email ?? "").toLowerCase().includes(f));
export function buildModel(s: Snapshot, today: string, leaveOut: readonly string[]): Model {
  const out = new Set(leaveOut), byId = new Map<string, Person>(), titles = new Map(s.trips.map((t) => [t.id, t]));
  const guest = new Map(s.guests.map((g) => [g.user, titles.get(g.trip)?.title ?? "a trip"]));
  const sales = s.sales.filter((x) => !out.has(x.user)), paid = new Set(sales.map((x) => x.user));
  const family = familyNames(s.people.filter((p) => out.has(p.id)));
  for (const p of s.people) {
    if (out.has(p.id)) continue;
    const label = p.name || p.email || "Someone";
    const suspicion = p.blocked ? "Blocked" : p.flag === "cleared" ? null : p.flag === "flagged" ? "Flagged by you"
      : RUDE.test(label) || RUDE.test(p.email ?? "") ? "Offensive name" : THROWAWAY.test(p.email ?? "") ? "Throwaway email address" : null;
    byId.set(p.id, { ...p, label, suspicion, trips: [], last: maxOf(p.active), sample: false, guestOn: guest.get(p.id) ?? null, paid: paid.has(p.id), why: "Doing well", main: null, reached: 0, worked: [], skip: false, wrote: false, own: isOwn(p, family), messages: [], messaged: null, now: null, alerts: [] });
  }
  const trips: Trip[] = [];
  for (const t of s.trips) {
    const who = byId.get(t.owner);
    if (!who) continue;
    if (t.title === SAMPLE_TITLE) { who.sample = true; continue; }
    const worked = t.worked.slice().sort();
    const trip: Trip = { ...t, worked, name: t.title || t.place || "Untitled", country: countryOf(t.place), who, phase: phaseOf(t, today), empty: Math.max(0, t.days - t.filled), last: worked[worked.length - 1] ?? t.made };
    who.trips.push(trip); trips.push(trip);
  }
  for (const x of s.messages) byId.get(x.user)?.messages.push(x);
  for (const r of s.replies) { const p = byId.get(r.user); if (p && !p.ignored && r.at > (p.repliesDone ?? "")) p.wrote = true; }
  for (const a of s.alerts ?? []) {
    const p = byId.get(a.user), t = p?.trips.find((x) => x.id === a.trip);
    if (p && t && !p.suspicion && !p.ignored && !t.archived && (t.phase === "Upcoming" || t.phase === "Away now")) p.alerts.push({ ...a, name: t.name });
  }
  const awayOn = (t: SnapTrip | undefined) => (t && !t.archived && t.title !== SAMPLE_TITLE && phaseOf(t, today) === "Away now" ? t : null);
  for (const g of s.guests) { const p = byId.get(g.user); if (p) p.now = awayOn(titles.get(g.trip)) ?? p.now; }
  const people = Array.from(byId.values());
  for (const p of people) {
    p.now = p.trips.find((t) => awayOn(t)) ?? p.now;
    p.worked = Array.from(new Set(p.trips.flatMap((t) => t.worked))).sort();
    Object.assign(p, whyOf(p, today));
    p.reached = reachedOf(p, today);
    p.skip = !!p.skipped && p.skipped === p.why;
    p.messages.sort((a, b) => b.on.localeCompare(a.on));
    p.messaged = p.messages.find((x) => askedBefore(x, p.why, p.main?.id)) ?? null;
  }
  const first = people.reduce((a, p) => (p.joined < a ? p.joined : a), today);
  return { today, first, people, trips, sales, costs: s.costs, byId, tracked: !!s.tracked };
}

// ── The numbers ────────────────────────────────────────────────────────────
export const WHO = ["Everyone", "New sign-ups", "Paying", "Free"] as const;
export type Who = (typeof WHO)[number];
export const matches = (p: Person, who: Who, per: string) => who === "Everyone" || (who === "New sign-ups" ? within(per, p.joined) : who === "Paying" ? p.paid : !p.paid);

/** Stripe keeps 2.9% + 30 cents of a Canadian card. Cents in, cents out. */
export const stripeCut = (cents: number) => Math.round(cents * 0.029 + 30);

export interface Numbers {
  revenue: number; costs: number; sales: Sale[]; joined: Person[]; used: Person[]; placed: Person[]; back: Person[]; customers: Person[];
}
/** Each period's numbers, worked out once per snapshot: the dashboard asks for the same months again on every tap. */
const done = new WeakMap<Model, Map<string, Numbers>>();
export function numbers(m: Model, per: string, who: Who, viewed: string = per): Numbers {
  let kept = done.get(m);
  if (!kept) done.set(m, (kept = new Map()));
  const key = `${per} ${who}${who === "New sign-ups" ? ` ${viewed}` : ""}`, had = kept.get(key);
  if (had) return had;
  const n = workOut(m, per, who, viewed);
  kept.set(key, n);
  return n;
}
function workOut(m: Model, per: string, who: Who, viewed: string): Numbers {
  // The dates are worked out once, not once per person.
  const [a, b] = span(per), [va, vb] = span(viewed), during = (d: string) => d >= a && d <= b;
  const ok = (p: Person | undefined) => !!p && (who === "New sign-ups" ? p.joined >= va && p.joined <= vb : matches(p, who, viewed));
  const sales = m.sales.filter((s) => during(s.on) && ok(m.byId.get(s.user)));
  // Ignored people are not customers: they count in no sign-up, usage or came-back number. What they paid still counts as money.
  const joined = m.people.filter((p) => during(p.joined) && p.why !== "Suspicious" && p.why !== "Ignored" && ok(p));
  const placed = joined.filter((p) => p.trips.some((t) => t.planned + t.saved > 0));
  const inPeriod = new Set(monthsIn(per));
  return {
    revenue: sales.reduce((x, s) => x + s.amount, 0),
    costs: Math.round(m.costs.filter((c) => inPeriod.has(c.month.slice(0, 7))).reduce((x, c) => x + c.amount * shareOf(per, c.month.slice(0, 7), m.today), 0)
      + m.sales.filter((s) => during(s.on)).reduce((x, s) => x + stripeCut(s.amount), 0)),
    sales, joined, placed,
    used: m.people.filter((p) => ok(p) && p.why !== "Ignored" && p.active.some(during)),
    // Came back = planned on a second day. The best users do; most people stop after one (24 Dec 2026).
    back: placed.filter((p) => p.worked.length > 1),
    customers: Array.from(new Set(sales.map((s) => s.user))).map((id) => m.byId.get(id)!),
  };
}
/** "▲ 12% on 1–24 Nov". Null when there is nothing fair to compare with. */
export function change(now: number, was: number, bad = false): { text: string; good: boolean | null } | null {
  if (!was) return null;
  const d = Math.round(((now - was) / was) * 100);
  return d === 0 ? { text: "Same as", good: null } : { text: `${d > 0 ? "▲" : "▼"} ${Math.abs(d)}% on`, good: d > 0 !== bad };
}

// ── What a row says ────────────────────────────────────────────────────────
export function awayIn(t: Pick<Trip, "start" | "end" | "phase">, today: string): string {
  if (t.phase !== "Upcoming") return t.phase;
  const n = daysBetween(today, t.start!);
  return n === 1 ? "tomorrow" : n < 60 ? `in ${n} days` : `in ${Math.round(n / 30.4)} months`;
}
/**
 * Why someone has never been in (28 Dec 2026): most made an account with an email and password and have not
 * clicked the link in the email yet. "Never signed in" read as if something broke.
 */
export const neverIn = (p: { confirmed?: boolean }): string => (p.confirmed === false ? "Email not confirmed" : "Never signed in");
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
export function stateOf(p: Person): { text: string; act: boolean } {
  const t = p.main;
  switch (p.why) {
    case "Ignored": return { text: p.ignoreReason ? `Ignored: ${p.ignoreReason}` : "Ignored", act: false };
    case "Suspicious": return { text: p.suspicion!, act: !p.blocked };
    case "Sign in": return { text: neverIn(p), act: true };
    case "First trip": return { text: t ? "Nothing in it yet" : p.sample ? "Only the sample trip" : "No trip yet", act: true };
    case "Plan": return { text: `${p.trips.length > 1 ? `${t!.name}: ` : ""}${t!.empty} of ${plural(t!.days, "day")} empty`, act: true };
    case "Next trip": return { text: "Trip over", act: true };
    case "Guests": return { text: `Guest on ${p.guestOn}`, act: false };
    default: if (p.alerts.length) return { text: `${WARNING}: ${countryName(p.alerts[0].country)}`, act: true };
      return { text: p.now ? "On the trip" : t?.phase === "Past" ? "Just back" : "Doing well", act: false };
  }
}

const SITE = "https://planwithroam.com";
/** A business, a household or a shared login: no first name to use. */
const NOT_A_PERSON = /\b(manor|inc|ltd|llc|corp|company|travel|tours?|hotel|house|family|group|team|club|studio|agency|services?|admin|office|info)\b/i;
export const firstName = (p: Pick<Person, "label">) => (/^[A-Z][a-z]+( |$)/.test(p.label) && !NOT_A_PERSON.test(p.label) ? p.label.split(" ")[0] : "there");
const toGo = (t: Trip, today: string) => (t.start ? awayIn(t, today).replace(/^in /, "").replace("tomorrow", "1 day") + " to " : "");
/** Why they are stuck and what to say to them, in the wording this person gets (A or B). Null when there is nothing to say. */
export function nextStep(p: Person, today: string, wording: Wording = wordingFor(p.id, p.why)): { because: string; message: string; do: string; wording: Wording } | null {
  const t = p.main, hi = `Hi ${firstName(p)}, `, place = t && !/trip|weekend|holiday|vacation|birthday|honeymoon/i.test(t.name) ? t.name : "your trip";
  const b = wording === "B";
  switch (p.why) {
    case "Sign in": return { wording, do: "Help them sign in", because: p.confirmed === false ? "Signed up, email not confirmed." : "Signed up but never signed in.", message: b ? `${hi}your Roam account is ready and you haven't been in yet. Sign in here: ${SITE}\nIf something went wrong, reply and tell me.` : `${hi}it looks like you didn't get into Roam. You can try again here: ${SITE}\nReply to this if it doesn't work.` };
    case "First trip":
      return t ? { wording, do: "Help them start planning", because: `Made ${t.name} but added nothing to it.`, message: b ? `${hi}${t.name} is still empty. Do you want a first draft? Plan my trip can fill in the days: ${SITE}/trips/${t.id}/map?plan=1` : `${hi}I saw you started ${t.name}. Plan my trip can fill in the days for you: ${SITE}/trips/${t.id}/map?plan=1` }
        : { wording, do: "Ask where they're going", because: `Got in${p.sample ? " and has the sample trip," : ""} but never started a trip.`, message: b ? `${hi}do you have a trip coming up? Put in the place and dates, and Plan my trip can fill in the days: ${SITE}/trips/new` : `${hi}where are you going next? Pick a place and dates, and Plan my trip can fill in the days: ${SITE}/trips/new` };
    case "Plan": {
      const n = t!.planned + t!.saved, { filled, days, empty } = t!;
      const so = !filled ? (days === 1 ? "your day isn't planned yet" : `none of your ${days} days are planned yet`) : `${filled} of your ${days} days ${filled === 1 ? "is" : "are"} planned`;
      return { wording, do: `Help with ${plural(t!.empty, "empty day")}`, because: `Added ${plural(n, "thing")} to ${t!.name}, last active ${dm(t!.last)}. ${t!.start ? `They leave ${awayIn(t!, today)}.` : ""}`.trim(),
        // The countdown keeps the shape "11 days to Tuscany": note.ts counts it again on the day it is read.
        message: b ? `${hi}${so}${t!.start ? ` and it's ${toGo(t!, today)}${place}` : ""}. Plan my trip can fill in ${!filled ? (days === 1 ? "your day" : "the days") : empty === 1 ? "the last one" : "the rest"}: ${SITE}/trips/${t!.id}/map?plan=1`
          : `${hi}${t!.start ? `${toGo(t!, today)}${place}, and ` : ""}${t!.empty} of your ${plural(t!.days, "day")} ${t!.empty === 1 ? "is" : "are"} still open. Plan my trip can fill ${t!.empty === 1 ? "it" : "them"} in: ${SITE}/trips/${t!.id}/map?plan=1` };
    }
    case "Next trip": {
      // Roam knows the dates have passed, not that they went (Brennan, 24 Dec 2026): say only what the trip in Roam says.
      const what = place === "your trip" ? "your trip" : `your ${place} trip`, when = t!.start ? `was ${rangeLabel(t!.start, t!.end ?? t!.start)}` : "has passed";
      return { wording, do: "Ask where they're going next", because: `${t!.name} is over and there isn't another trip yet.`, message: b ? `${hi}${what} in Roam ${when}. Start the next one here: ${SITE}/trips/new` : `${hi}${what} in Roam ${when}. Where to next? ${SITE}/trips/new` };
    }
    default: return null;
  }
}

/** Has a message waiting for Brennan's yes. Someone who never signed in can't see one in Roam. */
export const ready = (p: Person, today: string): boolean => p.in && !p.skip && !p.messaged && !!nextStep(p, today);

/** The lists on People. */
export const IGNORED = "Ignored";
/** Ignored people are on their own list and no other. */
export const inList = (p: Person, list: string, today: string): boolean =>
  list === IGNORED ? !!p.ignored : p.ignored ? false : list === "Everyone" || (list === WARNING ? p.alerts.length > 0 : list === "New sign-ups" ? daysBetween(p.joined, today) <= 30 : list === "Paying" ? p.paid : p.why === list);

/** The lists on Trips. */
export const TRIP_LISTS = ["Needs help", "Away now", "Upcoming", "No dates", "Past", "Archived", "All"] as const;
export const tripInList = (t: Trip, list: string, today: string): boolean => {
  if (list === "All") return true;
  if (list === "Archived") return t.archived;
  if (t.archived) return false;
  return list === "Needs help" ? planStuck(t, today) : t.phase === list;
};
