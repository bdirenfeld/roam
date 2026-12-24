/**
 * The daily look at travel advisories (24 Dec 2026): read both feeds, keep what each country says, and put anything
 * that went up in trip_alerts for Brennan to decide on. It never sends anything. A feed that can't be read, or a
 * table that isn't there, changes nothing.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { isAdmin } from "@/lib/adminView";
import { livesFrom } from "@/lib/admin/lives";
import { SAMPLE_TITLE } from "@/lib/sampleTrip/itinerary";
import { codeOf } from "./countries";
import { readFeed, type Source } from "./feeds";
import { AHEAD_DAYS, inRange, isNews, newsOf, nextState, placesOf, sourceFor, type News, type State } from "./changes";

const PAGE = 1000;
type Answer = { data: unknown; error: { message: string } | null };
async function all<T>(page: (from: number, to: number) => PromiseLike<Answer>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < PAGE) return out;
  }
}
const chunks = <T,>(a: T[], n: number): T[][] => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
const plusDays = (d: string, n: number) => new Date(Date.parse(d + "T12:00:00Z") + n * 86_400_000).toISOString().slice(0, 10);
const torontoDay = (at: string) => new Date(at).toLocaleDateString("en-CA", { timeZone: "America/Toronto" });

export interface Ran { read: Source[]; missed: Source[]; added: number; over: number }

/** Read one feed and keep it. Null when it couldn't be trusted, and then nothing was written. */
async function keep(db: SupabaseClient, source: Source, today: string, get?: typeof fetch): Promise<State[] | null> {
  const now = await readFeed(source, get);
  if (!now) return null;
  const { data, error } = await db.from("advisory_state").select("source, country, level, regional, raising, link, level_from, level_on, regional_from, regional_on").eq("source", source).limit(PAGE);
  if (error) throw new Error(error.message);
  const was = new Map(((data ?? []) as State[]).map((s) => [s.country, s]));
  // A tenth of the countries gone since yesterday is a broken answer, not news.
  if (now.size < was.size * 0.9) return null;
  const next = Array.from(now.values()).map((a) => nextState(was.get(a.country), a, today)), at = new Date().toISOString();
  const saved = await db.from("advisory_state").upsert(next.map((s) => ({ ...s, checked_at: at })), { onConflict: "source,country" });
  if (saved.error) throw new Error(saved.error.message);
  // A country missing from today's answer keeps what it last said.
  for (const s of next) was.set(s.country, s);
  return Array.from(was.values());
}

interface TripRow { id: string; user_id: string; title: string | null; destination: string | null; start_date: string; end_date: string; created_at: string }

export async function checkAdvisories(db: SupabaseClient, today: string, get?: typeof fetch): Promise<Ran> {
  const ran: Ran = { read: [], missed: [], added: 0, over: 0 }, news = new Map<string, News[]>();
  for (const source of ["ca", "us"] as const) {
    const states = await keep(db, source, today, get);
    if (!states) { ran.missed.push(source); continue; }
    ran.read.push(source);
    for (const s of states) news.set(`${source} ${s.country}`, newsOf(s));
  }
  if (!ran.read.length) return ran;

  const trips = (await all<TripRow>((a, b) => db.from("trips").select("id, user_id, title, destination, start_date, end_date, created_at").not("archived", "is", true).gte("end_date", today).lte("start_date", plusDays(today, AHEAD_DAYS)).order("id").range(a, b)))
    .filter((t) => t.title !== SAMPLE_TITLE && !isAdmin(t.user_id) && inRange({ start: t.start_date, end: t.end_date }, today));
  const homes = new Map<string, { source: Source; home: string | null }>(), addresses = new Map<string, (string | null)[]>();
  for (const ids of chunks(Array.from(new Set(trips.map((t) => t.user_id))), 100)) {
    const { data, error } = await db.from("users").select("id, home_city, home_country, passport_country, home_address").in("id", ids);
    if (error) throw new Error(error.message);
    for (const u of data ?? []) { const l = livesFrom(u); homes.set(u.id as string, { source: sourceFor(l), home: codeOf(l.country) }); }
  }
  for (const ids of chunks(trips.map((t) => t.id), 50)) {
    const rows = await all<{ trip_id: string; place: { address?: string | null } | null }>((a, b) => db.from("cards").select("id, trip_id, place:places(address)").in("trip_id", ids).eq("status", "in_itinerary").not("archived", "is", true).order("id").range(a, b));
    for (const c of rows) addresses.set(c.trip_id, [...(addresses.get(c.trip_id) ?? []), c.place?.address ?? null]);
  }

  // What is true of each trip today, and the part of it that is new enough to raise.
  const holds = new Map<string, Set<string>>(), fresh: Record<string, unknown>[] = [];
  for (const t of trips) {
    const { source, home } = homes.get(t.user_id) ?? { source: "ca" as const, home: null };
    const mine = placesOf(t.destination, addresses.get(t.id) ?? [], home).flatMap((c) => news.get(`${source} ${c}`) ?? []);
    holds.set(t.id, new Set(mine.map((n) => n.key)));
    for (const n of mine) if (isNews(n, torontoDay(t.created_at), today)) fresh.push({ user_id: t.user_id, trip_id: t.id, kind: n.kind, key: n.key, source: n.source, country: n.country, before: n.before, after: n.after, link: n.link });
  }
  for (const rows of chunks(fresh, 500)) {
    // Already there, whatever was decided about it: left alone.
    const { data, error } = await db.from("trip_alerts").upsert(rows, { onConflict: "trip_id,key", ignoreDuplicates: true }).select("id");
    if (error) throw new Error(error.message);
    ran.added += (data ?? []).length;
  }

  // Taken back when the advisory came down, or the trip no longer goes there. Only for a feed read today.
  const live = new Set(Array.from(news.values()).flat().map((n) => n.key));
  const open = await all<{ id: string; trip_id: string; key: string }>((a, b) => db.from("trip_alerts").select("id, trip_id, key").eq("status", "open").in("kind", ["advisory", "regional"]).in("source", ran.read).order("id").range(a, b));
  const gone = open.filter((x) => !live.has(x.key) || holds.get(x.trip_id)?.has(x.key) === false).map((x) => x.id);
  for (const ids of chunks(gone, 100)) {
    const { error } = await db.from("trip_alerts").update({ status: "over", decided_at: new Date().toISOString() }).in("id", ids).eq("status", "open");
    if (error) throw new Error(error.message);
    ran.over += ids.length;
  }
  return ran;
}
