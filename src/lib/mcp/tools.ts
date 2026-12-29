/**
 * The Roam connector's tools (28 Nov 2026, Brennan: "I wanted to be able to plan an entire trip"
 * and "do the same kind of stuff I can do from here when I fix things in Roam"). Claude, signed
 * in as you (lib/mcp/oauth), can create a trip, fill its days with places, stays, flights, cars,
 * travel and notes, move and change any of it, and read it all back.
 *
 * Every write goes through the service role, so EVERY tool proves the trip is the caller's own
 * (`ownTrip`) before it reads or writes. Places are imported the app's way (lib/places/
 * importPlace); travel ways come from the same lookup as the travel card (lib/travel/waysLookup).
 * "Remove" archives; nothing here deletes.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { termsDetails } from "@/lib/stays/bookingTerms";
import { importGooglePlace, type Defaults } from "@/lib/places/importPlace";
import { cachedLookup, cacheKey } from "@/lib/places/lookupCache";
import { lookupWays } from "@/lib/travel/waysLookup";
import { cardModeOf, readLegs, waysLabel, type Way } from "@/lib/travel/ways";
import { endAfter, planMinutes } from "@/lib/travel/estimate";
import { fetchAndStoreCover } from "@/lib/unsplash";
import { defaultAssumptions, migrateAssumptions, type Assumptions } from "@/lib/budget/model";
import { currencyForDestination, referenceRateToHome } from "@/lib/budget/currency";
import { loadEstimate } from "@/lib/budget/load";
import { compute } from "@/lib/budget/model";
import { bookedInHome } from "@/lib/budget/booked";
import { durationFor } from "@/lib/week/arrange";
import { getOpeningHoursConflict } from "@/lib/openingHours";
import { hoursClash } from "@/lib/places/hoursLine";
import { isTravelLeg } from "@/lib/travel/leg";
import { canCreateJourney, PLANS, PASS_PATH, type Entitlement } from "@/lib/paywall/allowance";
import { LIVE_SITE } from "@/lib/siteUrl";
import { searchFlights, flightSearchOn, FlightSearchError } from "./flightSearch";
import { withPassengerList } from "@/lib/flights/travellers";
import { flightTimes as flightOf, flightDateCheck, nightCheck, type NightCard, type Night } from "@/lib/trips/nights";
import { airportCode, airportZone } from "@/lib/flights/airportZones";
import { onDepartureDay, storedOnLandingDay } from "@/lib/cardTime";
import { FROM_DEFAULT, inviteMail, looksLikeEmail, newShareToken, recordInvite, sendInviteMail } from "@/lib/invites/send";
import { loadInviteSummary } from "@/lib/invites/summary";
import { searchHotels, searchCars } from "./kayakSearch";
import { searchTours, tourSearchOn } from "./tourSearch";
import { checklistRows } from "@/lib/booking/checklist";
import { toursRow } from "@/lib/booking/viator";
import { loadCheckInput } from "@/lib/booking/load";
import { bookingLinks, LinkInputError, type LinkOverrides } from "@/lib/booking/links";
import { addDays, dayOut, pickTrip, type DayWeather, type TodayCard, type TodayDay } from "./today";
import { fetchDestinationPhoto } from "@/lib/unsplash";
import { fetchCommonsPhoto, fetchShipPhoto } from "@/lib/cruise/shipPhoto";
import { cruisePlan, tidyNotes, tidyTitle, tourPhotoQuery, type CruiseIn, type CruisePortIn, type CruiseRow } from "./cruise";
import Anthropic from "@anthropic-ai/sdk";
import { guideAddCall, guideCountLabel, guideSummary, type GuideContent } from "@/lib/guides/guide";
import { readGuide, GuideReadError } from "@/lib/guides/read";
import { overBudget, addSpend } from "@/lib/api/spend";
import { createAdminClient } from "@/lib/supabase/admin";
import { fetchClimate, compactAddress } from "@/lib/wishlist/climate";
import { worldMapOut, sameWish, validYear, type WorldBeen, type WorldTrip, type WorldWish } from "./world";
import { paceCheck, type PaceCard, type PaceDay } from "./pace";
import { pastTripsNear, visitedBefore, visitLine, visitsOf, type HistCard, type HistTrip, type Visit } from "./history";
import { eventDates, eventInfo, EventInputError, readEvent, TICKETS, TICKET_LABEL } from "./event";
import { lookupAirports } from "@/lib/booking/airportLookup";
import { partyOf } from "@/lib/booking/checklist";
import { ToolError } from "./toolError";
import { adminTools } from "./adminTools";
import { followStayNights, stayNightsOf, staySpans } from "@/lib/budget/stayNights";

export { ToolError };
type Db = SupabaseClient;
type Args = Record<string, unknown>;
interface Ctx { db: Db; userId: string; key: string | null; origin?: string; clientIp?: string | null }

/**
 * The link that opens a trip in the Roam app (29 Nov 2026): the AI hands it to its user when planning
 * is done. /trips/<id> lands on the trip (the week on a computer, today's day on a phone); someone
 * not signed in signs in once and comes back to it; an account without access goes to its own trips.
 */
const SITE = LIVE_SITE;
export function appUrl(c: { origin?: string }, tripId: string): string {
  const o = c.origin && /^https?:\/\/[^/]+$/.test(c.origin) ? c.origin : SITE;
  return `${o}/trips/${tripId}`;
}

// ── Small checks ────────────────────────────────────────────────────────────
const str = (a: Args, k: string, req = false): string | null => {
  const v = a[k];
  if (typeof v === "string" && v.trim()) return v.trim();
  if (req) throw new ToolError(`${k} is required`);
  return null;
};
const date = (a: Args, k: string, req = false): string | null => {
  const v = str(a, k, req);
  if (v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new ToolError(`${k} must be YYYY-MM-DD`);
  return v;
};
/** "9:30", "09:30", "9:30 PM" → "09:30:00". */
export function toTime(v: unknown, k = "time"): string | null {
  if (v == null || v === "") return null;
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm)?$/i.exec(String(v).trim());
  if (!m) throw new ToolError(`${k} must look like 14:30`);
  let h = Number(m[1]); const min = Number(m[2]);
  if (m[3]) { const pm = m[3].toLowerCase() === "pm"; if (h === 12) h = pm ? 12 : 0; else if (pm) h += 12; }
  if (h > 23 || min > 59) throw new ToolError(`${k} must look like 14:30`);
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}:00`;
}
/**
 * A cost on a card the way the budget reads it (lib/budget/load, 28 Nov 2026: Muse's Montreal trip
 * showed a $0 budget because its prices were only in the notes). An activity's price goes in
 * details.budget; money actually paid for a booked flight, stay or car in details.paid_total.
 */
export function costDetails(a: Args, local?: string | null): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const n = (k: string) => (typeof a[k] === "number" && Number.isFinite(a[k] as number) && (a[k] as number) >= 0 ? (a[k] as number) : null);
  const cur = typeof a.currency === "string" && /^[A-Za-z]{3}$/.test(a.currency) ? a.currency.toUpperCase() : undefined;
  if (a.cost === null) out.budget = undefined;
  // An activity's cost with no currency is in the destination's money (9 Dec 2026), as the tool says
  // and as the app's own "Cost per person" reads it; without this ¥10,900 was counted as $10,900.
  const costCur = cur ?? (local || undefined);
  if (n("cost") != null) out.budget = { amount: n("cost"), per: a.cost_per === "person" ? "person" : "party", confidence: "estimated", ...(costCur ? { currency: costCur } : {}) };
  if (n("paid_total") != null) { out.paid_total = n("paid_total"); if (cur) out.paid_currency = cur; }
  return out;
}

/**
 * How long a card runs when no end is given — the app's own lengths (lib/week/arrange durationFor:
 * dinner 2 h, coffee 30 min, a sight 90 min). 28 Nov 2026 feedback: MCP places came in zero-length.
 */
export function defaultEnd(start: string | null, type: string | null, subType: string | null): string | null {
  if (!start) return null;
  const m = Number(start.slice(0, 2)) * 60 + Number(start.slice(3, 5));
  const mins = durationFor((type ?? "activity") as Parameters<typeof durationFor>[0], subType, m);
  return `${endAfter(start, Math.min(mins, 24 * 60 - 1 - m))}:00`;
}

/** Every date from start to end, inclusive, counted in UTC (lib/tripDates does the same). */
export function datesBetween(start: string, end: string): string[] {
  const out: string[] = [];
  for (let t = Date.parse(start + "T00:00:00Z"); t <= Date.parse(end + "T00:00:00Z") && out.length < 120; t += 86_400_000) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}

async function ownTrip(c: Ctx, tripId: string | null) {
  if (!tripId) throw new ToolError("trip_id is required");
  const { data } = await c.db.from("trips").select("id, user_id, title, destination, destination_lat, destination_lng, start_date, end_date, party_size").eq("id", tripId).maybeSingle();
  const t = data as { id: string; user_id: string; title: string; destination: string | null; destination_lat: number | null; destination_lng: number | null; start_date: string; end_date: string; party_size: number | null } | null;
  if (!t || t.user_id !== c.userId) throw new ToolError("No trip of yours has that id. Use list_trips.");
  return t;
}
async function ownCard(c: Ctx, cardId: string | null) {
  if (!cardId) throw new ToolError("card_id is required");
  const { data } = await c.db.from("cards").select("id, trip_id, day_id, start_time, end_time, details, place_id, version").eq("id", cardId).maybeSingle();
  const card = data as { id: string; trip_id: string; day_id: string | null; start_time: string | null; end_time: string | null; details: Record<string, unknown> | null; place_id: string | null; version?: number } | null;
  if (!card) throw new ToolError("No card has that id. Use get_trip.");
  await ownTrip(c, card.trip_id);
  return card;
}

/**
 * Write a card only if nobody changed it since it was read (29 Nov 2026, scale brief item 4).
 * `expected` is the version the AI read in get_trip; without it, the version this call read is used,
 * so a change landing between the read and the write still isn't eaten. Every change to a card
 * raises its version in the database (migration 028), whoever makes it.
 */
async function writeCard(c: Ctx, card: { id: string; version?: number }, patch: Record<string, unknown>, expected: unknown): Promise<number | null> {
  const conflict = (now: number | undefined) => new ToolError(`Conflict: this card changed since you read it (it is at version ${now ?? "?"}, you had ${expected ?? card.version}). Read it again with get_trip, then redo your change.`);
  if (expected != null && (!Number.isInteger(expected) || expected !== card.version)) throw conflict(card.version);
  let q = c.db.from("cards").update(patch).eq("id", card.id);
  if (card.version != null) q = q.eq("version", card.version);
  const { data, error } = await q.select("id, version");
  if (error) throw new ToolError(error.message);
  const rows = (data ?? []) as { id: string; version?: number }[];
  if (!rows.length) {
    const { data: now } = await c.db.from("cards").select("version").eq("id", card.id).maybeSingle();
    throw conflict((now as { version?: number } | null)?.version);
  }
  return rows[0].version ?? null;
}
async function dayId(c: Ctx, tripId: string, d: string): Promise<string> {
  const { data } = await c.db.from("days").select("id").eq("trip_id", tripId).eq("date", d).maybeSingle();
  if (!data) throw new ToolError(`The trip has no day on ${d}. Change the trip's dates with update_trip first.`);
  return (data as { id: string }).id;
}
/**
 * A flight's day, stretching the trip by up to two days when it leaves before the trip starts or
 * lands after it ends (28 Nov 2026 feedback: Toronto → Tokyo leaves Apr 1, the trip starts Apr 2).
 */
async function flightDay(c: Ctx, t: { id: string; start_date: string; end_date: string }, d: string): Promise<{ id: string; note?: string }> {
  const { data } = await c.db.from("days").select("id").eq("trip_id", t.id).eq("date", d).maybeSingle();
  if (data) return { id: (data as { id: string }).id };
  const before = (Date.parse(t.start_date) - Date.parse(d)) / 86_400_000, after = (Date.parse(d) - Date.parse(t.end_date)) / 86_400_000;
  if (!(before > 0 && before <= 2) && !(after > 0 && after <= 2)) throw new ToolError(`The trip has no day on ${d}, and that is more than two days outside its dates.`);
  const start = before > 0 ? d : t.start_date, end = after > 0 ? d : t.end_date;
  const have = new Set(((await c.db.from("days").select("date").eq("trip_id", t.id)).data ?? []).map((x) => (x as { date: string }).date));
  const add = datesBetween(start, end).filter((x) => !have.has(x)).map((x) => ({ id: crypto.randomUUID(), trip_id: t.id, date: x, day_number: 0 }));
  if (add.length) await c.db.from("days").insert(add);
  const { data: all } = await c.db.from("days").select("id, date").eq("trip_id", t.id).order("date");
  const ordered = (all ?? []) as { id: string; date: string }[];
  for (let i = 0; i < ordered.length; i++) await c.db.from("days").update({ day_number: i + 1 }).eq("id", ordered[i].id);
  await c.db.from("trips").update({ start_date: start, end_date: end }).eq("id", t.id);
  return { id: ordered.find((x) => x.date === d)!.id, note: `The trip now runs ${start} to ${end} so the flight has its day.` };
}

/** Every night of a trip and what is wrong with them (13 Dec 2026, lib/trips/nights). */
async function tripNights(c: Ctx, tripId: string): Promise<ReturnType<typeof nightCheck>> {
  const [{ data: trip }, { data: days }, { data: cards }] = await Promise.all([
    c.db.from("trips").select("start_date, end_date").eq("id", tripId).maybeSingle(),
    c.db.from("days").select("id, date, theme").eq("trip_id", tripId).order("date"),
    c.db.from("cards").select("id, day_id, place_id, status, start_time, end_time, details, place:places (title, sub_type)").eq("trip_id", tripId).not("archived", "is", true).neq("status", "cut"),
  ]);
  const t = trip as { start_date: string; end_date: string } | null;
  const ds = (days ?? []) as { id: string; date: string; theme: string | null }[];
  if (!t) return { nights: [], flights: [], warnings: [] };
  return nightCheck(t, ds, nightCards((cards ?? []) as unknown as NightRow[], ds));
}
type NightRow = { id: string; day_id: string | null; place_id?: string | null; status?: string | null; start_time: string | null; end_time: string | null; details: Record<string, unknown> | null; place: { title?: string | null; sub_type?: string | null } | null };
const nightCards = (rows: NightRow[], days: { id: string; date: string }[]): NightCard[] => {
  const dateOf = new Map(days.map((d) => [d.id, d.date]));
  return rows.map((r) => ({ id: r.id, date: (r.day_id && dateOf.get(r.day_id)) || null, start_time: r.start_time, end_time: r.end_time, place_id: r.place_id ?? null, status: r.status ?? null, details: r.details, place: r.place }));
};
/** What get_trip says about a day's night. */
function nightLine(n: Night | undefined): string | undefined {
  if (!n) return undefined;
  if (n.kind === "stay") return n.stay;
  if (n.kind === "cruise") return "On the ship";
  if (n.kind === "transit") return `Night in transit (lands ${n.lands})`;
  return "No stay";
}
/** The flight times a write is about to store, with both dates and clocks (add_flight, update_card). */
function flightDates(from: string, to: string, departDate: string, arriveDate: string): Record<string, string> {
  const zf = airportZone(airportCode(from) ?? from), zt = airportZone(airportCode(to) ?? to);
  return { departure_date: departDate, arrival_date: arriveDate, ...(zf ? { departure_tz: zf } : {}), ...(zt ? { arrival_tz: zt } : {}) };
}

/** What the app would warn about (28 Nov 2026 feedback): closed that day, opening late, closing early, overlaps. */
async function warningsFor(c: Ctx, a: { tripId: string; dayId: string | null; date: string | null; start: string | null; end: string | null; placeId: string | null; cardId?: string }): Promise<string[]> {
  const out: string[] = [];
  if (!a.dayId) return out;
  if (a.placeId) {
    const { data: p } = await c.db.from("places").select("hours, sub_type").eq("id", a.placeId).maybeSingle();
    const pl = p as { hours: unknown; sub_type: string | null } | null;
    // Closed that weekday is worth saying before any time is set (12 Dec 2026); the rest needs a time.
    const sig = pl ? getOpeningHoursConflict(pl.hours, a.date, a.start ?? "12:00:00", pl.sub_type, a.start ? a.end : null) : null;
    if (sig && (a.start || sig.kind === "closed")) { const { lead, tail } = hoursClash(sig); out.push(`${lead}${tail}${sig.kind === "closed" && a.date ? ` (${a.date})` : ""}`); }
  }
  if (!a.start) return out;
  const { data: same } = await c.db.from("cards").select("id, start_time, end_time, details, place:places (title)").eq("day_id", a.dayId).not("archived", "is", true).neq("status", "cut");
  const toM = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const s = toM(a.start), e = a.end ? toM(a.end) : s + 30;
  for (const o of (same ?? []) as unknown as { id: string; start_time: string | null; end_time: string | null; details: Record<string, unknown> | null; place: { title: string | null } | null }[]) {
    if (o.id === a.cardId || !o.start_time || (o.details && "check_out" in o.details)) continue;
    const os = toM(o.start_time), oe = o.end_time && toM(o.end_time) > os ? toM(o.end_time) : os + 30;
    if (s < oe && os < e) out.push(`Overlaps ${(typeof o.details?.title === "string" && o.details.title) || o.place?.title || "another card"} (${o.start_time.slice(0, 5)}${o.end_time ? `–${o.end_time.slice(0, 5)}` : ""}, card ${o.id})`);
  }
  return out;
}

/** A stay's dates read back after a change: check-in, check-out and the nights between. */
async function stayNights(c: Ctx, dId: string | null, checkOut: string): Promise<{ check_in: string; check_out: string; nights: number } | null> {
  if (!dId) return null;
  const { data } = await c.db.from("days").select("date").eq("id", dId).maybeSingle();
  const ci = (data as { date: string } | null)?.date;
  return ci ? { check_in: ci, check_out: checkOut, nights: datesBetween(ci, checkOut).length - 1 } : null;
}

async function nextPosition(c: Ctx, dId: string | null, tripId: string): Promise<number> {
  const q = c.db.from("cards").select("position").eq("trip_id", tripId).order("position", { ascending: false }).limit(1);
  const { data } = dId ? await q.eq("day_id", dId) : await q.is("day_id", null);
  return ((data as { position: number }[] | null)?.[0]?.position ?? -1) + 1;
}

// ── Google ──────────────────────────────────────────────────────────────────
type Hit = { google_place_id: string; name: string; address: string | null; rating: number | null; lat: number | null; lng: number | null };
async function search(c: Ctx, query: string, near: { lat: number | null; lng: number | null } | null, n = 5): Promise<Hit[]> {
  if (!c.key) throw new ToolError("Place search isn't configured on the server.");
  // The same search near the same place answers the same for everyone: shared for 30 days (29 Nov 2026).
  const key = cacheKey("search", query, near?.lat?.toFixed(2), near?.lng?.toFixed(2), n);
  const hits = await cachedLookup<Hit[]>("search", key, 30, async () => {
    const u = new URL("https://maps.googleapis.com/maps/api/place/textsearch/json");
    u.searchParams.set("query", query);
    if (near?.lat != null && near?.lng != null) { u.searchParams.set("location", `${near.lat},${near.lng}`); u.searchParams.set("radius", "50000"); }
    u.searchParams.set("key", c.key!);
    const j = await (await fetch(u, { cache: "no-store" })).json() as { results?: { place_id: string; name: string; formatted_address?: string; rating?: number; geometry?: { location?: { lat: number; lng: number } } }[] };
    const out = (j.results ?? []).slice(0, n).map((r) => ({ google_place_id: r.place_id, name: r.name, address: r.formatted_address ?? null, rating: r.rating ?? null, lat: r.geometry?.location?.lat ?? null, lng: r.geometry?.location?.lng ?? null }));
    return out.length ? out : null;
  });
  return hits ?? [];
}
async function place(c: Ctx, a: Args, near: { lat: number | null; lng: number | null } | null, defaults: Defaults | null, field = "query") {
  const gid = str(a, "google_place_id") ?? (str(a, field) ? (await search(c, str(a, field)!, near, 1))[0]?.google_place_id : null);
  if (!gid) throw new ToolError(`Couldn't find "${str(a, field) ?? ""}" on Google. Try find_places first.`);
  const r = await importGooglePlace(c.db, c.userId, gid, c.key!, defaults);
  if ("reason" in r) throw new ToolError(`Couldn't add that place (${r.reason}).`);
  return r;
}

/** A cruise terminal as its own place (logistics/transit, no Google id), reused by name: boarding and disembarking share it. */
async function terminal(c: Ctx, query: string, near: { lat: number | null; lng: number | null }): Promise<{ place_id: string; title: string }> {
  const title = query.split(",")[0].replace(/\s+cruise terminal$/i, "").trim() + " cruise terminal";
  const { data: have } = await c.db.from("places").select("id, title").eq("user_id", c.userId).eq("title", title).is("google_place_id", null).eq("sub_type", "transit").limit(1);
  const found = (have as { id: string; title: string }[] | null)?.[0];
  if (found) return { place_id: found.id, title: found.title };
  const hit = (await search(c, query, near, 1))[0];
  const { data, error } = await c.db.from("places").insert({
    user_id: c.userId, google_place_id: null, title, type: "logistics", sub_type: "transit",
    lat: hit?.lat ?? near.lat, lng: hit?.lng ?? near.lng, address: hit?.address ?? null, details: { source: "connector" },
  }).select("id, title").single();
  if (error || !data) throw new ToolError(error?.message ?? "Couldn't save the cruise terminal");
  return { place_id: (data as { id: string }).id, title };
}

// ── Reading a trip back ─────────────────────────────────────────────────────
type Row = { id: string; version?: number; day_id: string | null; status: string; start_time: string | null; end_time: string | null; confirmed: boolean | null; details: Record<string, unknown> | null; place: { title: string | null; type: string | null; sub_type: string | null; address: string | null } | null };
const hm = (t: string | null) => (t ? t.slice(0, 5) : null);
function cardOut(r: Row) {
  const d = r.details ?? {};
  const from = (d.from as { title?: string } | undefined)?.title;
  const legs = readLegs(d);
  const leg = isTravelLeg({ details: d, place: r.place } as Parameters<typeof isTravelLeg>[0]);
  return {
    card_id: r.id,
    ...(r.version != null ? { version: r.version } : {}),
    time: r.start_time ? `${hm(r.start_time)}${r.end_time ? `–${hm(r.end_time)}` : ""}` : null,
    title: (typeof d.title === "string" && d.title) || (from && r.place?.title ? `${from} → ${r.place.title}` : r.place?.title) || "Note",
    // A travel card is always logistics/transit (29 Nov 2026 feedback): it used to take the kind of
    // the place it ends at, so a leg to Universal Studios read as an event and one to Kansai as a flight.
    kind: leg ? "logistics/transit" : r.place ? `${r.place.type}/${r.place.sub_type}` : "note",
    ...(leg && r.place && `${r.place.type}/${r.place.sub_type}` !== "logistics/transit" ? { place_kind: `${r.place.type}/${r.place.sub_type}` } : {}),
    ...(r.place?.address ? { address: r.place.address } : {}),
    ...(r.confirmed ? { booked: true } : {}),
    // A flight held as a plan, not a booking (12 Dec 2026): the app marks it Indicative.
    ...(d.indicative === true && !r.confirmed ? { indicative: true } : {}),
    ...(readEvent(d) ? { kind: "event", event: eventOut(readEvent(d)!) } : {}),
    ...(typeof d.notes === "string" && d.notes ? { notes: d.notes.slice(0, 400) } : {}),
    ...(typeof d.check_out === "string" ? { check_out: d.check_out } : {}),
    // What the budget reads, so a caller can check its own writes (28 Nov 2026 feedback).
    ...((d.budget as { amount?: unknown } | undefined)?.amount != null ? { cost: (d.budget as { amount: number }).amount, cost_per: (d.budget as { per?: string }).per ?? "party", ...((d.budget as { currency?: string }).currency ? { currency: (d.budget as { currency: string }).currency } : {}) } : typeof d.cost_per_person === "number" ? { cost: d.cost_per_person, cost_per: "person" } : {}),
    // An activity with no price says so (9 Dec 2026: Japan's DisneySea, USJ, Ghibli and PokéPark had none, and
    // get_budget's Excursions read $0 with nothing in get_trip to show why).
    ...(r.place?.type === "activity" && !leg && (d.budget as { amount?: unknown } | undefined)?.amount == null && typeof d.cost_per_person !== "number" ? { cost: null } : {}),
    ...(typeof d.paid_total === "number" ? { paid_total: d.paid_total, ...(typeof d.paid_currency === "string" ? { paid_currency: d.paid_currency } : {}) } : {}),
    ...(typeof d.confirmation === "string" && d.confirmation ? { confirmation: d.confirmation } : {}),
    // A stay's terms (12 Dec 2026): the AI does the reminding, so it needs the cancel-by day and the credit.
    ...(typeof d.check_out === "string" ? termsDetails(d) : {}),
    ...(legs ? { travel: waysLabel(legs), legs: legs.map((l) => `${l.mode} to ${l.to.title} (${l.mins} min)`) } : from ? { travel: typeof d.mode === "string" ? d.mode : "travel" } : {}),
  };
}


/** An event card's facts as get_trip shows them. */
function eventOut(ev: NonNullable<ReturnType<typeof readEvent>>) {
  return {
    dates: eventDates(ev), start_date: ev.start_date, end_date: ev.end_date, ...(ev.venue ? { venue: ev.venue } : {}),
    tickets: ev.tickets, ...(ev.ticket_url ? { ticket_url: ev.ticket_url } : {}),
    ...(ev.schedule.length ? { schedule: ev.schedule.map((x) => `${x.date}${x.time ? ` ${x.time}${x.end_time ? `–${x.end_time}` : ""}` : ""} ${x.title}`), schedule_basis: ev.schedule_basis ?? "the organiser's own schedule" } : {}),
  };
}

/**
 * Traveller history (12 Dec 2026, lib/mcp/history): the places, restaurants and activities on the user's
 * earlier journeys to the same city, newest first.
 */
async function historyFor(c: Ctx, to: { id?: string; destination?: string | null; lat: number | null; lng: number | null; start_date: string }): Promise<{ trips: HistTrip[]; visits: Visit[] }> {
  const { data: trips } = await c.db.from("trips").select("id, title, destination, destination_lat, destination_lng, start_date, end_date, archived").eq("user_id", c.userId);
  const past = pastTripsNear(to, (trips ?? []) as HistTrip[]);
  if (!past.length) return { trips: [], visits: [] };
  const ids = past.map((t) => t.id);
  const [{ data: cards }, { data: days }] = await Promise.all([
    c.db.from("cards").select("trip_id, day_id, place_id, status, archived, details, place:places (title, type, sub_type, google_place_id)").in("trip_id", ids),
    c.db.from("days").select("id, date").in("trip_id", ids),
  ]);
  const dates = new Map(((days ?? []) as { id: string; date: string }[]).map((d) => [d.id, d.date]));
  return { trips: past, visits: visitsOf(past, (cards ?? []) as unknown as HistCard[], dates) };
}

/**
 * Two days of forecast for get_today (4 Dec 2026): Open-Meteo, no key, the trip's own clock
 * (timezone=auto). Best effort: no coordinates, a date past the 16-day horizon, or a slow answer
 * is just no weather.
 */
async function forecast(lat: number | null, lng: number | null, from: string, to: string): Promise<Record<string, DayWeather>> {
  if (lat == null || lng == null) return {};
  try {
    const u = new URL("https://api.open-meteo.com/v1/forecast");
    u.searchParams.set("latitude", String(lat)); u.searchParams.set("longitude", String(lng));
    u.searchParams.set("daily", "temperature_2m_max,temperature_2m_min,precipitation_probability_max");
    u.searchParams.set("timezone", "auto"); u.searchParams.set("start_date", from); u.searchParams.set("end_date", to);
    const r = await fetch(u, { cache: "no-store", signal: AbortSignal.timeout(4000) });
    if (!r.ok) return {};
    const j = await r.json() as { daily?: { time?: string[]; temperature_2m_max?: (number | null)[]; temperature_2m_min?: (number | null)[]; precipitation_probability_max?: (number | null)[] } };
    const d = j.daily, out: Record<string, DayWeather> = {};
    (d?.time ?? []).forEach((day, i) => {
      const r0 = (v: number | null | undefined) => (typeof v === "number" ? Math.round(v) : null);
      out[day] = { high_c: r0(d?.temperature_2m_max?.[i]), low_c: r0(d?.temperature_2m_min?.[i]), rain_chance: r0(d?.precipitation_probability_max?.[i]) };
    });
    return out;
  } catch { return {}; }
}

/** get_budget's excursions: every activity on a day with its cost (null = none yet), largest first. */
export function excursionRows(items: { cardId: string; title: string; amount: number | null; currency: string; per: "party" | "person"; people: number; totalCad: number }[], home: string) {
  return items.map((x) => ({
    card_id: x.cardId, title: x.title,
    cost: x.amount,
    ...(x.amount != null ? { cost_per: x.per, ...(x.currency && x.currency !== "local" ? { currency: x.currency } : {}), ...(x.per === "person" ? { people: x.people } : {}), [`total_${home.toLowerCase()}`]: Math.round(x.totalCad) } : {}),
  }));
}

// ── The tools ───────────────────────────────────────────────────────────────
const S = (props: Record<string, unknown>, required: string[] = []) => ({ type: "object", properties: props, required, additionalProperties: false });
const T = { type: "string" };
const VERSION = { type: "integer", description: "The card's version from get_trip. If the card changed since, the write is refused as a conflict instead of overwriting the other change." };
const placeItem = S({
  query: { type: "string", description: "What to search Google for, e.g. 'Vivoli gelato Florence'" },
  google_place_id: { type: "string", description: "Instead of query, an id from find_places" },
  date: { type: "string", description: "YYYY-MM-DD; leave out to save it to the trip's map without a day" },
  start_time: { type: "string", description: "HH:MM, 24-hour" }, end_time: { type: "string", description: "HH:MM" },
  notes: T, booked: { type: "boolean" },
  again: { type: "boolean", description: "Add it even though the place is already in the trip (a second visit)" },
  revisit: { type: "boolean", description: "Add it even though the user went there on an earlier trip (get_trip's been_before). Only when the user asked for it" },
  cost: { type: "number", description: "Estimated price, e.g. a ticket or a lesson" }, cost_per: { type: "string", enum: ["person", "party"], description: "Default party" },
  currency: { type: "string", description: "3-letter code; default the destination's" },
});
const MONEY = {
  cost: { type: ["number", "null"], description: "Estimated price; null clears it" }, cost_per: { type: "string", enum: ["person", "party"] },
  paid_total: { type: "number", description: "What was actually paid, once booked" }, currency: { type: "string", description: "3-letter code. Left out, an activity's cost is read in the destination's currency (JPY in Japan): give CAD if your figure is in dollars" },
};

/** A stay's booking terms (12 Dec 2026, lib/stays/bookingTerms): shown on its card, read back by get_trip. */
const TERMS = {
  cancel_by: { type: "string", description: "Stays: the last day it can be cancelled free, YYYY-MM-DD, from the confirmation" },
  payment: { type: "string", enum: ["prepaid", "pay_at_property"], description: "Stays: already charged, or paid at the hotel" },
  includes: { type: "string", description: "Stays: what the rate includes beyond the room, one short line, e.g. 'Breakfast for 2 · $100 property credit · late checkout 2 pm'. Only what the booking promises" },
};

/** Who is going, with birthdates (12 Dec 2026): ages on the travel dates come from these (lib/booking/checklist partyOf). */
const TRAVELLERS = {
  type: "array", maxItems: 16, description: "Everyone going, one entry each: name, and birthdate (YYYY-MM-DD) for children at least",
  items: { type: "object", properties: { name: { type: "string" }, birthdate: { type: "string", description: "YYYY-MM-DD" } }, required: ["name"] },
};
function travellersIn(a: Args): { name: string; birthdate: string | null }[] | null {
  if (a.travellers === undefined) return null;
  if (!Array.isArray(a.travellers) || !a.travellers.length) throw new ToolError("travellers needs at least one person.");
  return a.travellers.map((x, i) => {
    const r = (x ?? {}) as Record<string, unknown>;
    const name = typeof r.name === "string" ? r.name.trim() : "";
    const bd = typeof r.birthdate === "string" ? r.birthdate.trim() : "";
    if (!name) throw new ToolError(`travellers[${i}].name is required`);
    if (bd && (!/^\d{4}-\d{2}-\d{2}$/.test(bd) || Number.isNaN(Date.parse(bd)))) throw new ToolError(`travellers[${i}].birthdate must be YYYY-MM-DD`);
    return { name, birthdate: bd || null };
  });
}

/** Who is flying: one boarding pass each in the app, swiped left and right (5 Dec 2026). */
const PASSENGERS = {
  type: "array", description: "Everyone on the booking who is flying, one entry each, with their seat. Each becomes their own boarding pass on the card. Never write the names or seats in notes.",
  items: { type: "object", properties: { name: { type: "string", description: "Full name as on the ticket" }, seat: { type: "string", description: "e.g. 19A" }, confirmation: { type: "string", description: "Only if this person's differs from the booking's" } }, required: ["name"] },
};

/** `on`: a tool behind a switch (1 Dec 2026, search_flights) is neither listed nor callable while it is off. */
interface Tool { name: string; description: string; inputSchema: unknown; on?: () => boolean; run: (c: Ctx, a: Args) => Promise<unknown> }

export const TOOLS: Tool[] = [
  {
    name: "list_trips", description: "List your Roam trips (journeys): id, title, destination, dates, and app_url, the link that opens each one in the Roam app.",
    inputSchema: S({}),
    run: async (c) => {
      const { data } = await c.db.from("trips").select("id, title, destination, start_date, end_date, party_size, status").eq("user_id", c.userId).order("start_date", { ascending: false });
      return { trips: ((data ?? []) as { id: string }[]).map((t) => ({ ...t, app_url: appUrl(c, t.id) })) };
    },
  },
  {
    name: "get_world_map", description: "The user's world map, as the Roam app's globe shows it: journeys booked (coming up), places they have been (past journeys, and places with no journey, each with the year when known), and their wishlist (places they would like to go, with why and a kind like Cities or Nature). Use it to suggest where to go next, spot wishlist places near a booked trip, or say how far each is from home. map_url opens the map in the app.",
    inputSchema: S({}),
    run: async (c) => {
      const [{ data: trips }, { data: wish }, { data: been }, { data: me }] = await Promise.all([
        c.db.from("trips").select("id, title, destination, destination_lat, destination_lng, start_date, end_date, archived").eq("user_id", c.userId),
        c.db.from("wishlist_destinations").select("id, name, location, lat, lng, why, place:places(details)").eq("user_id", c.userId),
        c.db.from("been_places").select("id, name, lat, lng, year").eq("user_id", c.userId),
        c.db.from("users").select("home_lat, home_lng").eq("id", c.userId).maybeSingle(),
      ]);
      const home = me as { home_lat: number | null; home_lng: number | null } | null;
      const o = c.origin && /^https?:\/\/[^/]+$/.test(c.origin) ? c.origin : SITE;
      return worldMapOut((trips ?? []) as WorldTrip[], (wish ?? []) as WorldWish[], (been ?? []) as WorldBeen[], home ? { lat: home.home_lat, lng: home.home_lng } : null, `${o}/world`);
    },
  },
  {
    name: "add_to_wishlist", description: "Put a place on the user's wishlist (a pin on their world map, the same list as the app's search box): a city, region, country or sight, looked up on Google. Only for a place the user asked to save. why: their reason in their own words, if they gave one. A place already on the wishlist is not added twice.",
    inputSchema: S({ query: { type: "string", description: "e.g. 'Kyoto, Japan' or 'Dolomites'" }, google_place_id: { type: "string", description: "Instead of query, an id from find_places" }, why: T }),
    run: async (c, a) => {
      if (!str(a, "query") && !str(a, "google_place_id")) throw new ToolError("query is required");
      const p = await place(c, a, null, null);
      const { data: row } = await c.db.from("places").select("title, address, lat, lng").eq("id", p.place_id).maybeSingle();
      const pl = row as { title: string | null; address: string | null; lat: number | null; lng: number | null } | null;
      if (pl?.lat == null || pl.lng == null) throw new ToolError("Google has no location for that place.");
      const { data: have } = await c.db.from("wishlist_destinations").select("id, name, lat, lng, place_id").eq("user_id", c.userId);
      const dup = sameWish((have ?? []) as (WorldWish & { place_id: string | null })[], p.place_id, pl.lat, pl.lng);
      if (dup) return { ok: true, already: `${(dup as unknown as { name: string }).name} is already on the wishlist`, wishlist_id: dup.id };
      const name = pl.title || p.title;
      const climate = await fetchClimate(pl.lat, pl.lng).catch(() => null);
      const { data, error } = await c.db.from("wishlist_destinations").insert({
        user_id: c.userId, name, location: compactAddress(pl.address ?? "", name), lat: pl.lat, lng: pl.lng,
        drive_hours: null, budget: null, best_time: null, why: str(a, "why"), source: "connector", climate, place_id: p.place_id,
      }).select("id").single();
      if (error) throw new ToolError(error.message);
      return { ok: true, wishlist_id: (data as { id: string }).id, name };
    },
  },
  {
    name: "remove_from_wishlist", description: "Take a place off the user's wishlist (get_world_map gives wishlist_id). Only when the user asks.",
    inputSchema: S({ wishlist_id: T }, ["wishlist_id"]),
    run: async (c, a) => {
      const id = str(a, "wishlist_id", true)!;
      const { data } = await c.db.from("wishlist_destinations").select("id, name").eq("id", id).eq("user_id", c.userId).maybeSingle();
      if (!data) throw new ToolError("No wishlist place of yours has that id.");
      const { error } = await c.db.from("wishlist_destinations").delete().eq("id", id).eq("user_id", c.userId);
      if (error) throw new ToolError(error.message);
      return { ok: true, removed: (data as { name: string }).name };
    },
  },
  {
    name: "add_been_place", description: "Mark a place the user has been without a Roam journey (a past trip from before Roam): a Been pin on their world map, looked up on Google. Give year if they said when. A trip they planned in Roam is already on the map; don't add it again.",
    inputSchema: S({ query: { type: "string", description: "e.g. 'Lisbon, Portugal'" }, google_place_id: T, year: { type: "integer", description: "The year they went, e.g. 2016" } }),
    run: async (c, a) => {
      if (!str(a, "query") && !str(a, "google_place_id")) throw new ToolError("query is required");
      if (a.year != null && validYear(a.year) == null) throw new ToolError("year must be a year up to this one, e.g. 2016");
      const p = await place(c, a, null, null);
      const { data: row } = await c.db.from("places").select("title, lat, lng").eq("id", p.place_id).maybeSingle();
      const pl = row as { title: string | null; lat: number | null; lng: number | null } | null;
      if (pl?.lat == null || pl.lng == null) throw new ToolError("Google has no location for that place.");
      const { data: have } = await c.db.from("been_places").select("id, name, place_id").eq("user_id", c.userId).eq("place_id", p.place_id).limit(1);
      const dup = (have as { id: string; name: string }[] | null)?.[0];
      if (dup) return { ok: true, already: `${dup.name} is already on the map`, been_id: dup.id };
      const { data, error } = await c.db.from("been_places").insert({ user_id: c.userId, name: pl.title || p.title, lat: pl.lat, lng: pl.lng, year: validYear(a.year), source: "connector", place_id: p.place_id }).select("id").single();
      if (error) throw new ToolError(error.message);
      return { ok: true, been_id: (data as { id: string }).id, name: pl.title || p.title };
    },
  },
  {
    name: "set_been_year", description: "Set the year the user went to a place they have been (get_world_map gives been_id; journeys already have their dates).",
    inputSchema: S({ been_id: T, year: { type: "integer" } }, ["been_id", "year"]),
    run: async (c, a) => {
      const y = validYear(a.year);
      if (y == null) throw new ToolError("year must be a year up to this one, e.g. 2016");
      const id = str(a, "been_id", true)!;
      const { data } = await c.db.from("been_places").select("id").eq("id", id).eq("user_id", c.userId).maybeSingle();
      if (!data) throw new ToolError("No place of yours has that id.");
      const { error } = await c.db.from("been_places").update({ year: y }).eq("id", id);
      if (error) throw new ToolError(error.message);
      return { ok: true, been_id: id, year: y };
    },
  },
  {
    name: "get_today",
    description: "What is happening today and tomorrow on the trip the user is on (or the next one, if none is on): each day's plan in order (time, title, address, booked true/false, confirmation), the weather (only when the date is within about 16 days; no forecast reaches further), and heads_up — things to tell the user: a stop that is closed or opens late, a flight, checking in or out, rain, the last day. Pass the user's local date. Leave trip_id out to use the trip happening on that date.",
    inputSchema: S({ trip_id: T, date: { type: "string", description: "The user's local date, YYYY-MM-DD. Default: today (UTC)." } }),
    run: async (c, a) => {
      const today = date(a, "date") ?? new Date().toISOString().slice(0, 10);
      const tomorrow = addDays(today, 1);
      type TripRow = { id: string; title: string; destination: string | null; destination_lat: number | null; destination_lng: number | null; start_date: string; end_date: string };
      let t: TripRow, underway: boolean;
      if (str(a, "trip_id")) {
        t = await ownTrip(c, str(a, "trip_id"));
        underway = t.start_date <= today && today <= t.end_date;
      } else {
        const { data } = await c.db.from("trips").select("id, title, destination, destination_lat, destination_lng, start_date, end_date").eq("user_id", c.userId).not("archived", "is", true);
        const pick = pickTrip(((data ?? []) as TripRow[]).filter((x) => x.start_date && x.end_date), today);
        if (!pick) return { underway: false, message: "No trip is on today and none is coming up." };
        ({ trip: t, underway } = pick);
      }
      const trip = { id: t.id, title: t.title, destination: t.destination, start_date: t.start_date, end_date: t.end_date };
      if (!underway) {
        const days = Math.round((Date.parse(t.start_date) - Date.parse(today)) / 86_400_000);
        return { underway: false, trip, app_url: appUrl(c, t.id), ...(days > 0 ? { starts_in_days: days } : {}), message: days > 0 ? `Not on a trip today. ${t.title} starts ${t.start_date}.` : `${t.title} has ended.` };
      }
      const [{ data: days }, { data: cards }, wx] = await Promise.all([
        c.db.from("days").select("id, date, day_number, theme").eq("trip_id", t.id).in("date", [today, tomorrow]),
        c.db.from("cards").select("id, day_id, status, start_time, end_time, position, confirmed, details, place:places (title, type, sub_type, address, hours)").eq("trip_id", t.id).not("archived", "is", true).neq("status", "cut"),
        forecast(t.destination_lat, t.destination_lng, today, tomorrow),
      ]);
      const ds = (days ?? []) as TodayDay[], cs = (cards ?? []) as unknown as TodayCard[];
      const stays = cs.filter((x) => typeof x.details?.check_out === "string" && x.status !== "interested");
      return {
        underway: true,
        trip,
        app_url: appUrl(c, t.id),
        today: dayOut("today", ds.find((d) => d.date === today) ?? null, cs, stays, t.end_date, wx[today] ?? null),
        tomorrow: dayOut("tomorrow", ds.find((d) => d.date === tomorrow) ?? null, cs, stays, t.end_date, wx[tomorrow] ?? null),
      };
    },
  },
  {
    name: "get_trip", description: "Read a whole trip (with app_url, the link that opens it in the Roam app): every day with its cards in time order (places, stays, flights, travel, events, notes), map_places (cards on the trip's map with no day, including any sent back with update_card date: null), duplicates, pace (days with an empty morning or afternoon, and light days with at most one thing to do: fill them before handing the trip back), been_before (the places, restaurants and activities from the user's earlier trips to this city: plan new ones, and add one of these again only if the user asks), repeats (cards on this trip they already did on an earlier trip), warnings (nights with no stay, two stays on one night, a hotel booked for a night spent on a plane, a flight landing after the trip: fix them before presenting the trip), each day's night (the stay, 'On the ship', or 'Night in transit' when a flight is in the air that night), each flight's departure and arrival with their own dates, clocks and airports (a red-eye arrives the next day: say both dates when you describe it), and guides: what the cruise line or host gave (shore excursions by port, restaurants, things to do, services like a massage or groceries), one short line per tip. Plan from the guides first: they are what the traveller was actually offered. get_guide gives one in full, with how to add each tip. Card ids here are what update_card and remove_card take.",
    inputSchema: S({ trip_id: T }, ["trip_id"]),
    run: async (c, a) => {
      const t = await ownTrip(c, str(a, "trip_id"));
      const [{ data: days }, { data: cards }, { data: guides }] = await Promise.all([
        c.db.from("days").select("id, date, day_number, theme").eq("trip_id", t.id).order("date"),
        c.db.from("cards").select("id, version, day_id, place_id, status, start_time, end_time, confirmed, details, place:places (title, type, sub_type, address, google_place_id)").eq("trip_id", t.id).not("archived", "is", true).neq("status", "cut").order("start_time", { ascending: true, nullsFirst: false }),
        c.db.from("trip_guides").select("id, title, content").eq("trip_id", t.id).order("created_at"),
      ]);
      const rows = (cards ?? []) as unknown as Row[];
      // Both ends of every flight and every night of the trip (13 Dec 2026, a demo red-eye: the flight read
      // "18:30–06:30" with no dates, and nothing said why the first night had no hotel).
      const dayList = (days ?? []) as { id: string; date: string; day_number: number; theme: string | null }[];
      const nc = nightCheck(t, dayList, nightCards(rows as unknown as NightRow[], dayList));
      const withFlight = (r: Row) => {
        const o = cardOut(r);
        const f = nc.flights.find((x) => x.card_id === r.id);
        return f ? { ...o, time: f.depart_time, flight: f.label, depart: { date: f.depart_date, time: f.depart_time, airport: f.from, tz: f.depart_tz }, arrive: { date: f.arrive_date, time: f.arrive_time, airport: f.to, tz: f.arrive_tz }, ...(f.days_later ? { arrives_days_later: f.days_later } : {}) } : o;
      };
      const hist = await historyFor(c, { id: t.id, destination: t.destination, lat: t.destination_lat, lng: t.destination_lng, start_date: t.start_date });
      const repeats = rows.flatMap((r) => {
        const v = visitedBefore(hist.visits, { place_id: (r as { place_id?: string | null }).place_id ?? null, google_place_id: (r.place as { google_place_id?: string | null } | null)?.google_place_id ?? null });
        return v ? [{ card_id: r.id, place: v.place, before: visitLine(v) }] : [];
      });
      return {
        trip: t,
        app_url: appUrl(c, t.id),
        // Fix these before showing the trip to anyone: nights with no stay, two stays on a night, a hotel on a night in the air.
        warnings: nc.warnings,
        days: dayList.map((d) => {
          const night = nightLine(nc.nights.find((n) => n.date === d.date));
          return { date: d.date, day: d.day_number, title: d.theme, ...(night ? { night } : {}), cards: rows.filter((r) => r.day_id === d.id).map(withFlight) };
        }),
        // Ideas on the trip's map with no day, card ids included, so a card sent back with
        // update_card date: null can be found, rescheduled or removed (28 Nov 2026 feedback).
        map_places: rows.filter((r) => !r.day_id).map(cardOut),
        // The same place on more than one card (28 Nov 2026 feedback: Kayaba Coffee twice).
        duplicates: (() => {
          const by = new Map<string, Row[]>();
          for (const r of rows as (Row & { place_id?: string | null })[]) { const k = (r as { place_id?: string | null }).place_id; if (k) by.set(k, [...(by.get(k) ?? []), r]); }
          return Array.from(by.values()).filter((l) => l.length > 1 && !l.some((r) => r.details && ("from" in r.details || "check_out" in r.details))).map((l) => ({ place: l[0].place?.title, card_ids: l.map((r) => r.id) }));
        })(),
        // Empty half-days and light days (12 Dec 2026, lib/mcp/pace): fill them before the user asks.
        pace: paceCheck((days ?? []) as PaceDay[], rows as unknown as PaceCard[]),
        // What they did on earlier trips here (12 Dec 2026, lib/mcp/history).
        ...(hist.trips.length ? {
          been_before: { trips: hist.trips.map((x) => ({ title: x.title, dates: `${x.start_date} to ${x.end_date}` })), places: hist.visits.map((v) => ({ place: v.place, kind: v.kind, trip: v.trip, date: v.date })) },
          repeats,
        } : {}),
        // Guides (6 Dec 2026): a booklet's 116 tours cost a few thousand characters here, not the booklet.
        guides: ((guides ?? []) as { id: string; title: string; content: GuideContent }[]).map((g) => ({ guide_id: g.id, title: g.title, ...guideSummary(g.content) })),
      };
    },
  },
  {
    name: "get_guide", description: "One of the trip's guides in full (get_trip lists them): every tip with what it is, and add: the exact call that puts it on the trip the way the app's + does (a place on the map, a tour on its port's day, a service as a note). Give place (a port or stay name, as get_trip shows it) to read just that one. For a service, add a date to the add_note call; add a time to any of them if the user chose one.",
    inputSchema: S({ trip_id: T, guide_id: T, place: { type: "string", description: "A port or stay name from get_trip's guides; leave out for all" } }, ["trip_id", "guide_id"]),
    run: async (c, a) => {
      const t = await ownTrip(c, str(a, "trip_id"));
      const { data } = await c.db.from("trip_guides").select("id, trip_id, title, content").eq("id", str(a, "guide_id", true)!).maybeSingle();
      const g = data as { id: string; trip_id: string; title: string; content: GuideContent } | null;
      if (!g || g.trip_id !== t.id) throw new ToolError("No guide on this trip has that id. Use get_trip.");
      const want = str(a, "place")?.toLowerCase() ?? null;
      const places = g.content.places.filter((p) => !want || p.name.toLowerCase().includes(want));
      if (want && !places.length) throw new ToolError(`No place called ${str(a, "place")} in this guide. It has: ${g.content.places.map((p) => p.name).join(", ")}.`);
      return {
        guide_id: g.id, title: g.title, good_to_know: guideSummary(g.content).good,
        places: places.map((p) => ({
          place: p.name, date: p.date, hours: p.hours, near: p.near,
          groups: p.groups.map((gr) => ({
            label: gr.label, kind: gr.kind,
            tips: gr.items.map((it) => ({ name: it.name, sub: it.sub || undefined, detail: it.detail, ...(it.card_id ? { on_trip: it.where ?? true } : { add: guideAddCall(t.id, g.title, p, gr, it) }) })),
          })),
        })),
      };
    },
  },
  {
    name: "add_guide", description: "Keep a guide the user pasted on the trip: a host's message, a house guide's text, a list of shore excursions. Roam reads it once into tips (places, tours, services, good-to-know) that get_trip and get_guide then show, and that the user sees under Bookings → Guides. Only for text the user gave you for this trip. A PDF or photo: ask them to upload it in Bookings → Guides.",
    inputSchema: S({ trip_id: T, text: { type: "string", description: "The guide's text, as the user gave it" }, title: { type: "string", description: "e.g. 'Message from the villa host'" } }, ["trip_id", "text"]),
    run: async (c, a) => {
      const t = await ownTrip(c, str(a, "trip_id"));
      const text = str(a, "text", true)!;
      const apiKey = process.env.ANTHROPIC_API_KEY;
      if (!apiKey) throw new ToolError("Reading guides isn't set up.");
      let spendDb: Db | null = null;
      try { spendDb = createAdminClient(); } catch { spendDb = null; }
      if (await overBudget(spendDb)) throw new ToolError("Reading guides is paused until tomorrow.");
      let out;
      try {
        out = await readGuide(new Anthropic({ apiKey }), { kind: "text", text }, t);
      } catch (e) {
        if (e instanceof GuideReadError) throw new ToolError(e.message);
        throw e;
      }
      await addSpend(spendDb, "read guide", out.usage as never, out.model);
      const title = str(a, "title") ?? out.title ?? "Message from your host";
      const { data, error } = await c.db.from("trip_guides").insert({ trip_id: t.id, user_id: c.userId, title, source: "text", source_name: "From Claude", content: out.content }).select("id").single();
      if (error || !data) throw new ToolError("Couldn't save that guide. Try again.");
      return { guide_id: (data as { id: string }).id, title, tips: guideCountLabel(out.content), ...guideSummary(out.content) };
    },
  },
  {
    name: "create_trip", description: "Create a new trip with a day for every date. Returns its trip_id. Then fill it with add_places, add_stay, add_flight, add_travel, add_note.",
    inputSchema: S({ title: T, destination: { type: "string", description: "Where, e.g. 'Tuscany, Italy'" }, start_date: T, end_date: T, party_size: { type: "integer" }, kids_ages: { type: "array", items: { type: "integer" } } }, ["title", "destination", "start_date", "end_date"]),
    run: async (c, a) => {
      const title = str(a, "title", true)!, dest = str(a, "destination", true)!, start = date(a, "start_date", true)!, end = date(a, "end_date", true)!;
      if (end < start) throw new ToolError("end_date is before start_date");
      // The paywall (30 Nov 2026): the connector writes as the service role, which the trips trigger
      // lets through, so the rule is checked here. A second trip with nothing bought gets the pass link
      // for the AI to hand its user, before any paid lookup.
      const [{ data: ent }, { data: owned }] = await Promise.all([
        c.db.from("users").select("has_paid, trip_credits, pass_until").eq("id", c.userId).maybeSingle(),
        c.db.from("trips").select("title").eq("user_id", c.userId),
      ]);
      if (!canCreateJourney(ent as Entitlement | null, (owned ?? []) as { title: string | null }[])) {
        const site = c.origin && /^https?:\/\/[^/]+$/.test(c.origin) ? c.origin : SITE;
        throw new ToolError(`Their first trip in Roam was free. To start another, they need a Roam pass (${PLANS.trip.label} for this trip, or ${PLANS.year.label} for every trip for a year): ${site}${PASS_PATH} . Give the user this link exactly as written, and once they say it's done, call create_trip again.`);
      }
      const hit = (await search(c, dest, null, 1))[0];
      const id = crypto.randomUUID();
      const size = Number.isInteger(a.party_size) ? Number(a.party_size) : null;
      const kids = Array.isArray(a.kids_ages) ? a.kids_ages.filter((x) => Number.isInteger(x)) as number[] : [];
      const { error } = await c.db.from("trips").insert({
        id, user_id: c.userId, title, destination: dest, destination_lat: hit?.lat ?? null, destination_lng: hit?.lng ?? null,
        start_date: start, end_date: end, party_size: size, ...(kids.length ? { party_ages: kids } : {}), status: "planning",
      });
      if (error) throw new ToolError(/allowance|payment|paid/i.test(error.message) ? "Your free journey is used. Unlock more in Roam first." : `Couldn't create the trip (${error.message}).`);
      const days = datesBetween(start, end).map((d, i) => ({ id: crypto.randomUUID(), trip_id: id, date: d, day_number: i + 1 }));
      await c.db.from("days").insert(days);
      // The cover photo, as the new-journey form asks for one (28 Nov 2026: Muse's Montreal trip had none).
      const cover = await fetchAndStoreCover(c.db, id, dest).catch(() => null);
      const { warnings } = nightCheck({ start_date: start, end_date: end }, days, []);
      return { trip_id: id, app_url: appUrl(c, id), days: days.length, cover: !!cover, ...(warnings.length ? { warnings } : {}) };
    },
  },
  {
    name: "update_trip", description: "Rename a trip, change its party size, or change its dates. New dates get new days; a day that would be dropped must be empty first. travellers sets who is going, each with a birthdate, so booking links and searches use everyone's age on the travel dates (a child's age changes with birthdays; typed ages go stale); it replaces the trip's traveller list and sets the party size.",
    inputSchema: S({ trip_id: T, title: T, party_size: { type: "integer" }, start_date: T, end_date: T, travellers: TRAVELLERS }, ["trip_id"]),
    run: async (c, a) => {
      const t = await ownTrip(c, str(a, "trip_id"));
      const who = travellersIn(a);
      const start = date(a, "start_date") ?? t.start_date, end = date(a, "end_date") ?? t.end_date;
      if (end < start) throw new ToolError("end_date is before start_date");
      const patch: Record<string, unknown> = {};
      if (str(a, "title")) patch.title = str(a, "title");
      if (Number.isInteger(a.party_size)) patch.party_size = a.party_size;
      if (start !== t.start_date || end !== t.end_date) {
        const want = new Set(datesBetween(start, end));
        const { data: days } = await c.db.from("days").select("id, date").eq("trip_id", t.id);
        const have = (days ?? []) as { id: string; date: string }[];
        const drop = have.filter((d) => !want.has(d.date));
        if (drop.length) {
          const { count } = await c.db.from("cards").select("id", { count: "exact", head: true }).in("day_id", drop.map((d) => d.id)).not("archived", "is", true);
          if (count) throw new ToolError(`Days outside the new dates still have ${count} card(s). Move or remove them first.`);
          // An archived card still points at its day and would block the delete (28 Nov 2026 feedback:
          // the removed test flight kept an empty Apr 1 on the Japan trip). It keeps its history, dayless.
          await c.db.from("cards").update({ day_id: null }).in("day_id", drop.map((d) => d.id));
          const { error: delErr } = await c.db.from("days").delete().in("id", drop.map((d) => d.id));
          if (delErr) throw new ToolError(`Couldn't remove the days outside the new dates (${delErr.message}).`);
        }
        const haveDates = new Set(have.map((d) => d.date));
        const add = Array.from(want).filter((d) => !haveDates.has(d)).map((d) => ({ id: crypto.randomUUID(), trip_id: t.id, date: d, day_number: 0 }));
        if (add.length) await c.db.from("days").insert(add);
        const { data: all } = await c.db.from("days").select("id, date").eq("trip_id", t.id).order("date");
        const ordered = (all ?? []) as { id: string }[];
        for (let i = 0; i < ordered.length; i++) await c.db.from("days").update({ day_number: i + 1 }).eq("id", ordered[i].id);
        patch.start_date = start; patch.end_date = end;
      }
      if (who) {
        patch.party_size = who.length;
        await c.db.from("people").delete().eq("trip_id", t.id);
        const { error } = await c.db.from("people").insert(who.map((p, i) => ({ id: crypto.randomUUID(), trip_id: t.id, name: p.name, birthdate: p.birthdate, position: i })));
        if (error) throw new ToolError(`Couldn't save the travellers (${error.message}).`);
      }
      if (Object.keys(patch).length) await c.db.from("trips").update(patch).eq("id", t.id);
      return { ok: true, ...patch, ...(who ? { travellers: who.map((p) => p.name) } : {}) };
    },
  },
  {
    // 5 Dec 2026, Brennan: the AI shares a trip the way Trip settings does: type the address, Roam emails the link.
    name: "share_trip", description: "Share a trip with other people: Roam emails each address its invite with the trip's link (no account needed to open it), the same as Share in the app's trip settings. Only for addresses the user gave you for this, in their own words; read them back to the user and get their yes before calling, since it sends real email. Set user_asked: true. Up to 10 at once. get_sharing shows who already has it.",
    inputSchema: S({ trip_id: T, emails: { type: "array", items: { type: "string" }, description: "Email addresses to invite" }, user_asked: { type: "boolean", description: "true only when the user named these addresses and said to share" } }, ["trip_id", "emails", "user_asked"]),
    run: async (c, a) => {
      const t = await ownTrip(c, str(a, "trip_id"));
      if (a.user_asked !== true) throw new ToolError("Share only with addresses the user gave you and said to share with; confirm them, then set user_asked: true.");
      const raw = (Array.isArray(a.emails) ? a.emails : []).map((e) => (typeof e === "string" ? e.trim() : "")).filter(Boolean);
      const emails = raw.filter((e, i) => raw.findIndex((x) => x.toLowerCase() === e.toLowerCase()) === i);
      if (!emails.length) throw new ToolError("Give at least one email address.");
      if (emails.length > 10) throw new ToolError("Up to 10 addresses at once.");
      const bad = emails.filter((e) => !looksLikeEmail(e));
      if (bad.length) throw new ToolError(`These don't look like email addresses: ${bad.join(", ")}`);
      const { data: u } = await c.db.from("users").select("name, email").eq("id", c.userId).maybeSingle();
      const me = (u ?? {}) as { name?: string | null; email?: string | null };
      const { data: tr } = await c.db.from("trips").select("share_token, destination, cover_image_url").eq("id", t.id).maybeSingle();
      let token = (tr as { share_token?: string | null } | null)?.share_token ?? null;
      if (!token) {
        token = newShareToken();
        const { error } = await c.db.from("trips").update({ share_token: token }).eq("id", t.id);
        if (error) throw new ToolError("Could not turn on the trip's share link.");
      }
      const site = c.origin && /^https?:\/\/[^/]+$/.test(c.origin) ? c.origin : SITE;
      const link = `${site}/journey/${token}`;
      const key = process.env.RESEND_API_KEY;
      if (!key) return { sent: [], link, message: "Roam can't send email right now. Give the user this link to send themselves." };
      const own = (me.email ?? "").toLowerCase();
      const look = (tr ?? {}) as { destination?: string | null; cover_image_url?: string | null };
      const summary = await loadInviteSummary(c.db, t.id, look.destination ?? null);
      const sent: string[] = [], failed: { email: string; reason: string }[] = [], skipped: string[] = [];
      for (const to of emails) {
        if (own && to.toLowerCase() === own) { skipped.push(to); continue; }
        const r = await sendInviteMail(key, inviteMail({ to, url: link, senderName: me.name || me.email || "Someone", senderEmail: me.email, journey: t.title || "a journey", start: t.start_date, end: t.end_date, from: FROM_DEFAULT, cover: look.cover_image_url, summary }));
        if (r.ok) { sent.push(to); await recordInvite(c.db, t.id, to, c.userId); }
        else failed.push({ email: to, reason: r.detail });
      }
      return { sent, ...(failed.length ? { failed } : {}), ...(skipped.length ? { skipped_own_address: skipped } : {}), link };
    },
  },
  {
    name: "get_sharing", description: "Who a trip is shared with: the people who joined it, everyone emailed an invite (and whether they opened it), and the share link if it is on.",
    inputSchema: S({ trip_id: T }, ["trip_id"]),
    run: async (c, a) => {
      const t = await ownTrip(c, str(a, "trip_id"));
      const [{ data: tr }, { data: members }, { data: inv }] = await Promise.all([
        c.db.from("trips").select("share_token").eq("id", t.id).maybeSingle(),
        c.db.from("trip_members").select("user_id").eq("trip_id", t.id).eq("role", "guest"),
        c.db.from("trip_invites").select("email, created_at, accepted_at").eq("trip_id", t.id),
      ]);
      const ids = ((members ?? []) as { user_id: string }[]).map((m) => m.user_id);
      const { data: people } = ids.length ? await c.db.from("users").select("name, email").in("id", ids) : { data: [] };
      const token = (tr as { share_token?: string | null } | null)?.share_token ?? null;
      const site = c.origin && /^https?:\/\/[^/]+$/.test(c.origin) ? c.origin : SITE;
      return {
        link: token ? `${site}/journey/${token}` : null,
        joined: ((people ?? []) as { name: string | null; email: string | null }[]).map((p) => ({ name: p.name, email: p.email })),
        invited: ((inv ?? []) as { email: string; created_at: string; accepted_at: string | null }[]).map((i) => ({ email: i.email, sent: i.created_at, opened: !!i.accepted_at })),
      };
    },
  },
  {
    name: "set_day_title", description: "Give a day its title, e.g. 'Florence (David)'.",
    inputSchema: S({ trip_id: T, date: T, title: T }, ["trip_id", "date", "title"]),
    run: async (c, a) => {
      const t = await ownTrip(c, str(a, "trip_id"));
      await c.db.from("days").update({ theme: str(a, "title", true) }).eq("id", await dayId(c, t.id, date(a, "date", true)!));
      return { ok: true };
    },
  },
  {
    name: "find_places", description: "Search Google for places, near the trip's destination when trip_id is given. Returns names, addresses, ratings and google_place_ids for add_places.",
    inputSchema: S({ query: T, trip_id: T }, ["query"]),
    run: async (c, a) => {
      const t = str(a, "trip_id") ? await ownTrip(c, str(a, "trip_id")) : null;
      return { results: await search(c, str(a, "query", true)!, t ? { lat: t.destination_lat, lng: t.destination_lng } : null) };
    },
  },
  {
    name: "search_flights", on: () => flightSearchOn(),
    description: "Find live flights that suit a trip: 3 to 5 options (best all-round, cheapest, fastest, cheapest nonstop), each with why it's there, its times, stops, flight numbers and the price for the whole party. The trip fills in what you leave out: the traveller's home airport, the airport the trip flies into, its dates, and who's going (children by age). Prices come from KAYAK. Nothing is booked: show the options, let the traveller book the one they want through its book.url, then put it on the trip with add_flight (each option carries its add_flight settings). While Roam's KAYAK access is on its test feed, every result carries sandbox: true and its prices are SAMPLE PRICES FROM A TEST FEED, NOT REAL: never present them as real prices or real availability, and use get_booking_links for the real searches.",
    inputSchema: S({
      trip_id: T, from: { type: "string", description: "IATA code; default the traveller's home airport" }, to: { type: "string", description: "IATA code; default the airport the trip flies into" },
      depart_date: { type: "string", description: "YYYY-MM-DD; default the trip's first day" }, return_date: { type: "string", description: "YYYY-MM-DD; default the trip's last day" },
      one_way: { type: "boolean" }, cabin: { type: "string", enum: ["economy", "premium_economy", "business", "first"] }, nonstop_only: { type: "boolean" },
      adults: { type: "integer", description: "Default: the trip's party, less its children" }, child_ages: { type: "array", items: { type: "integer" }, description: "Default: the trip's children" },
      max_results: { type: "integer", description: "1 to 5, default 5" },
    }, ["trip_id"]),
    run: async (c, a) => {
      const t = await ownTrip(c, str(a, "trip_id"));
      try { return await searchFlights(c.db, c.userId, t, a, process.env, { ip: c.clientIp }); } catch (e) { if (e instanceof FlightSearchError) throw new ToolError(e.message); throw e; }
    },
  },
  {
    name: "search_hotels", on: () => flightSearchOn(),
    description: "Find hotels that suit a trip: 3 to 5 options (best all-round, cheapest, best rated), each with why it's there, stars, guest rating, the room and the price for the whole stay and party. The trip fills in what you leave out: where it is, its dates and who's going (children by age). Prices come from KAYAK. Nothing is booked: show the options, let the traveller book the one they want through its book.url, then put it on the trip with add_stay (each option carries its add_stay settings). While Roam's KAYAK access is on its test feed, every result carries sandbox: true and its prices are SAMPLE PRICES FROM A TEST FEED, NOT REAL: never present them as real prices or real availability, and use get_booking_links for the real searches.",
    inputSchema: S({
      trip_id: T, near: { type: "string", description: "A town or neighbourhood, e.g. 'Trastevere, Rome'; default the trip's destination" },
      check_in_date: { type: "string", description: "YYYY-MM-DD; default the trip's first day" }, check_out_date: { type: "string", description: "YYYY-MM-DD; default the trip's last day" },
      adults: { type: "integer", description: "Default: the trip's party, less its children" }, child_ages: { type: "array", items: { type: "integer" }, description: "Default: the trip's children" },
      rooms: { type: "integer", description: "Default: four people to a room" }, min_stars: { type: "integer", description: "1 to 5" }, max_results: { type: "integer", description: "1 to 5, default 5" },
    }, ["trip_id"]),
    run: async (c, a) => {
      const t = await ownTrip(c, str(a, "trip_id"));
      try { return await searchHotels(c.db, t, a, process.env, { ip: c.clientIp }); } catch (e) { if (e instanceof FlightSearchError) throw new ToolError(e.message); throw e; }
    },
  },
  {
    name: "search_cars", on: () => flightSearchOn(),
    description: "Find rental cars that suit a trip: 3 to 5 options that ALL seat the party (best all-round, cheapest, cheapest automatic, most room for bags; minivans and full-size SUVs first for six or more), each with why it's there, the car, agency, pick-up spot, cancellation and the price for the whole rental. The trip fills in what you leave out: the airport its flights land at, its dates and how many are going. Prices come from KAYAK. Nothing is booked: show the options, let the traveller book the one they want through its book.url, then put it on the trip with add_car_rental (each option carries its add_car_rental settings). Show each option's seats and bags. If nothing seats the party, options is empty: say so plainly; any under_capacity cars do not fit and are never a recommendation. If the note says TEST DATA, the prices are made up: say so.",
    inputSchema: S({
      trip_id: T, pickup: { type: "string", description: "Airport code (e.g. PSA) or a town; default where the trip's flights land" },
      pickup_date: { type: "string", description: "YYYY-MM-DD; default the trip's first day" }, pickup_time: { type: "string", description: "HH:MM, default 12:00; use an hour after the flight lands" },
      dropoff_date: { type: "string", description: "YYYY-MM-DD; default the trip's last day" }, dropoff_time: { type: "string", description: "HH:MM, default 10:00" },
      min_seats: { type: "integer", description: "Seats the car must have; only cars with at least this many come back. Default: everyone on the trip" }, automatic_only: { type: "boolean" }, max_results: { type: "integer", description: "1 to 5, default 5" },
    }, ["trip_id"]),
    run: async (c, a) => {
      const t = await ownTrip(c, str(a, "trip_id"));
      try { return await searchCars(c.db, c.userId, t, a, process.env, { ip: c.clientIp }); } catch (e) { if (e instanceof FlightSearchError) throw new ToolError(e.message); throw e; }
    },
  },
  {
    name: "search_tours", on: () => tourSearchOn(),
    description: "Find tours, activities and experiences for a trip on Viator: 3 to 5 options (Viator's top match, best rated, most booked, cheapest, a private one), each with why it's there, how long it runs, its guest rating, cancellation, and the from-price per adult. Give query for what they want ('cooking class', 'Vatican skip the line', 'boat day kids'); leave it out for the place's best overall. The trip fills in where and when. Nothing is booked: show the options, let the traveller book the one they want through its book.url (keep that link unchanged), then put it on its day with add_tour (each option carries its add_tour settings).",
    inputSchema: S({
      trip_id: T, query: { type: "string", description: "What kind of tour or activity; default the place's best overall" },
      near: { type: "string", description: "A town or city, e.g. 'Florence'; default the trip's destination" },
      from_date: { type: "string", description: "YYYY-MM-DD; default the trip's first day" }, to_date: { type: "string", description: "YYYY-MM-DD; default the trip's last day" },
      max_hours: { type: "number", description: "Longest it may run, e.g. 4 for half a day" }, private_only: { type: "boolean" },
      max_results: { type: "integer", description: "1 to 10, default 5" },
    }, ["trip_id"]),
    run: async (c, a) => {
      const t = await ownTrip(c, str(a, "trip_id"));
      try { return await searchTours(t, a, process.env); } catch (e) { if (e instanceof FlightSearchError) throw new ToolError(e.message); throw e; }
    },
  },
  {
    name: "get_booking_links",
    description: "The real booking searches the Roam app's Bookings area opens for a trip: a Kayak flights search, a Kayak car rental search, a Kayak hotels search, and Viator tours. Each comes with its full url (open it, or hand it to the traveller unchanged), the criteria encoded in it (airports, dates, travellers with children's ages, pick-up and drop-off, seats), provider, mode ('production' is the live public site; 'sandbox' would be test data) and status (booked, open or skip, as the app's To book list shows it). Links only, no prices: for prices the traveller opens the link. The trip fills in everything you leave out exactly as the app does (home airport, the airports its flights use, its dates, its party and children's ages, where the car is picked up and how many seats); the overrides change only that part of the search.",
    inputSchema: S({
      trip_id: T,
      from: { type: "string", description: "Flights: IATA code; default the traveller's home airport" },
      to: { type: "string", description: "Flights: IATA code, or up to three comma-separated (e.g. 'PSA,FLR'); default the airports the trip flies into" },
      depart_date: { type: "string", description: "Flights: YYYY-MM-DD; default the trip's outbound flight day" },
      return_date: { type: "string", description: "Flights: YYYY-MM-DD; default the trip's last day" },
      pickup: { type: "string", description: "Car: airport code (e.g. PSA) or a town; default where the trip's flights land" },
      pickup_date: { type: "string", description: "Car: YYYY-MM-DD; default the day the flight lands" },
      dropoff_date: { type: "string", description: "Car: YYYY-MM-DD; default the trip's last day" },
      min_seats: { type: "integer", description: "Car: seats needed; default everyone on the trip" },
      adults: { type: "integer", description: "Flights and hotels: adults (18+); default the trip's party" },
      child_ages: { type: "array", items: { type: "integer" }, description: "Flights and hotels: each child's age ON THE TRAVEL DATES; default from the travellers' birthdates, else the trip's saved ages" },
    }, ["trip_id"]),
    run: async (c, a) => {
      const t = await ownTrip(c, str(a, "trip_id"));
      const loaded = await loadCheckInput(c.db, t.id, c.userId);
      if (!loaded) throw new ToolError("No trip of yours has that id. Use list_trips.");
      // No airport cached for the destination yet (12 Dec 2026: New York's link had an empty destination
      // because its Bookings sheet had never been opened): look it up once, the way the sheet does.
      if (Array.isArray(loaded.input.airports) && !loaded.input.airports.length && t.destination) {
        const key = process.env.ANTHROPIC_API_KEY;
        const found = await lookupAirports(c.db, key ? new Anthropic({ apiKey: key }) : null, t.destination, t.destination_lat, t.destination_lng);
        if (found?.length) loaded.input.airports = found;
      }
      const overrides: LinkOverrides = {};
      for (const k of ["from", "to", "depart_date", "return_date", "pickup", "pickup_date", "dropoff_date"] as const) { const v = str(a, k); if (v) overrides[k] = v; }
      if (a.min_seats !== undefined && a.min_seats !== null) overrides.min_seats = Number(a.min_seats);
      if (a.adults !== undefined && a.adults !== null) overrides.adults = Number(a.adults);
      if (Array.isArray(a.child_ages)) overrides.child_ages = a.child_ages as number[];
      // Where the party's ages came from, so the AI knows whether to trust them.
      const bds = (loaded.input.birthdates ?? []).filter((b): b is string => !!b && /^\d{4}-\d{2}-\d{2}/.test(b));
      const size = loaded.trip.party_size ?? 0;
      const party = partyOf(loaded.input);
      const from = overrides.adults !== undefined || overrides.child_ages ? "given in this call" : bds.length && bds.length >= size ? `the travellers' birthdates (ages on ${loaded.trip.start_date})` : loaded.trip.party_ages?.length ? "the ages saved on the trip" : "the head count (no ages saved)";
      try {
        const links = bookingLinks(checklistRows(loaded.input), toursRow(loaded.input), overrides);
        const warnings: string[] = [];
        if (links.flights && !(links.flights.criteria as { route_complete?: boolean }).route_complete) warnings.push(`No airport is known for ${t.destination ?? "the destination"}: pass to (an IATA code, e.g. JFK) and the link will include it.`);
        if (!overrides.child_ages && from === "the ages saved on the trip" && party.children.length) warnings.push("The children's ages are the ones saved on the trip, not worked out from birthdays. If a child has a birthday before the trip, pass child_ages (their ages on the travel dates), or save everyone's birthdate with update_trip travellers.");
        return { trip_id: t.id, title: t.title, party: { adults: party.adults, child_ages: party.children, from }, ...links, ...(warnings.length ? { warnings } : {}), note: "Real searches on the providers' public sites, the same ones the Roam app opens. No prices here: open a url to see live prices and book." };
      } catch (e) { if (e instanceof LinkInputError) throw new ToolError(e.message); throw e; }
    },
  },
  {
    name: "add_places", description: "Add places to a trip, each on a day at a time or saved to the map. Looked up on Google and filled in (address, hours, photos, category) the way the app does it. Up to 25 at once. A place the user already went to on an earlier trip to this city is refused (it names the trip) unless revisit: true, which is only for when the user asked to go back. Each added place carries warnings: closed on that weekday, opens late or closes early, and any card it overlaps; act on them before moving on.",
    inputSchema: S({ trip_id: T, places: { type: "array", items: placeItem, maxItems: 25 } }, ["trip_id", "places"]),
    run: async (c, a) => {
      const t = await ownTrip(c, str(a, "trip_id"));
      const items = (Array.isArray(a.places) ? a.places : []).slice(0, 25) as Args[];
      if (!items.length) throw new ToolError("places is empty");
      const hist = await historyFor(c, { id: t.id, destination: t.destination, lat: t.destination_lat, lng: t.destination_lng, start_date: t.start_date });
      const added: unknown[] = [], failed: unknown[] = [];
      for (const it of items) {
        try {
          const p = await place(c, it, { lat: t.destination_lat, lng: t.destination_lng }, null);
          const d = date(it, "date");
          const dId = d ? await dayId(c, t.id, d) : null;
          // Already in the trip (28 Nov 2026 feedback: Kayaba Coffee twice on the Japan trip): point at
          // that card, as the app's own add does ("already in your journey"), unless asked again.
          if (it.again !== true) {
            const { data: have } = await c.db.from("cards").select("id, day_id").eq("trip_id", t.id).eq("place_id", p.place_id).not("archived", "is", true).neq("status", "cut").limit(1);
            const dup = (have as { id: string; day_id: string | null }[] | null)?.[0];
            if (dup) {
              const { data: dd } = dup.day_id ? await c.db.from("days").select("date").eq("id", dup.day_id).maybeSingle() : { data: null };
              failed.push({ place: p.title, reason: `Already in this trip (card ${dup.id}, ${(dd as { date: string } | null)?.date ?? "on the map"}). Move it with update_card, or pass again: true for a second visit.`, existing_card_id: dup.id });
              continue;
            }
          }
          // Been there on an earlier trip (12 Dec 2026): plan something new unless the user asked to go back.
          if (it.revisit !== true && hist.visits.length) {
            const { data: g } = await c.db.from("places").select("google_place_id").eq("id", p.place_id).maybeSingle();
            const v = visitedBefore(hist.visits, { place_id: p.place_id, google_place_id: (g as { google_place_id: string | null } | null)?.google_place_id ?? null });
            if (v) { failed.push({ place: p.title, reason: `The user ${visitLine(v)}. Pick somewhere new; pass revisit: true only if the user asked to go back.`, visited_before: { trip: v.trip, date: v.date } }); continue; }
          }
          const details: Record<string, unknown> = {};
          if (str(it, "notes")) details.notes = str(it, "notes");
          Object.assign(details, costDetails(it, currencyForDestination(t.destination)));
          const { data: kind } = await c.db.from("places").select("type, sub_type").eq("id", p.place_id).maybeSingle();
          const k = kind as { type: string | null; sub_type: string | null } | null;
          const start = dId ? toTime(it.start_time, "start_time") : null;
          const end = dId ? (toTime(it.end_time, "end_time") ?? defaultEnd(start, k?.type ?? null, k?.sub_type ?? null)) : null;
          const { data, error } = await c.db.from("cards").insert({
            trip_id: t.id, day_id: dId, place_id: p.place_id, status: dId ? "in_itinerary" : "on_map", position: await nextPosition(c, dId, t.id),
            start_time: start, end_time: end, confirmed: it.booked === true, details, ai_generated: true,
          }).select("id").single();
          if (error) throw new ToolError(error.message);
          const warn = await warningsFor(c, { tripId: t.id, dayId: dId, date: d, start, end, placeId: p.place_id, cardId: (data as { id: string }).id });
          added.push({ card_id: (data as { id: string }).id, title: p.title, date: d ?? "saved to map", ...(start ? { time: `${start.slice(0, 5)}–${end?.slice(0, 5) ?? ""}` } : {}), ...(warn.length ? { warnings: warn } : {}) });
        } catch (e) {
          failed.push({ place: str(it, "query") ?? str(it, "google_place_id"), reason: e instanceof Error ? e.message : String(e) });
        }
      }
      return { added, failed };
    },
  },
  {
    name: "add_stay", description: "Add a hotel, villa or rental: one card on the check-in day that covers every night to check-out.",
    inputSchema: S({ trip_id: T, query: { type: "string", description: "The place, e.g. 'Villa Zambaldi Lucca'" }, google_place_id: T, check_in_date: T, check_out_date: T, check_in_time: { type: "string", description: "HH:MM, default 15:00" }, notes: T, booked: { type: "boolean" }, ...MONEY, ...TERMS }, ["trip_id", "check_in_date", "check_out_date"]),
    run: async (c, a) => {
      const t = await ownTrip(c, str(a, "trip_id"));
      const ci = date(a, "check_in_date", true)!, co = date(a, "check_out_date", true)!;
      if (co <= ci) throw new ToolError("check_out_date must be after check_in_date");
      const p = await place(c, a, { lat: t.destination_lat, lng: t.destination_lng }, { type: "logistics", sub_type: "hotel" });
      const dId = await dayId(c, t.id, ci);
      const { data, error } = await c.db.from("cards").insert({
        trip_id: t.id, day_id: dId, place_id: p.place_id, status: "in_itinerary", position: await nextPosition(c, dId, t.id),
        start_time: toTime(a.check_in_time ?? "15:00", "check_in_time"), end_time: null, confirmed: a.booked === true, ai_generated: true,
        details: { check_out: co, ...(str(a, "notes") ? { notes: str(a, "notes") } : {}), ...costDetails(a), ...termsDetails(a) },
      }).select("id").single();
      if (error) throw new ToolError(error.message);
      const { warnings } = await tripNights(c, t.id);
      return { card_id: (data as { id: string }).id, stay: p.title, nights: datesBetween(ci, co).length - 1, ...(warnings.length ? { warnings } : {}) };
    },
  },
  {
    name: "add_flight", description: "Add a flight on its departure day (date is the day it leaves): airports as IATA codes, local departure and arrival times, each on its own airport's clock. A flight that lands on a later day (a red-eye, a long-haul east) needs nothing more where Roam knows both airports' clocks; say arrive_date (the day it lands) or overnight: true anyway, and Roam refuses one that contradicts the times. The night it is in the air is a night in transit: no hotel that night, and the stay starts the day it lands. A flight up to two days before the trip starts (or after it ends) stretches the trip to include its day. One card per flight, however many are flying: list every traveller in passengers (name and seat) and each gets their own boarding pass on it. A flight that is booked: booked: true with its confirmation. A flight that is only a plan (a likely schedule, a search result not bought yet) is indicative (say indicative: true; it is also the default with no booked and no confirmation); the app marks it Indicative so it is never mistaken for a booking, and update_card booked: true with the confirmation turns it into the booked flight later.",
    inputSchema: S({ trip_id: T, date: T, from_airport: { type: "string", description: "IATA code, e.g. YYZ" }, to_airport: { type: "string", description: "IATA code, e.g. PSA" }, depart_time: T, arrive_time: T, arrive_date: { type: "string", description: "YYYY-MM-DD, the day it lands, when that is not the departure day" }, overnight: { type: "boolean", description: "true when it lands the next day (a red-eye)" }, flight_number: T, airline: T, confirmation: T, passengers: PASSENGERS, notes: T, booked: { type: "boolean" }, indicative: { type: "boolean", description: "A planned flight, not bought; shown as Indicative in the app. The default when booked is not true and there is no confirmation" }, ...MONEY }, ["trip_id", "date", "from_airport", "to_airport", "depart_time", "arrive_time"]),
    run: async (c, a) => {
      const t = await ownTrip(c, str(a, "trip_id"));
      // Indicative unless it is bought (12 Dec 2026): booked: false, or no booked and no confirmation, is a plan.
      if (a.indicative === true && (a.booked === true || str(a, "confirmation"))) throw new ToolError("An indicative flight isn't booked: leave out booked and confirmation, or drop indicative if it is bought.");
      const indicative = a.indicative === true || (a.indicative !== false && a.booked !== true && !str(a, "confirmation"));
      const from = str(a, "from_airport", true)!.toUpperCase(), to = str(a, "to_airport", true)!.toUpperCase();
      const dep = toTime(a.depart_time, "depart_time")!, arr = toTime(a.arrive_time, "arrive_time")!;
      const leaves = date(a, "date", true)!;
      // Both ends' dates before anything is written (13 Dec 2026): a landing the clocks contradict is refused.
      const chk = flightDateCheck({ date: leaves, from, to, depart: dep.slice(0, 5), arrive: arr.slice(0, 5), arrive_date: date(a, "arrive_date"), overnight: typeof a.overnight === "boolean" ? a.overnight : null });
      if (chk.error) throw new ToolError(chk.error);
      const p = await place(c, { query: `${to} airport` }, null, { type: "logistics", sub_type: "flight_arrival" });
      const fd = await flightDay(c, t, leaves);
      const dId = fd.id;
      const { data, error } = await c.db.from("cards").insert({
        trip_id: t.id, day_id: dId, place_id: p.place_id, status: "in_itinerary", position: await nextPosition(c, dId, t.id),
        start_time: dep, end_time: arr, confirmed: a.booked === true, ai_generated: true,
        details: withPassengerList({
          origin_airport: from, arriving_at: to, departure_time: dep.slice(0, 5), arrival_time: arr.slice(0, 5), title: `Fly to ${p.title}`,
          ...flightDates(from, to, leaves, chk.arrive_date),
          ...(indicative ? { indicative: true } : {}),
          ...(str(a, "confirmation") ? { confirmation: str(a, "confirmation") } : {}),
          ...(str(a, "flight_number") ? { flight_number: str(a, "flight_number") } : {}), ...(str(a, "airline") ? { airline: str(a, "airline") } : {}), ...(str(a, "notes") ? { notes: str(a, "notes") } : {}),
          ...costDetails(a),
        }, a.passengers),
      }).select("id").single();
      if (error) throw new ToolError(error.message);
      const id = (data as { id: string }).id;
      const sched = flightOf({ id, date: leaves, start_time: dep, end_time: arr, details: { origin_airport: from, arriving_at: to, departure_time: dep.slice(0, 5), ...flightDates(from, to, leaves, chk.arrive_date) }, place: { sub_type: "flight_arrival" } });
      const { warnings } = await tripNights(c, t.id);
      const notes = [fd.note, chk.note].filter(Boolean).join(" ");
      return { card_id: id, flight: sched?.label ?? `${from} → ${to}`, departs: leaves, arrives: chk.arrive_date, status: indicative ? "indicative (shown as Indicative, not booked)" : "booked", ...(notes ? { note: notes } : {}), ...(warnings.length ? { warnings } : {}) };
    },
  },
  {
    name: "add_car_rental", description: "Add a rental car pick-up, with its drop-off date and place.",
    inputSchema: S({ trip_id: T, query: { type: "string", description: "Pick-up place, e.g. 'Pisa Airport car rental'" }, google_place_id: T, pickup_date: T, pickup_time: T, dropoff_date: T, dropoff_location: T, car_class: T, notes: T, booked: { type: "boolean" }, ...MONEY }, ["trip_id", "pickup_date", "dropoff_date"]),
    run: async (c, a) => {
      const t = await ownTrip(c, str(a, "trip_id"));
      const p = await place(c, a, { lat: t.destination_lat, lng: t.destination_lng }, { type: "logistics", sub_type: "car_rental" });
      const dId = await dayId(c, t.id, date(a, "pickup_date", true)!);
      const { data, error } = await c.db.from("cards").insert({
        trip_id: t.id, day_id: dId, place_id: p.place_id, status: "in_itinerary", position: await nextPosition(c, dId, t.id),
        start_time: toTime(a.pickup_time, "pickup_time"), end_time: null, confirmed: a.booked === true, ai_generated: true,
        details: { title: "Pick up rental car", drop_off: date(a, "dropoff_date", true), ...(str(a, "dropoff_location") ? { drop_off_location: str(a, "dropoff_location") } : {}), ...(str(a, "car_class") ? { car_class: str(a, "car_class") } : {}), ...(str(a, "notes") ? { notes: str(a, "notes") } : {}), ...costDetails(a) },
      }).select("id").single();
      if (error) throw new ToolError(error.message);
      return { card_id: (data as { id: string }).id };
    },
  },
  {
    name: "add_cruise", description: "Add a cruise in one call: boarding (at the embark port, from the boarding time), every port of call (docks → all aboard), the sea days, and disembarking. Roam then shows the ship time and each port's hours ashore. Use this for any cruise, never notes or add_places for the ports. The cruise's price, booking number and booked go on the boarding card. Add shore excursions after with add_tour.",
    inputSchema: S({
      trip_id: T, ship: { type: "string", description: "The ship, e.g. 'Silver Spirit'" },
      board: S({ port: { type: "string", description: "Embark port, e.g. 'Bridgetown, Barbados'" }, date: T, time: { type: "string", description: "HH:MM boarding time, default 17:00" }, sails: { type: "string", description: "HH:MM the ship leaves port that day, if known" } }, ["port", "date"]),
      disembark: S({ port: { type: "string", description: "Default the embark port" }, date: T, time: { type: "string", description: "HH:MM, default 08:00" } }, ["date"]),
      ports: { type: "array", maxItems: 40, items: S({ port: { type: "string", description: "Town and country, e.g. 'Castries, Saint Lucia'" }, date: T, arrive: { type: "string", description: "HH:MM the ship docks" }, depart: { type: "string", description: "HH:MM all aboard / departs" }, nights: { type: "integer", description: "Nights the ship stays in port (all aboard that many days later); default 0" } }, ["port", "date"]) },
      sea_days: { type: "array", items: { type: "string" }, description: "YYYY-MM-DD dates at sea" },
      cruise_line: T, confirmation: T, notes: T, booked: { type: "boolean" }, ...MONEY,
    }, ["trip_id", "ship", "board", "disembark"]),
    run: async (c, a) => {
      const t = await ownTrip(c, str(a, "trip_id"));
      let rows: CruiseRow[];
      try { rows = cruisePlan({ ship: str(a, "ship", true)!, board: a.board as CruiseIn["board"], disembark: a.disembark as CruiseIn["disembark"], ports: a.ports as CruisePortIn[] | undefined, sea_days: a.sea_days as string[] | undefined }); }
      catch (e) { throw new ToolError(e instanceof Error ? e.message : String(e)); }
      const made: unknown[] = [], failed: unknown[] = [];
      for (const r of rows) {
        try {
          const dId = await dayId(c, t.id, r.date);
          if (r.kind === "sea") {
            const { data: day } = await c.db.from("days").select("theme").eq("id", dId).maybeSingle();
            if (!(day as { theme: string | null } | null)?.theme) await c.db.from("days").update({ theme: r.title }).eq("id", dId);
            made.push({ date: r.date, day_title: r.title });
            continue;
          }
          let p: { place_id: string; title: string };
          if (r.kind === "port") {
            p = await place(c, { query: r.query }, { lat: t.destination_lat, lng: t.destination_lng }, { type: "logistics", sub_type: "port" });
            // A town already in the user's places (an earlier "visit Bridgetown") becomes the Port it is.
            await c.db.from("places").update({ type: "logistics", sub_type: "port" }).eq("id", p.place_id).neq("sub_type", "port");
          } else {
            // Boarding and disembarking get a terminal of their own, never the town's place: Google can
            // answer "Bridgetown cruise terminal" with Bridgetown itself, which a port call then makes a
            // Port, and a Port on boarding day reads the evening as time ashore.
            p = await terminal(c, r.query, { lat: t.destination_lat, lng: t.destination_lng });
          }
          const first = r.kind === "board";
          const details: Record<string, unknown> = { title: r.kind === "port" ? p.title.split(",")[0] : r.title };
          if (r.kind === "port" && r.nights) details.nights = r.nights;
          if (first) {
            if (str(a, "cruise_line")) details.cruise_line = str(a, "cruise_line");
            if (str(a, "confirmation")) details.confirmation = str(a, "confirmation");
            if (str(a, "notes")) details.notes = str(a, "notes");
            Object.assign(details, costDetails(a));
            const sails = (a.board as { sails?: unknown } | undefined)?.sails;
            if (typeof sails === "string" && /^\d{1,2}:\d{2}$/.test(sails.trim())) details.sails_at = sails.trim().padStart(5, "0");
            // The ship's own photo for the boarding card (5 Dec 2026, lib/cruise/shipPhoto).
            const photo = await fetchShipPhoto(str(a, "ship", true)!).catch(() => null);
            if (photo) details.ship_photo = photo;
          }
          // The port already has a card that day (Muse added "Castries" before calling this; his dad's
          // cruise came out with every port twice, 5 Dec 2026): that card becomes the port call.
          if (r.kind === "port") {
            const { data: had } = await c.db.from("cards").select("id, details, archived").eq("day_id", dId).eq("place_id", p.place_id);
            const keep = ((had ?? []) as { id: string; details: Record<string, unknown> | null; archived: boolean | null }[]).find((x) => x.archived !== true);
            if (keep) {
              await c.db.from("cards").update({ start_time: r.start, end_time: r.end, details: { ...(keep.details ?? {}), ...details } }).eq("id", keep.id);
              made.push({ card_id: keep.id, date: r.date, kind: r.kind, title: details.title, ...(r.start && r.end ? { time: `${r.start.slice(0, 5)}–${r.end.slice(0, 5)}` } : {}) });
              continue;
            }
          }
          const { data, error } = await c.db.from("cards").insert({
            trip_id: t.id, day_id: dId, place_id: p.place_id, status: "in_itinerary", position: await nextPosition(c, dId, t.id),
            start_time: r.start, end_time: r.kind === "port" ? r.end : null, confirmed: a.booked === true, ai_generated: true, details,
          }).select("id").single();
          if (error) throw new ToolError(error.message);
          made.push({ card_id: (data as { id: string }).id, date: r.date, kind: r.kind, title: details.title, ...(r.start ? { time: r.kind === "port" && r.end ? `${r.start.slice(0, 5)}–${r.end.slice(0, 5)}` : r.start.slice(0, 5) } : {}) });
        } catch (e) {
          failed.push({ date: r.date, kind: r.kind, title: r.title, reason: e instanceof Error ? e.message : String(e) });
        }
      }
      return { added: made, failed };
    },
  },
  {
    name: "add_tour", description: "Add a tour, shore excursion, class or experience as a real activity card (type tour, with its map pin, booking link and price), even when Google has no listing for it. Use it for every search_tours pick (pass its add_tour settings) and any excursion you know of. Never a note. Give it a real description (look it up on the operator's page if you don't have one) and a photo URL from that page when you can. Not booked yet: leave date out and it is saved to the trip's map as an idea; only a booked tour, or one the user chose for that day, goes on a day.",
    inputSchema: S({
      trip_id: T, title: { type: "string", description: "The tour's name, e.g. 'Speedboat Tour to the Pitons and Snorkeling'" },
      date: { type: "string", description: "YYYY-MM-DD; leave out to save it to the trip's map without a day" },
      start_time: T, end_time: T,
      near: { type: "string", description: "Its meeting point or town, for the map pin, e.g. 'Castries cruise port, Saint Lucia'; default the trip's destination" },
      book_url: { type: "string", description: "Where it is booked (keep a search_tours book.url unchanged)" },
      photo: { type: "string", description: "Image URL, e.g. search_tours' photo or the operator's page" },
      description: { type: "string", description: "2 to 4 sentences from the operator's page: what you do, how long, where it meets, what to bring. Look it up if you don't have it; never leave it bare" },
      operator: T, confirmation: T, notes: T, booked: { type: "boolean" },
      cost: { type: "number" }, cost_per: { type: "string", enum: ["person", "party"] }, currency: { type: "string", description: "3-letter code; default the destination's (JPY in Japan)" },
    }, ["trip_id", "title"]),
    run: async (c, a) => {
      const t = await ownTrip(c, str(a, "trip_id"));
      const title = tidyTitle(str(a, "title", true)!);
      const near = str(a, "near");
      const hit = near ? (await search(c, near, { lat: t.destination_lat, lng: t.destination_lng }, 1))[0] : null;
      const url = str(a, "book_url");
      // Every tour shows a photo (5 Dec 2026): the one given (search_tours' Viator photo), else Unsplash.
      const given = str(a, "photo") && /^https:\/\//.test(str(a, "photo")!) ? str(a, "photo") : null;
      // Then Commons, which needs no key (Unsplash's is on the server only).
      const query = tourPhotoQuery(title, near ?? hit?.address ?? null);
      const unsplash = given ? null : await fetchDestinationPhoto(query).catch(() => null);
      const commons = given || unsplash ? null : await fetchCommonsPhoto(query).catch(() => null);
      const photo = given ?? unsplash ?? commons?.url ?? null;
      const { data: pl, error: pe } = await c.db.from("places").insert({
        user_id: c.userId, google_place_id: null, title, type: "activity", sub_type: "guided",
        lat: hit?.lat ?? t.destination_lat, lng: hit?.lng ?? t.destination_lng, address: hit?.address ?? near ?? null,
        website: url && /^https:\/\//.test(url) ? url : null, cover_image_url: photo,
        details: { source: "connector", ...(str(a, "operator") ? { operator: str(a, "operator") } : {}), ...(commons ? { photo_credit: commons.credit, photo_page: commons.page } : {}) },
      }).select("id").single();
      if (pe || !pl) throw new ToolError(pe?.message ?? "Couldn't save the tour");
      const d = date(a, "date");
      const dId = d ? await dayId(c, t.id, d) : null;
      const start = dId ? toTime(a.start_time, "start_time") : null;
      const end = dId ? (toTime(a.end_time, "end_time") ?? defaultEnd(start, "activity", "guided")) : null;
      const details: Record<string, unknown> = {};
      // The description first, then any notes (5 Dec 2026, Brennan: "the descriptions are pretty basic").
      const about = str(a, "description");
      const notes = [about, str(a, "notes") ? tidyNotes(str(a, "notes")!) : null].filter(Boolean).join("\n\n");
      if (notes) details.notes = notes;
      if (str(a, "confirmation")) details.confirmation = str(a, "confirmation");
      if (url) details.booking_url = url;
      Object.assign(details, costDetails(a, currencyForDestination(t.destination)));
      const placeId = (pl as { id: string }).id;
      const { data, error } = await c.db.from("cards").insert({
        trip_id: t.id, day_id: dId, place_id: placeId, status: dId ? "in_itinerary" : "on_map", position: await nextPosition(c, dId, t.id),
        start_time: start, end_time: end, confirmed: a.booked === true, details, ai_generated: true,
      }).select("id").single();
      if (error) throw new ToolError(error.message);
      const warn = await warningsFor(c, { tripId: t.id, dayId: dId, date: d, start, end, placeId, cardId: (data as { id: string }).id });
      if (!photo) warn.push("This tour has no photo. Find one on the operator's page (or book_url) and call update_card with photo: its https image URL.");
      if (!about || about.length < 80) warn.push("This tour has no real description. Look it up (the operator's page or book_url) and call update_card with notes: what you do, how long, where it meets, what to bring.");
      return { card_id: (data as { id: string }).id, title, date: d ?? "saved to map", ...(start ? { time: `${start.slice(0, 5)}–${end?.slice(0, 5) ?? ""}` } : {}), ...(warn.length ? { warnings: warn } : {}) };
    },
  },
  {
    // Event cards (12 Dec 2026, lib/mcp/event): a conference or festival is its own card, not the venue's place card.
    name: "add_event", description: "Add a conference, festival, game, concert or show as an event card (its own kind of card, not a place): its name, start and end dates (and times if known), the venue (looked up for the map pin), its schedule, and where tickets stand: not_announced, on_sale or booked. Next year's programme is rarely out: give last year's sessions moved to this year's dates as schedule, and say so in schedule_basis ('Projected from the 2026 programme'); once the organiser publishes this year's, replace it with update_card schedule and schedule_confirmed: true. One card on the first day covers the whole event. Never a note, and never add_places for the venue instead.",
    inputSchema: S({
      trip_id: T, title: { type: "string", description: "The event's name, e.g. 'Welcome Conference 2027'" },
      venue: { type: "string", description: "Where it is held, e.g. 'Javits Center, New York'" },
      start_date: T, end_date: { type: "string", description: "YYYY-MM-DD, default start_date" },
      start_time: { type: "string", description: "HH:MM the first day starts" }, end_time: { type: "string", description: "HH:MM the first day ends" },
      schedule: { type: "array", maxItems: 60, items: S({ date: T, time: { type: "string", description: "HH:MM" }, end_time: T, title: T }, ["date", "title"]), description: "The sessions or days, each with its date" },
      schedule_basis: { type: "string", description: "Where the schedule comes from when it isn't this year's own, e.g. 'Projected from the 2026 programme'" },
      schedule_confirmed: { type: "boolean", description: "true when the schedule is the organiser's own for these dates" },
      tickets: { type: "string", enum: [...TICKETS], description: "not_announced (default), on_sale or booked" },
      ticket_url: { type: "string", description: "The organiser's ticket page (https)" },
      confirmation: T, notes: T,
      cost: { type: "number", description: "Ticket price" }, cost_per: { type: "string", enum: ["person", "party"] }, currency: { type: "string", description: "3-letter code; default the destination's" },
    }, ["trip_id", "title", "venue", "start_date"]),
    run: async (c, a) => {
      const t = await ownTrip(c, str(a, "trip_id"));
      let ev;
      try { ev = eventInfo(a); } catch (e) { if (e instanceof EventInputError) throw new ToolError(e.message); throw e; }
      const dId = await dayId(c, t.id, ev.start_date);
      if (ev.end_date > t.end_date) throw new ToolError(`The event ends ${ev.end_date}, after the trip (${t.end_date}). Change the trip's dates with update_trip first.`);
      const title = tidyTitle(str(a, "title", true)!);
      const hit = (await search(c, ev.venue!, { lat: t.destination_lat, lng: t.destination_lng }, 1))[0] ?? null;
      const photo = await fetchDestinationPhoto(tourPhotoQuery(title, hit?.name ?? ev.venue)).catch(() => null);
      const { data: pl, error: pe } = await c.db.from("places").insert({
        user_id: c.userId, google_place_id: null, title, type: "activity", sub_type: "event",
        lat: hit?.lat ?? t.destination_lat, lng: hit?.lng ?? t.destination_lng, address: hit?.address ?? ev.venue,
        website: ev.ticket_url, cover_image_url: photo, details: { source: "connector" },
      }).select("id").single();
      if (pe || !pl) throw new ToolError(pe?.message ?? "Couldn't save the event");
      const venue = hit?.name && ev.venue && !ev.venue.toLowerCase().includes(hit.name.toLowerCase()) ? `${hit.name}, ${ev.venue}` : (ev.venue ?? hit?.name ?? null);
      const details: Record<string, unknown> = { title, venue, event: { ...ev, venue } };
      if (str(a, "notes")) details.notes = tidyNotes(str(a, "notes")!);
      if (str(a, "confirmation")) details.confirmation = str(a, "confirmation");
      Object.assign(details, costDetails(a, currencyForDestination(t.destination)));
      const start = ev.start_time ? `${ev.start_time}:00` : null;
      const end = ev.end_time ? `${ev.end_time}:00` : null;
      const placeId = (pl as { id: string }).id;
      const { data, error } = await c.db.from("cards").insert({
        trip_id: t.id, day_id: dId, place_id: placeId, status: "in_itinerary", position: await nextPosition(c, dId, t.id),
        start_time: start, end_time: end, confirmed: ev.tickets === "booked", details, ai_generated: true,
      }).select("id").single();
      if (error) throw new ToolError(error.message);
      const warn = await warningsFor(c, { tripId: t.id, dayId: dId, date: ev.start_date, start, end, placeId: null, cardId: (data as { id: string }).id });
      return { card_id: (data as { id: string }).id, title, kind: "event", event: eventOut(readEvent(details)!), tickets: TICKET_LABEL[ev.tickets], ...(warn.length ? { warnings: warn } : {}) };
    },
  },
  {
    name: "get_travel_history", description: "What the user did on their earlier trips to a city: each past trip there, and every place, restaurant and activity they had on its days. Give trip_id (the trip being planned) or destination (a city, before a trip exists). Plan new things; suggest one of these again only if the user asks to go back. get_trip shows the same as been_before.",
    inputSchema: S({ trip_id: T, destination: { type: "string", description: "e.g. 'New York, NY'" } }),
    run: async (c, a) => {
      let to: { id?: string; destination: string | null; lat: number | null; lng: number | null; start_date: string };
      if (str(a, "trip_id")) { const t = await ownTrip(c, str(a, "trip_id")); to = { id: t.id, destination: t.destination, lat: t.destination_lat, lng: t.destination_lng, start_date: t.start_date }; }
      else {
        const dest = str(a, "destination");
        if (!dest) throw new ToolError("Give trip_id or destination.");
        const hit = (await search(c, dest, null, 1))[0];
        to = { destination: dest, lat: hit?.lat ?? null, lng: hit?.lng ?? null, start_date: new Date().toISOString().slice(0, 10) };
      }
      const h = await historyFor(c, to);
      if (!h.trips.length) return { trips: [], places: [], note: "No earlier trip there in Roam." };
      return { trips: h.trips.map((x) => ({ title: x.title, destination: x.destination, dates: `${x.start_date} to ${x.end_date}` })), places: h.visits.map((v) => ({ place: v.place, kind: v.kind, trip: v.trip, date: v.date })) };
    },
  },
  {
    name: "add_note", description: "Only when the user asks for a note in their own words (set user_asked: true); otherwise it is refused. A note has NO place: a reminder, a to-do, 'kids school drop-off'. Free time somewhere (explore the waterfront, the market, a beach) is a place: add_places. Never use a note for a real place — a restaurant, sight, shop, beach, hotel or tour operator goes in with add_places (or add_stay), a tour or excursion with add_tour, a cruise with add_cruise — or it gets no photo, no map pin and no opening hours. Don't add a note for every meal or routine moment (breakfast on board, back on board): a note is for something worth remembering. A meal out is a restaurant you recommend (add_places), never a 'lunch' note; getting to the airport or a station is add_travel. The time goes in time, never in the title; whether it is booked is not written in the note. Roam has no booking deadlines or reminders (by design): a book-by date (tickets on sale, a booking opening) goes in the user's own calendar, added by you if you can add events to it; otherwise tell the user the date.",
    inputSchema: S({ trip_id: T, title: T, text: T, date: T, time: T, end_time: T, user_asked: { type: "boolean", description: "true only when the user asked you for this note in their own words" } }, ["trip_id", "title", "user_asked"]),
    run: async (c, a) => {
      // No notes unless the user asked (5 Dec 2026, Brennan: "we can't have any notes being created by the ai
      // unless we specifically tell it to"). Everything else is a place, a tour, a stay, a flight or a cruise.
      if (a.user_asked !== true) throw new ToolError("Notes are only added when the user asks for one. Put a place in with add_places (a market, a waterfront, a beach, a district, a walk's starting point), a tour with add_tour, a cruise with add_cruise; or leave it out.");
      const t = await ownTrip(c, str(a, "trip_id"));
      const d = date(a, "date");
      const dId = d ? await dayId(c, t.id, d) : null;
      const { data, error } = await c.db.from("cards").insert({
        trip_id: t.id, day_id: dId, place_id: null, status: dId ? "in_itinerary" : "interested", position: await nextPosition(c, dId, t.id),
        start_time: dId ? toTime(a.time) : null, end_time: dId ? toTime(a.end_time, "end_time") : null, ai_generated: true,
        // The clock and "PLANNED / not booked" come off (lib/mcp/cruise): the card has a time and a booked flag.
        details: { title: tidyTitle(str(a, "title", true)!), ...(str(a, "text") && tidyNotes(str(a, "text")!) ? { notes: tidyNotes(str(a, "text")!) } : {}) },
      }).select("id").single();
      if (error) throw new ToolError(error.message);
      return { card_id: (data as { id: string }).id };
    },
  },
  {
    name: "travel_options", description: "The ways to get from A to B: drive, public transport (Google's timetables), and drive to a station then train. Each with its legs and minutes.",
    inputSchema: S({ from: { type: "string", description: "A place to search, e.g. 'Villa Zambaldi Lucca'" }, to: T, date: T, time: T, trip_id: T }, ["from", "to"]),
    run: async (c, a) => {
      const t = str(a, "trip_id") ? await ownTrip(c, str(a, "trip_id")) : null;
      const near = t ? { lat: t.destination_lat, lng: t.destination_lng } : null;
      const [A, B] = await Promise.all([search(c, str(a, "from", true)!, near, 1), search(c, str(a, "to", true)!, near, 1)]);
      if (!A[0]?.lat || !B[0]?.lat) throw new ToolError("Couldn't find one of those places on Google.");
      const ans = await ways(c, A[0], B[0], date(a, "date"), toTime(a.time));
      return { from: A[0].name, to: B[0].name, ways: ans.ways.map(wayOut) };
    },
  },
  {
    name: "add_travel", description: "Add travel on a day as ONE travel card holding every leg: from A to B at a time, by way 'drive', 'transit' or 'mix' (drive to a station, then train), from Google. Where Google has no route (it has no train timetables in Japan, for one), give mode and minutes yourself and the card is made anyway: e.g. mode 'train', minutes 270 for Tokyo → Takayama.",
    inputSchema: S({ trip_id: T, date: T, start_time: T, from: T, to: T, way: { type: "string", enum: ["drive", "transit", "mix"] }, mode: { type: "string", enum: ["drive", "train", "bus", "ferry"], description: "Your own mode, used when Google has no route (or always, with minutes)" }, minutes: { type: "integer", description: "How long, with mode" }, notes: T }, ["trip_id", "date", "start_time", "from", "to"]),
    run: async (c, a) => {
      const t = await ownTrip(c, str(a, "trip_id"));
      const near = { lat: t.destination_lat, lng: t.destination_lng };
      const [A, B] = await Promise.all([search(c, str(a, "from", true)!, near, 1), search(c, str(a, "to", true)!, near, 1)]);
      if (!A[0]?.lat || !B[0]?.lat) throw new ToolError("Couldn't find one of those places on Google.");
      const d = date(a, "date", true)!, start = toTime(a.start_time, "start_time")!;
      const mode = str(a, "mode") as "drive" | "train" | "bus" | "ferry" | null;
      const minutes = Number.isInteger(a.minutes) && (a.minutes as number) > 0 ? (a.minutes as number) : null;
      // Your own mode and length win; Google fills in only when it has the way you asked for.
      let way: Way | undefined;
      let offered: string[] = [];
      if (!(mode && minutes)) {
        const ans = await ways(c, A[0], B[0], d, start).catch(() => ({ ways: [] as Way[] }));
        offered = ans.ways.map((w) => w.kind);
        const want = str(a, "way") ?? (mode && mode !== "drive" ? "transit" : "drive");
        way = ans.ways.find((w) => w.kind === want);
      }
      if (!way) {
        if (!mode || !minutes) throw new ToolError(`Google has no ${str(a, "way") ?? "drive"} route between those places (offered: ${offered.join(", ") || "none"}). Give mode and minutes to add it anyway.`);
        const stop = (h: Hit) => ({ title: h.name, lat: h.lat ?? undefined, lng: h.lng ?? undefined });
        way = { kind: mode === "drive" ? "drive" : "transit", mins: minutes, rides: mode === "drive" ? 0 : 1, legs: [{ mode, from: stop(A[0]), to: stop(B[0]), at: 0, mins: minutes }] };
      }
      const to = await importGooglePlace(c.db, c.userId, B[0].google_place_id, c.key!, { type: "logistics", sub_type: "transit" });
      if ("reason" in to) throw new ToolError(`Couldn't add ${B[0].name} (${to.reason}).`);
      const dId = await dayId(c, t.id, d);
      const { data, error } = await c.db.from("cards").insert({
        trip_id: t.id, day_id: dId, place_id: to.place_id, status: "in_itinerary", position: await nextPosition(c, dId, t.id),
        start_time: start, end_time: `${endAfter(start, planMinutes(way.mins))}:00`, ai_generated: true,
        details: {
          from: { title: A[0].name, lat: A[0].lat, lng: A[0].lng, google_place_id: A[0].google_place_id, ...(A[0].address ? { address: A[0].address } : {}) },
          mode: cardModeOf(way.legs), way: way.kind, ...(way.legs.length > 1 ? { legs: way.legs } : {}), ...(str(a, "notes") ? { notes: str(a, "notes") } : {}),
        },
      }).select("id").single();
      if (error) throw new ToolError(error.message);
      return { card_id: (data as { id: string }).id, ...wayOut(way) };
    },
  },
  {
    name: "get_budget", description: "Read the trip's budget as the Budget page shows it: each line (flights, stays, car, groceries, meals out, excursions, extras), the total and per person, in the traveller's home currency, with what is already paid.",
    inputSchema: S({ trip_id: T }, ["trip_id"]),
    run: async (c, a) => {
      const t = await ownTrip(c, str(a, "trip_id"));
      const e = await loadEstimate(c.db, t.id, c.userId);
      if (!e) throw new ToolError("Couldn't read that budget.");
      const est = compute(e.assumptions, {
        uncostedExcursions: e.excursionItems.filter((x) => x.amount == null).length,
        rolledExcursionCount: e.excursionItems.filter((x) => x.amount != null).length,
        cruise: e.cruise,
        booked: bookedInHome(e.bookedSpend, e.cardCurrency, e.fxToCad, e.homeCurrency),
      });
      return {
        currency: e.homeCurrency,
        lines: est.lines.map((l) => ({ line: l.label, amount: Math.round(l.amount), ...(e.basis[l.key] ? { why: e.basis[l.key] } : {}) })),
        subtotal: Math.round(est.subtotal), contingency: Math.round(est.contingency), total: Math.round(est.total), per_person: Math.round(est.perPerson),
        activities_with_no_cost: est.uncostedExcursions,
        // The Excursions line's cards, as the Estimate's breakdown table lists them (9 Dec 2026).
        excursions: excursionRows(e.excursionItems, e.homeCurrency),
        ...(e.assumptions.excursionsTotal && e.excursionItems.some((x) => x.amount != null) && Math.round(e.assumptions.excursionsTotal) !== Math.round(e.excursionItems.reduce((n, x) => n + x.totalCad, 0)) ? { excursions_note: "The Budget page has a typed Excursions figure, which wins over the cards' costs." } : {}),
        ...(est.uncostedExcursions ? { how_to_price: "An activity with cost: null adds nothing to Excursions. Give it its ticket price with update_card (cost, cost_per, currency), then read get_budget again." } : {}),
      };
    },
  },
  {
    name: "set_budget", description: "Fill in the trip's budget (the Budget page's rows), in the traveller's home currency (CAD for Brennan): flight price per person, nightly rate, car per day, groceries per day, price per meal out and how many meals out, contingency %. Give each a short 'why' so the page can say where the number came from. Only the rows you name change. When you know a line's real figure (a hotel quote for the stay), give it in totals and the row is set to come to exactly that; 0 clears a line (car 0 = no car, e.g. they drive their own).",
    inputSchema: S({
      trip_id: T, flight_per_person: { type: "number" }, nightly_rate: { type: "number" }, car_day_rate: { type: "number" }, car: { type: "boolean", description: "Is there a rental car" },
      groceries_per_day: { type: "number" }, per_meal_out: { type: "number", description: "For the whole party" }, meals_out: { type: "integer" }, contingency_pct: { type: "number" },
      why: S({ flights: T, accommodation: T, car: T, groceries: T, restaurants: T }),
      totals: S({ flights: { type: "number" }, accommodation: { type: "number" }, car: { type: "number" }, groceries: { type: "number" }, restaurants: { type: "number" } }),
    }, ["trip_id"]),
    run: async (c, a) => {
      const t = await ownTrip(c, str(a, "trip_id"));
      const { data: row } = await c.db.from("trip_budgets").select("assumptions, basis, fx_to_cad").eq("trip_id", t.id).maybeSingle();
      const saved = row as { assumptions?: Assumptions; basis?: Record<string, string>; fx_to_cad?: number } | null;
      const nights = Math.max(1, datesBetween(t.start_date, t.end_date).length - 1);
      // The nights follow the stays' own dates (12 Dec 2026: a 3-night stay kept the budget's saved 2 after
      // the trip's start moved a day earlier), unless typed on the Budget page.
      const [{ data: bDays }, { data: bStays }] = await Promise.all([
        c.db.from("days").select("id, date").eq("trip_id", t.id),
        c.db.from("cards").select("day_id, status, details").eq("trip_id", t.id).not("archived", "is", true),
      ]);
      const stayN = stayNightsOf(staySpans((bDays ?? []) as { id: string; date: string }[], (bStays ?? []) as { day_id: string | null; status?: string | null; details?: Record<string, unknown> | null }[]), t.start_date, t.end_date);
      const base = followStayNights(saved?.assumptions ? migrateAssumptions(saved.assumptions) : defaultAssumptions(t.party_size ?? 2, nights), stayN);
      const n = (k: string) => (typeof a[k] === "number" && Number.isFinite(a[k] as number) && (a[k] as number) >= 0 ? (a[k] as number) : undefined);
      const next: Assumptions = { ...base };
      const set = <K extends keyof Assumptions>(k: K, v: Assumptions[K] | undefined) => { if (v !== undefined) next[k] = v; };
      set("flightPerPerson", n("flight_per_person"));
      set("nightlyRate", n("nightly_rate"));
      set("carDayRate", n("car_day_rate"));
      if (typeof a.car === "boolean") next.carEnabled = a.car; else if (n("car_day_rate") !== undefined) next.carEnabled = true;
      set("groceriesPerDay", n("groceries_per_day"));
      set("perMealOut", n("per_meal_out"));
      set("mealsOut", n("meals_out"));
      set("contingencyPct", n("contingency_pct"));
      // A known figure for a whole line (29 Nov 2026 feedback): set the row's rate so it comes to exactly that,
      // the way typing on the Budget page does. 0 clears the line.
      const tot = (a.totals && typeof a.totals === "object" ? a.totals : {}) as Record<string, unknown>;
      const tv = (k: string) => (typeof tot[k] === "number" && Number.isFinite(tot[k] as number) && (tot[k] as number) >= 0 ? (tot[k] as number) : undefined);
      const per = (total: number, count: number) => Math.round((total / Math.max(1, count)) * 100) / 100;
      if (tv("flights") !== undefined) next.flightPerPerson = per(tv("flights")!, next.people);
      if (tv("accommodation") !== undefined) next.nightlyRate = per(tv("accommodation")!, next.nights);
      if (tv("groceries") !== undefined) next.groceriesPerDay = per(tv("groceries")!, next.days);
      if (tv("car") !== undefined) { next.carEnabled = tv("car")! > 0; if (tv("car")! > 0) next.carDayRate = per(tv("car")!, next.days); }
      if (tv("restaurants") !== undefined) { if (tv("restaurants")! > 0 && next.mealsOut < 1) next.mealsOut = 1; next.perMealOut = tv("restaurants")! > 0 ? per(tv("restaurants")!, next.mealsOut) : 0; }
      const why = (a.why && typeof a.why === "object" ? a.why : {}) as Record<string, unknown>;
      const basis: Record<string, string> = { ...(saved?.basis ?? {}) };
      for (const k of ["flights", "accommodation", "car", "groceries", "restaurants"]) if (typeof why[k] === "string" && (why[k] as string).trim()) basis[k] = (why[k] as string).trim().slice(0, 200);
      const local = currencyForDestination(t.destination) ?? "CAD";
      const { error } = await c.db.from("trip_budgets").upsert({
        trip_id: t.id, user_id: c.userId, assumptions: next as unknown as Record<string, unknown>, basis,
        fx_to_cad: saved?.fx_to_cad ?? (local === "CAD" ? 1 : referenceRateToHome(local, "CAD") ?? 1), updated_at: new Date().toISOString(),
      }, { onConflict: "trip_id" });
      if (error) throw new ToolError(error.message);
      return { ok: true, people: next.people, nights: next.nights, ...(stayN ? { nights_from: next.nightsTyped ? "typed on the Budget page" : "the stays' check-in and check-out dates" } : {}), days: next.days, flight_per_person: next.flightPerPerson, nightly_rate: next.nightlyRate, car: next.carEnabled ? next.carDayRate : null, groceries_per_day: next.groceriesPerDay, per_meal_out: next.perMealOut, meals_out: next.mealsOut };
    },
  },
  {
    name: "update_card", description: "Change a card: move it to another date (or date null to take it off its day and back to the trip's map as an idea), change a stay's check-out (check_out_date: one night shorter or longer, no remove and re-add), change its times (a flight's arrive_date or overnight too, checked against the airports' clocks), notes or title, mark it booked, set its price (cost), what was paid (paid_total) or the booking's confirmation number; set a flight's passengers (everyone flying, name and seat: one boarding pass each); give a tour its photo (photo: an https image URL from the operator's page). Give place_query (or google_place_id) to make a note into the real place, so it gets its photo, map pin and hours.",
    inputSchema: S({ card_id: T, version: VERSION, date: { type: ["string", "null"], description: "YYYY-MM-DD, or null to move it back to the map. On a stay, this is its check-in day" }, check_out_date: { type: "string", description: "A stay's check-out day, YYYY-MM-DD, after its check-in: one less night is check_out_date a day earlier. Stays only" }, start_time: T, end_time: T, arrive_date: { type: "string", description: "A flight's landing day, YYYY-MM-DD, when it lands after the day it leaves" }, overnight: { type: "boolean", description: "A flight that lands the next day" }, notes: T, title: T, booked: { type: "boolean" }, confirmation: T, passengers: PASSENGERS, place_query: T, google_place_id: T, photo: { type: "string", description: "A tour's photo: an https image URL (the operator's page). Not for Google places, which bring their own" }, tickets: { type: "string", enum: [...TICKETS], description: "An event card's tickets: not_announced, on_sale or booked" }, schedule: { type: "array", maxItems: 60, items: S({ date: T, time: T, end_time: T, title: T }, ["date", "title"]), description: "An event card's whole schedule, replacing the old one" }, schedule_basis: T, schedule_confirmed: { type: "boolean" }, ...MONEY, ...TERMS }, ["card_id"]),
    run: async (c, a) => {
      const card = await ownCard(c, str(a, "card_id"));
      const patch: Record<string, unknown> = {};
      let newPlace: string | null = null;
      if (str(a, "place_query") || str(a, "google_place_id")) {
        const t = await ownTrip(c, card.trip_id);
        const p = await place(c, { query: str(a, "place_query"), google_place_id: str(a, "google_place_id") }, { lat: t.destination_lat, lng: t.destination_lng }, null);
        patch.place_id = p.place_id; newPlace = p.title;
      }
      if (a.date === null) { patch.day_id = null; patch.status = (patch.place_id ?? card.place_id) ? "on_map" : "interested"; patch.start_time = null; patch.end_time = null; }
      else if (date(a, "date")) { patch.day_id = await dayId(c, card.trip_id, date(a, "date")!); patch.status = "in_itinerary"; }
      if ("start_time" in a) patch.start_time = toTime(a.start_time, "start_time");
      if ("end_time" in a) patch.end_time = toTime(a.end_time, "end_time");
      if (typeof a.booked === "boolean") patch.confirmed = a.booked;
      const cd = card.details ?? {};
      const booking = "check_out" in cd || "origin_airport" in cd || "drop_off" in cd || "from" in cd;
      // An activity's cost with no currency is in the destination's money; a booking's is left as given.
      const local = !booking && typeof a.cost === "number" && !str(a, "currency") ? currencyForDestination((await ownTrip(c, card.trip_id)).destination) : null;
      const money = costDetails(a, local);
      const clearCost = "budget" in money && money.budget === undefined;
      // A stay's check-out (9 Dec 2026: shortening Kyoto by a night took a remove and a re-add). A stay is one
      // card on its check-in day holding details.check_out; the nights run from that day to check-out.
      const checkOut = date(a, "check_out_date");
      if (checkOut) {
        if (typeof cd.check_out !== "string") throw new ToolError("check_out_date is for a stay (a hotel, villa or rental card). This card isn't one.");
        const inDay = patch.day_id !== undefined ? patch.day_id as string | null : card.day_id;
        const { data: dd } = inDay ? await c.db.from("days").select("date").eq("id", inDay).maybeSingle() : { data: null };
        const checkIn = (dd as { date: string } | null)?.date ?? null;
        if (!checkIn) throw new ToolError("This stay has no check-in day. Give it a date first.");
        if (checkOut <= checkIn) throw new ToolError(`check_out_date must be after check-in (${checkIn}).`);
        money.check_out = checkOut;
      }
      if (str(a, "confirmation")) money.confirmation = str(a, "confirmation");
      const terms = termsDetails(a);
      if (Object.keys(terms).length) {
        if (typeof cd.check_out !== "string") throw new ToolError("cancel_by, payment and includes are for a stay (a hotel, villa or rental card). This card isn't one.");
        Object.assign(money, terms);
      }
      // Booked or confirmed, an indicative flight is the real one now (12 Dec 2026).
      const unIndicative = cd.indicative === true && (a.booked === true || !!str(a, "confirmation"));
      // An event card's tickets and schedule (12 Dec 2026, lib/mcp/event).
      const evNow = readEvent(cd);
      const evChange = ["tickets", "schedule", "schedule_basis", "schedule_confirmed"].some((k) => k in a);
      if (evChange) {
        if (!evNow) throw new ToolError("tickets and schedule are for an event card (add_event). This card isn't one.");
        try {
          const next = eventInfo({ ...evNow, ...(a.schedule ? {} : { schedule: evNow.schedule }), ...("schedule_basis" in a || "schedule_confirmed" in a ? {} : { schedule_basis: evNow.schedule_basis, schedule_confirmed: !evNow.schedule_basis }), ...Object.fromEntries(["tickets", "schedule", "schedule_basis", "schedule_confirmed"].filter((k) => k in a).map((k) => [k, a[k]])) });
          money.event = next;
          if (a.tickets === "booked" && typeof a.booked !== "boolean") patch.confirmed = true;
          else if (a.tickets && a.tickets !== "booked" && evNow.tickets === "booked" && typeof a.booked !== "boolean") patch.confirmed = false;
        } catch (e) { if (e instanceof EventInputError) throw new ToolError(e.message); throw e; }
      }
      const pax = Array.isArray(a.passengers) && a.passengers.length > 0;
      // A flight's times live twice (the card's and the pass's): change one, change both (5 Dec 2026: Dad's
      // flight home said 4:05 PM on the week and 4:00 PM on the pass after an AI fixed only the card's).
      const isFlight = typeof (card.details as { origin_airport?: unknown } | null)?.origin_airport === "string";
      const flightClock = isFlight && (typeof patch.start_time === "string" || typeof patch.end_time === "string");
      // Its dates follow its day and times (13 Dec 2026, lib/trips/nights). A card entered in the app on the day
      // it lands (Rome AC890) keeps that reading unless it is given a date.
      let flightSet: Record<string, string> | null = null, flightNote: string | undefined, flightLabel: string | undefined;
      const flightMove = isFlight && (flightClock || typeof patch.day_id === "string" || "arrive_date" in a || "overnight" in a);
      if (flightMove) {
        const onLanding = !onDepartureDay(cd) && storedOnLandingDay({ start_time: card.start_time, end_time: card.end_time, details: cd, place: { sub_type: "flight_arrival" } });
        const dayIdNow = patch.day_id !== undefined ? patch.day_id as string | null : card.day_id;
        const depT = (typeof patch.start_time === "string" ? patch.start_time : card.start_time) as string | null;
        const arrT = (typeof patch.end_time === "string" ? patch.end_time : card.end_time) as string | null;
        if (dayIdNow && depT && arrT && !(onLanding && !date(a, "date"))) {
          const { data: dd } = await c.db.from("days").select("date").eq("id", dayIdNow).maybeSingle();
          const leaves = (dd as { date: string } | null)?.date;
          const from = String(cd.origin_airport), to = String(cd.arriving_at ?? "");
          if (leaves && to) {
            const chk = flightDateCheck({ date: leaves, from, to, depart: depT.slice(0, 5), arrive: arrT.slice(0, 5), arrive_date: date(a, "arrive_date"), overnight: typeof a.overnight === "boolean" ? a.overnight : null });
            if (chk.error) throw new ToolError(chk.error);
            flightSet = flightDates(from, to, leaves, chk.arrive_date);
            flightNote = chk.note;
            flightLabel = flightOf({ id: card.id, date: leaves, start_time: depT, end_time: arrT, details: { ...cd, departure_time: depT.slice(0, 5), ...flightSet }, place: { sub_type: "flight_arrival" } })?.label;
          }
        }
      }
      if ("notes" in a || "title" in a || Object.keys(money).length || newPlace || pax || flightClock || flightSet || unIndicative) {
        let det: Record<string, unknown> = { ...(card.details ?? {}), ...money };
        if (unIndicative) delete det.indicative;
        if (pax) det = withPassengerList(det, a.passengers);
        if (flightSet) Object.assign(det, flightSet);
        if (flightClock) {
          if (typeof patch.start_time === "string") det.departure_time = (patch.start_time as string).slice(0, 5);
          if (typeof patch.end_time === "string") det.arrival_time = (patch.end_time as string).slice(0, 5);
        }
        if (clearCost) delete det.budget;
        // A note made into its place: the place's own name shows; the note's title stays in the notes.
        if (newPlace && typeof det.title === "string" && !("title" in a)) {
          if (!det.notes) det.notes = det.title;
          delete det.title; delete det.named;
        }
        if ("notes" in a) det.notes = str(a, "notes") ?? "";
        if ("title" in a && str(a, "title")) { det.title = str(a, "title"); det.named = true; }
        patch.details = det;
      }
      // A tour's photo (5 Dec 2026): the AI that found the tour finds its picture; Google places keep theirs.
      const photo = str(a, "photo");
      let photoSet = false;
      if (photo) {
        if (!/^https:\/\//.test(photo)) throw new ToolError("photo must be an https image URL.");
        const { data: pl } = card.place_id ? await c.db.from("places").select("id, google_place_id").eq("id", card.place_id).maybeSingle() : { data: null };
        const row = pl as { id: string; google_place_id: string | null } | null;
        if (!row) throw new ToolError("This card has no place to give a photo to.");
        if (row.google_place_id) throw new ToolError("This place's photos come from Google; it needs no photo.");
        await c.db.from("places").update({ cover_image_url: photo }).eq("id", row.id);
        photoSet = true;
      }
      if (!Object.keys(patch).length && !photoSet) throw new ToolError("Nothing to change.");
      const version = Object.keys(patch).length ? await writeCard(c, card, patch, a.version) : null;
      const dayNow = patch.day_id !== undefined ? (patch.day_id as string | null) : card.day_id;
      let warn: string[] = [];
      if (dayNow) {
        const { data: dd } = await c.db.from("days").select("date").eq("id", dayNow).maybeSingle();
        warn = await warningsFor(c, { tripId: card.trip_id, dayId: dayNow, date: (dd as { date: string } | null)?.date ?? null, start: (patch.start_time as string | null | undefined) ?? card.start_time, end: (patch.end_time as string | null | undefined) ?? card.end_time, placeId: (patch.place_id as string | undefined) ?? card.place_id, cardId: card.id });
      }
      const stay = typeof (patch.details as Record<string, unknown> | undefined)?.check_out === "string" && (checkOut || patch.day_id !== undefined) ? await stayNights(c, dayNow, (patch.details as { check_out: string }).check_out) : null;
      if (flightNote) warn.push(flightNote);
      return { ok: true, ...(version != null ? { version } : {}), ...(newPlace ? { place: newPlace } : {}), ...(stay ? { stay } : {}), ...(flightLabel ? { flight: flightLabel } : {}), ...(warn.length ? { warnings: warn } : {}) };
    },
  },
  {
    name: "remove_card", description: "Take a card off the trip. It is archived, not deleted: restore_card brings it back.",
    inputSchema: S({ card_id: T, version: VERSION }, ["card_id"]),
    run: async (c, a) => {
      const card = await ownCard(c, str(a, "card_id"));
      await writeCard(c, card, { archived: true }, a.version);
      return { ok: true, restore: `restore_card ${card.id}` };
    },
  },
  {
    name: "restore_card", description: "Put back a card that was removed, with its day, time and details as they were. Works for a card removed here or deleted in the app (from the trip's activity log). If its day is gone it comes back to the trip's map as an idea.",
    inputSchema: S({ card_id: T }, ["card_id"]),
    run: async (c, a) => {
      const id = str(a, "card_id", true)!;
      const { data: row } = await c.db.from("cards").select("id, trip_id, day_id, archived").eq("id", id).maybeSingle();
      const card = row as { id: string; trip_id: string; day_id: string | null; archived: boolean | null } | null;
      if (card) {
        await ownTrip(c, card.trip_id);
        if (!card.archived) return { ok: true, card_id: id, already: "on the trip" };
        const { error } = await c.db.from("cards").update({ archived: false }).eq("id", id);
        if (error) throw new ToolError(error.message);
        return { ok: true, card_id: id, restored: true };
      }
      // Deleted outright (the app's delete paths): rebuild it from the last thing the log saw.
      const { data: logs } = await c.db.from("trip_activity").select("trip_id, before").eq("entity", "card").eq("entity_id", id).eq("action", "delete").order("created_at", { ascending: false }).limit(1);
      const last = ((logs ?? []) as { trip_id: string; before: Record<string, unknown> | null }[])[0];
      if (!last?.before) throw new ToolError("No card with that id, and nothing in the trip's log to rebuild it from.");
      await ownTrip(c, last.trip_id);
      const before: Record<string, unknown> = { ...last.before, archived: false };
      if (typeof before.day_id === "string") {
        const { data: day } = await c.db.from("days").select("id").eq("id", before.day_id).maybeSingle();
        if (!day) { before.day_id = null; before.status = "interested"; }
      }
      const { error } = await c.db.from("cards").insert(before);
      if (error) throw new ToolError(`Couldn't put it back (${error.message}).`);
      return { ok: true, card_id: id, restored: true, ...(before.day_id ? {} : { note: "Its day is gone, so it is back on the trip's map as an idea." }) };
    },
  },
  {
    name: "list_activity", description: "What changed on a trip, newest first: each card or day created, changed, removed, restored or deleted, when, and whether it was done in the app or through the connector. Use it to check your own writes, or to find a card to restore_card.",
    inputSchema: S({ trip_id: T, limit: { type: "integer", description: "How many, newest first (default 30, at most 200)" } }, ["trip_id"]),
    run: async (c, a) => {
      const t = await ownTrip(c, str(a, "trip_id"));
      const n = Number.isInteger(a.limit) ? Math.min(200, Math.max(1, a.limit as number)) : 30;
      const { data } = await c.db.from("trip_activity").select("entity, entity_id, action, source, actor_id, client_id, before, after, created_at").eq("trip_id", t.id).order("created_at", { ascending: false }).limit(n);
      const rows = (data ?? []) as { entity: string; entity_id: string; action: string; source: string; actor_id: string | null; client_id: string | null; before: Record<string, unknown> | null; after: Record<string, unknown> | null; created_at: string }[];
      const label = (r: (typeof rows)[number]) => {
        const j = r.after ?? r.before ?? {};
        const d = (j.details ?? {}) as Record<string, unknown>;
        return (typeof j.title === "string" && j.title) || (typeof d.title === "string" && d.title) || (typeof j.date === "string" && j.date) || null;
      };
      const changed = (r: (typeof rows)[number]) => r.before && r.after ? Object.keys(r.after).filter((k) => JSON.stringify(r.after![k]) !== JSON.stringify(r.before![k])) : undefined;
      return {
        activity: rows.map((r) => ({
          at: r.created_at, what: r.entity, id: r.entity_id, action: r.action, ...(label(r) ? { label: label(r) } : {}),
          by: r.source === "mcp" ? `connector${r.client_id ? ` (${r.client_id})` : ""}` : r.source, ...(r.actor_id && r.actor_id !== c.userId ? { person: r.actor_id } : {}),
          ...(r.action === "update" ? { changed: changed(r) } : {}),
        })),
      };
    },
  },
];


async function ways(c: Ctx, A: Hit, B: Hit, d: string | null, start: string | null) {
  if (!c.key) throw new ToolError("Travel times aren't configured on the server.");
  return lookupWays({
    from: { lat: A.lat!, lng: A.lng! }, to: { lat: B.lat!, lng: B.lng! }, fromTitle: A.name, toTitle: B.name,
    wd: (d ? new Date(d + "T00:00:00Z") : new Date()).getUTCDay(), hour: start ? Number(start.slice(0, 2)) : 9, key: c.key,
  });
}
const wayOut = (w: Way) => ({ way: w.kind, minutes: w.mins, ...(w.via ? { via: w.via } : {}), legs: w.legs.map((l) => `${l.mode} to ${l.to.title}: starts +${l.at} min, ${l.mins} min`) });

/**
 * Wrong input is refused before anything runs (29 Nov 2026 feedback): way "train" used to fall
 * through to a Google lookup, so a typo looked like "no route" while six legs were missing.
 * A setting the tool doesn't have, or a value outside its list, names the setting and what is allowed.
 */
type Schema = { properties?: Record<string, { enum?: unknown[]; properties?: Record<string, unknown> } & Schema> };
export function checkArgs(schema: Schema, args: Record<string, unknown>, at: string) {
  const props = schema.properties ?? {};
  for (const [k, v] of Object.entries(args)) {
    const name = at + k;
    const p = props[k];
    if (!p) throw new ToolError(`Unknown setting ${name}. Allowed: ${Object.keys(props).map((x) => at + x).join(", ")}.`);
    if (v == null) continue;
    if (p.enum && !p.enum.includes(v)) throw new ToolError(`${name} can't be ${JSON.stringify(v)}. Allowed: ${p.enum.join(", ")}.`);
    if (p.properties && typeof v === "object" && !Array.isArray(v)) checkArgs(p, v as Record<string, unknown>, name + ".");
  }
}

/** Two connectors (29 Dec 2026): "users" is everyone's trip tools; "admin" is the owner's admin_ tools alone, at /api/mcp/admin. */
export type Connector = "users" | "admin";
/** Which connector an address is. */
export const connectorOf = (pathname: string): Connector => (/\/api\/mcp\/admin\/?$/.test(pathname) ? "admin" : "users");
/** What this connector offers this person. The admin one is empty for anyone but Roam's owner (lib/mcp/adminTools). */
export function toolList(userId?: string | null, which: Connector = "users") {
  if (which === "admin") return adminTools(userId).map(({ name, description, inputSchema, annotations }) => ({ name, description, inputSchema, annotations }));
  return TOOLS.filter((t) => !t.on || t.on()).map(({ name, description, inputSchema }) => ({ name, description, inputSchema }));
}

export async function callTool(c: Ctx, name: string, args: Args, which: Connector = "users"): Promise<{ text: string; isError: boolean }> {
  // A tool of the other connector, or an admin tool for anyone but the owner, is a name that doesn't exist: refused before anything is read.
  const tool = which === "admin" ? adminTools(c.userId).find((t) => t.name === name) : TOOLS.find((t) => t.name === name && (!t.on || t.on()));
  if (!tool) return { text: `Unknown tool ${name}`, isError: true };
  try {
    checkArgs(tool.inputSchema as Schema, args ?? {}, "");
    return { text: JSON.stringify(await tool.run(c, args ?? {}), null, 1), isError: false };
  } catch (e) {
    if (e instanceof ToolError) return { text: e.message, isError: true };
    console.error("[mcp tool]", name, e);
    return { text: "Something went wrong in Roam. Try again.", isError: true };
  }
}
