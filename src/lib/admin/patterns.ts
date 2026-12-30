import { daysBetween } from "./period";
import { sittings, type RawChange } from "./activity";
import type { Person } from "./model";

/**
 * Facts for spotting where people stall (29 Dec 2026, for the admin connector): what each stuck person did,
 * a tally across them, and how each week's sign-ups got on. Counts only; nothing here judges or guesses.
 */
export interface Did { sittings: number; minutes: number; added: number; saved: number; moved: number; changed: number; removed: number; by_their_ai: number; last_change: string | null }

/** What one person's stop changes add up to. */
export function did(changes: RawChange[]): Did {
  const s = sittings(changes), sum = (k: "added" | "saved" | "moved" | "changed" | "removed") => s.reduce((n, x) => n + x[k], 0);
  return {
    sittings: s.length, minutes: Math.round(s.reduce((n, x) => n + (x.to - x.from), 0) / 60000), added: sum("added"), saved: sum("saved"), moved: sum("moved"), changed: sum("changed"), removed: sum("removed"),
    by_their_ai: s.filter((x) => x.ai).length, last_change: s.length ? new Date(Math.max(...s.map((x) => x.to))).toISOString() : null,
  };
}

type Lite = Pick<Person, "in" | "active" | "ai" | "errors" | "source" | "trips">;
/** How many of these people share each thing. */
export function inCommon(rows: { p: Lite; did: Did | null }[]) {
  const n = (f: (r: { p: Lite; did: Did | null }) => boolean) => rows.filter(f).length, from: Record<string, number> = {};
  for (const r of rows) { const k = r.p.source ?? "not recorded"; from[k] = (from[k] ?? 0) + 1; }
  return {
    people: rows.length, never_signed_in: n((r) => !r.p.in), used_roam_one_day_or_less: n((r) => r.p.active.length <= 1), no_trip: n((r) => !r.p.trips.length),
    connected_an_ai: n((r) => r.p.ai), hit_an_error_in_30_days: n((r) => r.p.errors > 0),
    changed_nothing_in_60_days: n((r) => !!r.did && r.did.sittings === 0), added_a_stop: n((r) => !!r.did && r.did.added > 0), only_saved_places: n((r) => !!r.did && r.did.added === 0 && r.did.saved > 0),
    removed_more_than_they_added: n((r) => !!r.did && r.did.removed > r.did.added + r.did.saved), came_from: from,
  };
}

/** The Monday of a date's week, as a date. */
export function weekOf(day: string): string {
  const d = new Date(`${day.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

type Joiner = Pick<Person, "joined" | "in" | "active" | "trips" | "paid">;
/** Each week's sign-ups, newest first, and how far they got. A week under 7 days old can't have "came back" yet. */
export function cohorts(people: Joiner[], today: string, weeks: number) {
  const first = weekOf(new Date(Date.parse(`${today}T00:00:00Z`) - (weeks - 1) * 7 * 86400000).toISOString().slice(0, 10)), by = new Map<string, Joiner[]>();
  for (const p of people) { const w = weekOf(p.joined); if (w >= first && w <= today) by.set(w, [...(by.get(w) ?? []), p]); }
  return Array.from(by.entries()).sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([week, ps]) => {
    const n = (f: (p: Joiner) => boolean) => ps.filter(f).length, settled = daysBetween(week, today) >= 13;
    return {
      week_of: week, signed_up: ps.length, signed_in: n((p) => p.in), made_a_trip: n((p) => p.trips.length > 0), planned_something: n((p) => p.trips.some((t) => t.planned + t.saved > 0)),
      planned_on_two_days: n((p) => new Set(p.trips.flatMap((t) => t.worked)).size >= 2),
      came_back_a_week_later: settled ? n((p) => p.active.some((d) => daysBetween(p.joined.slice(0, 10), d) >= 7)) : null, paid: n((p) => p.paid),
    };
  });
}

/** The same error is the same first line with its numbers and ids taken out, so "chunk 12" and "chunk 48" are one. */
export const errorKey = (message: string) => message.split("\n")[0].replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, "…").replace(/\d+/g, "N").slice(0, 160);
/** Errors grouped, the one that hit the most people first: how often, how many people, on which screens, and when last. */
export function errorGroups(rows: { user: string; at: string; message: string; screen: string }[]) {
  const by = new Map<string, { example: string; times: number; users: Set<string>; screens: Map<string, number>; last: string; first: string }>();
  for (const e of rows) {
    const k = errorKey(e.message); let g = by.get(k);
    if (!g) { g = { example: e.message, times: 0, users: new Set(), screens: new Map(), last: e.at, first: e.at }; by.set(k, g); }
    g.times++; g.users.add(e.user); g.screens.set(e.screen, (g.screens.get(e.screen) ?? 0) + 1);
    if (e.at > g.last) g.last = e.at; if (e.at < g.first) g.first = e.at;
  }
  return Array.from(by.values()).sort((a, b) => b.users.size - a.users.size || b.times - a.times)
    .map((g) => ({ error: g.example, times: g.times, people: g.users.size, screens: Array.from(g.screens.entries()).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([screen, times]) => ({ screen, times })), first: g.first, last: g.last, user_ids: Array.from(g.users).slice(0, 20) }));
}

type Seen = { user: string; from: string; to: string; screens: Record<string, number> };
const minutesOf = (v: Seen) => Math.max(0, Math.round((Date.parse(v.to) - Date.parse(v.from)) / 60000));
const middle = (ns: number[]) => { const s = ns.slice().sort((a, b) => a - b); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : Math.round((s[s.length / 2 - 1] + s[s.length / 2]) / 2)) : 0; };
/** One person's visits added up. */
export const timeIn = (visits: Seen[]) => ({ visits: visits.length, minutes: visits.reduce((n, v) => n + minutesOf(v), 0), longest_minutes: visits.reduce((n, v) => Math.max(n, minutesOf(v)), 0) });
/** How Roam is used across visits: how many, how long, and for each kind of screen how many visits and people opened it. */
export function usage(visits: Seen[]) {
  const screens = new Map<string, { visits: number; users: Set<string>; times: number }>(), people = new Set(visits.map((v) => v.user)), lens = visits.map(minutesOf);
  for (const v of visits) for (const [k, n] of Object.entries(v.screens)) {
    let s = screens.get(k); if (!s) { s = { visits: 0, users: new Set(), times: 0 }; screens.set(k, s); }
    s.visits++; s.users.add(v.user); s.times += n;
  }
  return {
    visits: visits.length, people: people.size, minutes: lens.reduce((a, b) => a + b, 0), typical_visit_minutes: middle(lens), visits_under_a_minute: lens.filter((m) => m < 1).length,
    visits_per_person: people.size ? Math.round((visits.length / people.size) * 10) / 10 : 0,
    screens: Array.from(screens.entries()).sort((a, b) => b[1].visits - a[1].visits).map(([screen, s]) => ({ screen, visits_that_opened_it: s.visits, people_who_opened_it: s.users.size, times_opened: s.times })),
  };
}
