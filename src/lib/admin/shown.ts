/** What the admin's screens and the owner's connector tools both say (24 Dec 2026): one wording, one order, one count. */
import { STOPS, neverIn, nextStep, numbers, ready, type Model, type Person, type Who } from "./model";
import { dm } from "./period";

export const dollars = (cents: number) => `${cents < 0 ? "-" : ""}$${Math.abs(Math.round(cents / 100)).toLocaleString("en-CA")}`;
export const exact = (cents: number) => `${cents < 0 ? "-" : ""}$${(Math.abs(cents) / 100).toLocaleString("en-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const onText = (p: Person, today: string) => (!p.last ? "Never" : p.last === today ? "Today" : dm(p.last));
export const nextText = (p: Person, today: string) => (p.skip ? "Not now" : p.messaged ? "✓ Sent" : p.why === "Suspicious" ? (p.blocked ? "–" : "Decide") : nextStep(p, today)?.do ?? "–");

export type Metric = "New sign-ups" | "Active users" | "Came back" | "New customers";
export const METRICS: Metric[] = ["New sign-ups", "Active users", "Came back", "New customers"];
/** Most recent first (28 Dec 2026, Brennan): the lists behind New sign-ups and Active users came in no order at all. */
const newest = (list: Person[], when: (p: Person) => string): Person[] => list.slice().sort((a, b) => when(b).localeCompare(when(a)) || a.label.localeCompare(b.label));
/** One number for a period, and the people behind it. */
export function metric(m: Model, k: Metric, per: string, who: Who, viewed: string): { v: number; text: string; people: [Person, string][] } {
  const n = numbers(m, per, who, viewed), on = (p: Person) => (p.last ? `Last active ${p.last === m.today ? "today" : dm(p.last)}` : neverIn(p));
  if (k === "New sign-ups") return { v: n.joined.length, text: n.joined.length.toLocaleString("en-CA"), people: newest(n.joined, (p) => p.joined).map((p) => [p, `Joined ${dm(p.joined)}`]) };
  if (k === "Active users") return { v: n.used.length, text: n.used.length.toLocaleString("en-CA"), people: newest(n.used, (p) => p.last ?? "").map((p) => [p, on(p)]) };
  if (k === "New customers") return { v: n.customers.length, text: n.customers.length.toLocaleString("en-CA"), people: n.customers.map((p) => [p, exact(n.sales.filter((s) => s.user === p.id).reduce((a, s) => a + s.amount, 0))]) };
  const v = n.placed.length ? Math.round((n.back.length / n.placed.length) * 100) : 0, came = new Set(n.back);
  return { v, text: `${v}%`, people: n.placed.slice().sort((a, b) => +came.has(b) - +came.has(a)).map((p) => [p, came.has(p) ? `Planned on ${p.worked.length} days` : "Planned on one day"]) };
}

/** A finger moved this far: -1 back, 1 on, 0 when it was a scroll or a tap. Left goes on, as turning a page does. */
export const swiped = (dx: number, dy: number): -1 | 0 | 1 => (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 2 ? 0 : dx < 0 ? 1 : -1);
/** The tile after this one, or before it, going round. */
export const nextMetric = (k: Metric, by: number): Metric => METRICS[(METRICS.indexOf(k) + by + METRICS.length) % METRICS.length];

/** The lines behind a graph: 0 up to a round number at or above the tallest bar, in at most 5 even steps. `most` stops a percentage at 100. */
export function axis(top: number, most = Infinity): number[] {
  const t = Math.max(1, Math.min(Math.ceil(top), most)), pow = Math.pow(10, Math.floor(Math.log10(t)));
  const step = [0.2, 0.5, 1, 2, 5, 10].map((x) => x * pow).find((x) => Number.isInteger(x) && Math.ceil(t / x) <= 5) ?? t;
  return Array.from({ length: Math.ceil(t / step) + 1 }, (_, i) => i * step);
}

/** The order of a list on People: Plan by who leaves first, Everyone by newest, the rest by who was on last. */
export const peopleOrder = (list: string) => (a: Person, b: Person): number =>
  (list === "Plan" ? (a.main?.start ?? "9999").localeCompare(b.main?.start ?? "9999") : list === "Everyone" ? b.joined.localeCompare(a.joined) : (b.last ?? "").localeCompare(a.last ?? "")) || a.label.localeCompare(b.label);

/** The most messages one yes can send. */
export const MOST = 200;
/** Who "Approve all" sends to on this list. */
export const approvable = (rows: Person[], list: string, today: string): Person[] => ((STOPS as readonly string[]).includes(list) ? rows.filter((p) => ready(p, today)).slice(0, MOST) : []);

export type By = "app" | "email" | "ai";
/** How a message can reach them. Someone who never signed in can't see one inside Roam: theirs is an email, unless they asked for none. */
export const waysTo = (p: Person): By[] => (p.ignored ? [] : ["app", "email", "ai"] as const).filter((by) => (by === "email" ? !p.noEmail && (!!p.email || !p.in) : p.in && (by === "app" || p.ai)));

export const planText = (plan: string) => (plan === "year" ? "Year pass" : "One trip");
