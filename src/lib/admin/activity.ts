/**
 * What one person did lately, day by day, for their window in the admin (29 Dec 2026, mock approved:
 * https://claude.ai/artifact/D2JNc7YZ7BYYJ3WjYnyg74). Nothing new is recorded for it: the lines are read from
 * what Roam already keeps (trip_activity, app_opens, trips, documents, trip_invites, purchases). Changes made
 * close together on one trip are one line ("Planned Italy for 18 minutes"), so a busy hour is not sixty rows.
 * Times and days are the reader's own clock.
 */
export type RawChange = { /** Who made it: only read for a trip's own activity, where several people may have. */ who?: string; trip: string; action: string; source: string; at: string; status?: string | null; d0?: string | null; d1?: string | null; t0?: string | null; t1?: string | null };
export type RawActivity = {
  /** Changes to stops (cards) this person made, any order. */
  changes: RawChange[];
  /** Every trip named below: its title, and whose it is when it isn't this person's. */
  trips: Record<string, { title: string; owner: string | null }>;
  made: { trip: string; at: string }[];
  uploads: { trip: string | null; kind: string | null; at: string }[];
  shares: { trip: string; at: string }[];
  buys: { plan: string | null; at: string }[];
  /** The last time they had Roam open, one a day. */
  opens: { at: string }[];
  joined: { at: string; source: string | null } | null;
  /** Visits to Roam (app_visits, kept from 29 Dec 2026): when each began and was last seen, and how often each kind of screen was opened. */
  visits?: { from: string; to: string; screens: Record<string, number> }[];
  /** Set when this is ONE TRIP's activity (1 Jan 2027), not one person's: each line then says who, by these names, and leaves the trip's name out. */
  people?: Record<string, string>;
};
/** open: the sitting behind a line, for listing what was changed in it. minutes: how long it took, first change to last (or the whole visit). */
export type Line = { time: string; text: string; detail: string; ai?: boolean; minutes?: number; open?: { trip: string; from: string; to: string; ai: boolean; /** Whose changes, on a trip's activity. */ who?: string } };
/** total: the time that day, "32 min in Roam" where visits are kept, else "18 min planning". */
export type Day = { key: string; label: string; seen: string; total: string; lines: Line[] };

/** Changes this close together on one trip are one sitting. */
export const SITTING_GAP_MIN = 10;
/** A day shows this many lines, then "N more today". */
export const DAY_LINES = 4;
/** This many days show, then "Show earlier". */
export const DAYS_SHOWN = 3;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], WEEK = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const two = (n: number) => String(n).padStart(2, "0");
const keyOf = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
/** "4:12 pm", on the reader's clock. */
export const clock = (d: Date) => `${d.getHours() % 12 || 12}:${two(d.getMinutes())} ${d.getHours() < 12 ? "am" : "pm"}`;
const dayLabel = (d: Date, now: Date) => `${keyOf(d) === keyOf(now) ? "Today, " : ""}${WEEK[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() === now.getFullYear() ? "" : ` ${d.getFullYear()}`}`;
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** What one change was: a stop added to a day, a place saved to the map, moved (another day or time), changed, or removed. */
export function kindOf(c: Pick<RawChange, "action" | "status" | "d0" | "d1" | "t0" | "t1">): "added" | "saved" | "moved" | "changed" | "removed" {
  if (c.action === "create" || c.action === "restore") return c.status === "interested" && !c.d1 ? "saved" : "added";
  if (c.action === "remove" || c.action === "delete") return "removed";
  return (c.d0 ?? null) !== (c.d1 ?? null) || (c.t0 ?? null) !== (c.t1 ?? null) ? "moved" : "changed";
}
/** "18 minutes", "1 minute", "under a minute". */
export const lasted = (mins: number) => (mins >= 1 ? count(mins, "minute", "minutes") : "under a minute");
const SCREEN_WORDS: Record<string, string> = { journeys: "Journeys", day: "Day", map: "Map", plan: "Week", budget: "Budget", settings: "Settings", world: "World map", profile: "Profile", share: "Share", other: "Other" };
/** The screens of a visit in words, most opened first. */
export const screenWords = (screens: Record<string, number>): string[] => Object.entries(screens).sort((a, b) => b[1] - a[1]).map(([k]) => SCREEN_WORDS[k] ?? cap(k));

type Sitting = { trip: string; who?: string; ai: boolean; from: number; to: number; added: number; saved: number; moved: number; changed: number; removed: number };

/** Changes rolled into sittings: same trip, same hand (theirs or their AI's), no gap over ten minutes. */
export function sittings(changes: RawChange[]): Sitting[] {
  const rows = changes.map((c) => ({ c, t: Date.parse(c.at) })).filter((x) => Number.isFinite(x.t)).sort((a, b) => a.t - b.t);
  const open = new Map<string, Sitting>(), out: Sitting[] = [];
  for (const { c, t } of rows) {
    const ai = c.source === "mcp", k = `${c.trip}|${c.who ?? ""}|${ai}`;
    let s = open.get(k);
    if (!s || t - s.to > SITTING_GAP_MIN * 60000) { s = { trip: c.trip, who: c.who, ai, from: t, to: t, added: 0, saved: 0, moved: 0, changed: 0, removed: 0 }; open.set(k, s); out.push(s); }
    s.to = t;
    s[kindOf(c)]++;
  }
  return out;
}

const sittingLine = (s: Sitting, trips: RawActivity["trips"], people?: RawActivity["people"]): Line => {
  if (people) {
    // A trip's own activity: who, and what they did to it.
    const who = (s.who && people[s.who]) || "Someone", mins = Math.round((s.to - s.from) / 60000);
    const parts = [s.added && `added ${count(s.added, "stop", "stops")}`, s.saved && `saved ${count(s.saved, "place", "places")}`, s.moved && `moved ${s.moved}`, s.changed && `changed ${s.changed}`, s.removed && `removed ${s.removed}`].filter(Boolean) as string[];
    return { time: clock(new Date(s.from)), text: s.ai ? `${who}'s AI changed the plan` : `${who} planned for ${lasted(mins)}`, detail: cap(parts.join(", ")) + (s.ai ? ` in ${lasted(mins)}` : ""), minutes: mins, open: { trip: s.trip, from: new Date(s.from).toISOString(), to: new Date(s.to).toISOString(), ai: s.ai, who: s.who }, ...(s.ai ? { ai: true } : {}) };
  }
  const t = trips[s.trip], name = t?.title || "a trip that is gone", mins = Math.round((s.to - s.from) / 60000);
  const parts = [s.added && `added ${count(s.added, "stop", "stops")}`, s.saved && `saved ${count(s.saved, "place", "places")}`, s.moved && `moved ${s.moved}`, s.changed && `changed ${s.changed}`, s.removed && `removed ${s.removed}`].filter(Boolean) as string[];
  const text = s.ai ? `Their AI changed ${name}` : t?.owner ? `Changed ${name}, ${t.owner}'s trip` : `Planned ${name} for ${lasted(mins)}`;
  const detail = cap(parts.join(", ")) + (s.ai || t?.owner ? ` in ${lasted(mins)}` : "");
  return { time: clock(new Date(s.from)), text, detail, minutes: mins, open: { trip: s.trip, from: new Date(s.from).toISOString(), to: new Date(s.to).toISOString(), ai: s.ai }, ...(s.ai ? { ai: true } : {}) };
};

const PLAN_WORDS: Record<string, string> = { trip: "Bought one more trip", year: "Bought a year pass" };
const KIND_WORDS: Record<string, string> = { flight: "Flight", hotel: "Hotel", car: "Car", car_rental: "Car" };

/** The days, newest first, each with its lines newest first. A day they only opened Roam says so. */
export function activityDays(raw: RawActivity, now: Date): Day[] {
  const all: { t: number; line: Line }[] = [], sat = sittings(raw.changes);
  const put = (at: string, text: string, detail = "") => { const t = Date.parse(at); if (Number.isFinite(t)) all.push({ t, line: { time: clock(new Date(t)), text, detail } }); };
  const name = (id: string | null) => (id && raw.trips[id]?.title) || "a trip";
  const one = !!raw.people;
  for (const s of sat) all.push({ t: s.from, line: sittingLine(s, raw.trips, raw.people) });
  // A visit in which they changed nothing is a line of its own; one with planning in it is already told by its sittings.
  const visits = (raw.visits ?? []).map((v) => ({ from: Date.parse(v.from), to: Date.parse(v.to), screens: v.screens })).filter((v) => Number.isFinite(v.from) && Number.isFinite(v.to));
  for (const v of visits) {
    if (sat.some((s) => !s.ai && s.from >= v.from - 60000 && s.from <= v.to + 60000)) continue;
    const mins = Math.round((v.to - v.from) / 60000), seen = screenWords(v.screens);
    all.push({ t: v.from, line: { time: clock(new Date(v.from)), text: `In Roam for ${lasted(mins)}`, detail: seen.length ? `Looked at ${seen.join(", ")}` : "", minutes: mins } });
  }
  for (const m of raw.made) put(m.at, one ? "Trip created" : `Created ${name(m.trip)}`);
  for (const u of raw.uploads) put(u.at, one ? "Booking uploaded" : `Uploaded a booking to ${name(u.trip)}`, (u.kind && KIND_WORDS[u.kind]) || "");
  // Invitations sent together are one line.
  const sent = new Map<string, { at: string; n: number }>();
  for (const s of raw.shares) { const k = `${s.trip}|${s.at.slice(0, 15)}`, was = sent.get(k); if (was) was.n++; else sent.set(k, { at: s.at, n: 1 }); }
  sent.forEach((v, k) => put(v.at, one ? `Shared with ${count(v.n, "person", "people")}` : `Shared ${name(k.split("|")[0])} with ${count(v.n, "person", "people")}`, "By email"));
  for (const b of raw.buys) put(b.at, (b.plan && PLAN_WORDS[b.plan]) || "Paid for Roam");
  if (raw.joined) put(raw.joined.at, "Signed up", raw.joined.source ? `From ${raw.joined.source}` : "");

  const days = new Map<string, Day & { t: number }>();
  const dayOf = (t: number) => { const d = new Date(t), k = keyOf(d); let x = days.get(k); if (!x) { x = { key: k, label: dayLabel(d, now), seen: "", total: "", lines: [], t }; days.set(k, x); } return x; };
  all.sort((a, b) => b.t - a.t).forEach((x) => dayOf(x.t).lines.push(x.line));
  for (const o of raw.opens) { const t = Date.parse(o.at); if (Number.isFinite(t)) dayOf(t).seen = `last seen ${clock(new Date(t))}`; }
  const out = Array.from(days.values()).sort((a, b) => (a.key < b.key ? 1 : -1));
  for (const d of out) if (!d.lines.length) d.lines.push({ time: "", text: "Opened Roam, changed nothing", detail: "" });
  // The day's time: in Roam where its visits are kept, otherwise only what the planning took.
  const inRoam = new Map<string, number>(), planning = new Map<string, number>();
  for (const v of visits) { const k = keyOf(new Date(v.from)); inRoam.set(k, (inRoam.get(k) ?? 0) + (v.to - v.from)); }
  for (const s of sat) if (!s.ai) { const k = keyOf(new Date(s.from)); planning.set(k, (planning.get(k) ?? 0) + (s.to - s.from)); }
  const mins = (ms: number | undefined) => Math.round((ms ?? 0) / 60000);
  return out.map((d) => ({ key: d.key, label: d.label, seen: d.seen, total: inRoam.has(d.key) ? `${Math.max(1, mins(inRoam.get(d.key)))} min in Roam` : mins(planning.get(d.key)) >= 1 ? `${mins(planning.get(d.key))} min planning` : "", lines: d.lines }));
}

/** One change in a sitting, with the stop's name, for the list a line opens to. */
export type RawDetail = Pick<RawChange, "action" | "status" | "d0" | "d1" | "t0" | "t1"> & { name: string | null };
const WHAT = { added: "Added", saved: "Saved", moved: "Moved", changed: "Changed", removed: "Removed" } as const;
/** "09:00:00" as "9:00 am". */
const hour = (t: string | null | undefined) => { const m = /^(\d{1,2}):(\d{2})/.exec(t ?? ""); return m ? `${+m[1] % 12 || 12}:${m[2]} ${+m[1] < 12 ? "am" : "pm"}` : null; };
/** What a line opens to: each stop by name and what happened to it, in the order it happened. */
export function detailItems(rows: RawDetail[]): { what: string; name: string; note: string }[] {
  return rows.map((r) => {
    const k = kindOf(r), a = hour(r.t0), b = hour(r.t1);
    const note = k !== "moved" ? "" : (r.d0 ?? null) !== (r.d1 ?? null) ? (r.d1 ? (r.d0 ? "to another day" : "onto a day") : "off its day") + (b && a !== b ? `, ${b}` : "") : a && b ? `${a} → ${b}` : b ? `now ${b}` : "no time now";
    return { what: WHAT[k], name: r.name?.trim() || "A stop", note };
  });
}
