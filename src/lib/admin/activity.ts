/**
 * What one person did lately, day by day, for their window in the admin (29 Dec 2026, mock approved:
 * https://claude.ai/artifact/D2JNc7YZ7BYYJ3WjYnyg74). Nothing new is recorded for it: the lines are read from
 * what Roam already keeps (trip_activity, app_opens, trips, documents, trip_invites, purchases). Changes made
 * close together on one trip are one line ("Planned Italy for 18 minutes"), so a busy hour is not sixty rows.
 * Times and days are the reader's own clock.
 */
export type RawChange = { trip: string; action: string; source: string; at: string; status?: string | null; d0?: string | null; d1?: string | null; t0?: string | null; t1?: string | null };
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
};
export type Line = { time: string; text: string; detail: string; ai?: boolean };
export type Day = { key: string; label: string; seen: string; lines: Line[] };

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

type Sitting = { trip: string; ai: boolean; from: number; to: number; added: number; saved: number; moved: number; changed: number; removed: number };

/** Changes rolled into sittings: same trip, same hand (theirs or their AI's), no gap over ten minutes. */
export function sittings(changes: RawChange[]): Sitting[] {
  const rows = changes.map((c) => ({ c, t: Date.parse(c.at) })).filter((x) => Number.isFinite(x.t)).sort((a, b) => a.t - b.t);
  const open = new Map<string, Sitting>(), out: Sitting[] = [];
  for (const { c, t } of rows) {
    const ai = c.source === "mcp", k = `${c.trip}|${ai}`;
    let s = open.get(k);
    if (!s || t - s.to > SITTING_GAP_MIN * 60000) { s = { trip: c.trip, ai, from: t, to: t, added: 0, saved: 0, moved: 0, changed: 0, removed: 0 }; open.set(k, s); out.push(s); }
    s.to = t;
    if (c.action === "create" || c.action === "restore") { if (c.status === "interested" && !c.d1) s.saved++; else s.added++; }
    else if (c.action === "remove" || c.action === "delete") s.removed++;
    else if ((c.d0 ?? null) !== (c.d1 ?? null) || (c.t0 ?? null) !== (c.t1 ?? null)) s.moved++;
    else s.changed++;
  }
  return out;
}

const sittingLine = (s: Sitting, trips: RawActivity["trips"]): Line => {
  const t = trips[s.trip], name = t?.title || "a trip that is gone", mins = Math.round((s.to - s.from) / 60000);
  const parts = [s.added && `added ${count(s.added, "stop", "stops")}`, s.saved && `saved ${count(s.saved, "place", "places")}`, s.moved && `moved ${s.moved}`, s.changed && `changed ${s.changed}`, s.removed && `removed ${s.removed}`].filter(Boolean) as string[];
  const text = s.ai ? `Their AI changed ${name}` : t?.owner ? `Changed ${name}, ${t.owner}'s trip` : `Planned ${name}${mins >= 2 ? ` for ${mins} minutes` : ""}`;
  return { time: clock(new Date(s.from)), text, detail: cap(parts.join(", ")) + (s.ai && mins >= 2 ? ` in ${mins} minutes` : ""), ...(s.ai ? { ai: true } : {}) };
};

const PLAN_WORDS: Record<string, string> = { trip: "Bought one more trip", year: "Bought a year pass" };
const KIND_WORDS: Record<string, string> = { flight: "Flight", hotel: "Hotel", car: "Car", car_rental: "Car" };

/** The days, newest first, each with its lines newest first. A day they only opened Roam says so. */
export function activityDays(raw: RawActivity, now: Date): Day[] {
  const all: { t: number; line: Line }[] = [];
  const put = (at: string, text: string, detail = "") => { const t = Date.parse(at); if (Number.isFinite(t)) all.push({ t, line: { time: clock(new Date(t)), text, detail } }); };
  const name = (id: string | null) => (id && raw.trips[id]?.title) || "a trip";
  for (const s of sittings(raw.changes)) all.push({ t: s.from, line: sittingLine(s, raw.trips) });
  for (const m of raw.made) put(m.at, `Created ${name(m.trip)}`);
  for (const u of raw.uploads) put(u.at, `Uploaded a booking to ${name(u.trip)}`, (u.kind && KIND_WORDS[u.kind]) || "");
  // Invitations sent together are one line.
  const sent = new Map<string, { at: string; n: number }>();
  for (const s of raw.shares) { const k = `${s.trip}|${s.at.slice(0, 15)}`, was = sent.get(k); if (was) was.n++; else sent.set(k, { at: s.at, n: 1 }); }
  sent.forEach((v, k) => put(v.at, `Shared ${name(k.split("|")[0])} with ${count(v.n, "person", "people")}`, "By email"));
  for (const b of raw.buys) put(b.at, (b.plan && PLAN_WORDS[b.plan]) || "Paid for Roam");
  if (raw.joined) put(raw.joined.at, "Signed up", raw.joined.source ? `From ${raw.joined.source}` : "");

  const days = new Map<string, Day & { t: number }>();
  const dayOf = (t: number) => { const d = new Date(t), k = keyOf(d); let x = days.get(k); if (!x) { x = { key: k, label: dayLabel(d, now), seen: "", lines: [], t }; days.set(k, x); } return x; };
  all.sort((a, b) => b.t - a.t).forEach((x) => dayOf(x.t).lines.push(x.line));
  for (const o of raw.opens) { const t = Date.parse(o.at); if (Number.isFinite(t)) dayOf(t).seen = `last seen ${clock(new Date(t))}`; }
  const out = Array.from(days.values()).sort((a, b) => (a.key < b.key ? 1 : -1));
  for (const d of out) if (!d.lines.length) d.lines.push({ time: "", text: "Opened Roam, changed nothing", detail: "" });
  return out.map((d) => ({ key: d.key, label: d.label, seen: d.seen, lines: d.lines }));
}
