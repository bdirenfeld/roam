/**
 * The To book checklist at the top of Bookings (6 Oct 2026, mock approved):
 * three rows — Flights, Stays, Car — each booked, not needed, or open with a
 * Kayak search filled in.
 *
 * A row ticks itself when the journey already has it ON THE DAYS (uploaded or
 * added by hand): a flight card, hotels covering every night (lib/stays/stayRuns,
 * the one reader of which nights a hotel covers), a rental car's pick-up card
 * (lib/bookings/summary isRentalCar). Saved ideas that hold a day_id but are
 * "interested" never count — Japan's ryokans sit on day one that way. The
 * owner's own "Booked" / "Not needed" (trips.booking_checklist) wins over all
 * of it.
 */

import { stayRuns } from "@/lib/stays/stayRuns";
import { townFromAddress, countryFromAddress } from "@/lib/stays/brief";
import { isRentalCar, range } from "@/lib/bookings/summary";
import { cardTimes } from "@/lib/cardTime";
import { isToBook } from "@/lib/trips/copyJourney";
import { flightsInAir } from "@/lib/week/flightTime";
import { SYMBOL } from "@/lib/budget/currency";
import { airportCity, englishTown, isIata, kayakBase, kayakParty, kayakPlace, searchUrl, travellers, twoCars, type KayakParty, type SearchCriteria } from "./kayak";

export type RowKey = "flights" | "stays" | "car";
/** "open" (6 Oct 2026): "Not booked yet" — overrides an automatic tick back to ○. */
export type Choice = "booked" | "skip" | "open";
export type Checklist = Partial<Record<RowKey, Choice>>;
export const ROW_KEYS: RowKey[] = ["flights", "stays", "car"];
/**
 * What a row cost, typed when it was marked Booked by hand (6 Oct 2026). Stored
 * beside the choices: { stays: "booked", costs: { stays: { amount, currency } } }.
 * The budget counts it as real money (lib/budget/booked).
 */
export interface Cost { amount: number; currency: string }
export type Costs = Partial<Record<RowKey, Cost>>;

export interface CheckCard {
  id: string;
  day_id: string | null;
  place_id: string | null;
  status?: string | null;
  /** Booked (the card sheet's switch, or read from a confirmation). Only a Booked card ticks a row (28 Nov 2026). */
  confirmed?: boolean | null;
  start_time?: string | null;
  end_time?: string | null;
  details?: Record<string, unknown> | null;
  place?: { sub_type?: string | null; title?: string | null; address?: string | null } | null;
}

export interface CheckInput {
  trip: {
    destination: string;
    start_date: string;
    end_date: string;
    party_size: number | null;
    party_ages: number[] | null;
    booking_checklist?: Record<string, unknown> | null;
  };
  /** Profile's home; the passport stands in for a blank home country when choosing Kayak's site. */
  home: { airport: string | null; country: string | null; passport?: string | null };
  days: { id: string; date: string }[];
  cards: CheckCard[];
  /** people.birthdate, the fallback when the journey has no ages. */
  birthdates?: (string | null)[];
  /** Arrival airports from /api/booking/airports; null while not asked. */
  airports?: string[] | null;
}

export interface CheckRow {
  key: RowKey;
  title: string;
  line: string;
  state: "booked" | "skip" | "open";
  /** The owner's own choice, if any (the box menu shows "Clear" then). */
  manual: Choice | null;
  /** What the cards alone say, under any choice: unticking a row the cards tick saves "open" (28 Nov 2026). */
  auto: "booked" | "skip" | null;
  /** Kayak, when the row is open. */
  url: string | null;
  /** What a hand-marked Booked row cost, when it was typed. */
  cost: Cost | null;
  /** The day the row's booking sits on (a booked row with no file opens it). */
  dayId: string | null;
  /** The booking's own name: the airline, the hotel, the car company. */
  name: string | null;
  /** Each booking in the row, one line apiece (17 Nov 2026): a row with several unfolds to these. */
  items: { label: string; dayId: string | null; cardId: string | null }[];
  /**
   * The Kayak search this row opens when it is open, worked out whatever the row's state (8 Dec 2026,
   * the connector's get_booking_links). `url` above is exactly `search.url` on an open row and null
   * otherwise, so the Bookings screen and the connector can never point at different searches.
   */
  search: Search;
}

/** What a row's Kayak search asks for; `url` is always `searchUrl(criteria, site)` (lib/booking/kayak). */
export interface Search { url: string; site: string; criteria: SearchCriteria }

const TITLES: Record<RowKey, string> = { flights: "Flights", stays: "Stays", car: "Car" };
const FLIGHT = new Set(["flight_arrival", "flight_departure"]);
const AWAY = new Set(["flight_arrival", "flight_departure", "transit"]);
const DAY = 86_400_000;
const ms = (iso: string) => Date.parse(iso + "T12:00:00Z");
const addDays = (iso: string, n: number) => new Date(ms(iso) + n * DAY).toISOString().slice(0, 10);
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;
const peopleLine = (n: number) => plural(n, "person", "people");
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/**
 * Booked means marked Booked (28 Nov 2026, Brennan: "It says everything's booked but nothing's
 * booked"). A flight, hotel or car card on the days used to tick its row by being there, so
 * Tuscany's placeholders read as booked. An uploaded confirmation's cards come in Booked.
 */
const isBooked = (c: CheckCard) => c.confirmed === true;
const short = (iso: string) => `${new Date(ms(iso)).getUTCDate()} ${MON[new Date(ms(iso)).getUTCMonth()]}`;

/** The owner's saved choices, cleaned: anything but "booked" / "skip" / "open" is ignored. */
export function readChecklist(raw: Record<string, unknown> | null | undefined): Checklist {
  const out: Checklist = {};
  for (const k of ROW_KEYS) {
    const v = raw?.[k];
    if (v === "booked" || v === "skip" || v === "open") out[k] = v;
  }
  return out;
}

/** The typed costs, cleaned: a positive amount and a three-letter currency. */
export function readCosts(raw: Record<string, unknown> | null | undefined): Costs {
  const out: Costs = {};
  const costs = raw?.costs as Record<string, unknown> | undefined;
  if (!costs || typeof costs !== "object") return out;
  for (const k of ROW_KEYS) {
    const c = costs[k] as { amount?: unknown; currency?: unknown } | undefined;
    const amount = typeof c?.amount === "number" ? c.amount : Number.NaN;
    const currency = typeof c?.currency === "string" ? c.currency.trim().toUpperCase() : "";
    if (Number.isFinite(amount) && amount > 0 && /^[A-Z]{3}$/.test(currency)) out[k] = { amount, currency };
  }
  return out;
}

/**
 * What goes in trips.booking_checklist: the choices, and a cost only for a row
 * still marked Booked (Not needed or Clear drops it). No "costs" key when empty.
 */
export function storeChecklist(choices: Checklist, costs: Costs): Record<string, unknown> {
  const out: Record<string, unknown> = { ...choices };
  const kept: Costs = {};
  for (const k of ROW_KEYS) if (choices[k] === "booked" && costs[k]) kept[k] = costs[k];
  if (Object.keys(kept).length) out.costs = kept;
  return out;
}

/** "€1,200", "$850", "US$90". */
export function costLabel(c: Cost): string {
  const sym = SYMBOL[c.currency] ?? `${c.currency} `;
  return `${sym}${Math.round(c.amount).toLocaleString("en-CA")}`;
}

/**
 * "What did it cost?" — which currency the box starts in, and the choices.
 * It starts in the person's home currency (6 Oct 2026): Kayak's regional site
 * quotes them there, so that is what they paid. The journey's own currency
 * is the next choice, for a booking paid locally.
 */
export function costCurrencies(home: string, local: string | null | undefined): { initial: string; options: string[] } {
  return { initial: home, options: Array.from(new Set([home, ...(local ? [local] : []), "USD", "EUR", "GBP"])) };
}

/** The checklist with one row set (or cleared with null). */
export function withChoice(list: Checklist, key: RowKey, choice: Choice | null): Checklist {
  const next: Checklist = { ...list };
  if (choice) next[key] = choice; else delete next[key];
  return next;
}

/** On a day, and not a saved idea or a cut card. */
const onDays = (c: CheckCard, dayIds: Set<string>) => !!c.day_id && dayIds.has(c.day_id) && c.status !== "interested" && c.status !== "cut";

/** A code out of "LGA", or "Pisa International Airport (PSA)". */
function codeOf(v: unknown): string | null {
  const s = str(v);
  if (!s) return null;
  if (/^[A-Z]{3}$/.test(s)) return s;
  const m = s.match(/\(([A-Z]{3})\)\s*$/);
  return m ? m[1] : null;
}

/** Someone's age on a day, in whole years: a birthday on or before that day counts. */
export function ageOn(birthdate: string, day: string): number {
  const [by, bm, bd] = birthdate.slice(0, 10).split("-").map(Number);
  const [y, m, d] = day.slice(0, 10).split("-").map(Number);
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
}

/**
 * The people travelling, with their ages on the trip's first day (9 Dec 2026). Birthdates win when
 * there is one for everyone on the trip, since they give the age on the travel dates exactly; then the
 * trip's saved ages (often just the children's, the rest adults); then whatever birthdates there are;
 * then the head count.
 */
export function partyOf(input: Pick<CheckInput, "trip" | "birthdates">): KayakParty {
  const start = input.trip.start_date;
  const fromPeople = (input.birthdates ?? [])
    .filter((b): b is string => !!b && /^\d{4}-\d{2}-\d{2}/.test(b))
    .map((b) => ageOn(b, start));
  const size = input.trip.party_size;
  if (fromPeople.length && fromPeople.length >= (size ?? 0)) return kayakParty(fromPeople, size);
  const ages = input.trip.party_ages ?? [];
  if (ages.length) return kayakParty(ages, size);
  return kayakParty(fromPeople.length ? fromPeople : null, size);
}

/** The last part of "Tuscany, Italy", or null when there is no comma to go on. */
export function destinationCountry(destination: string): string | null {
  const parts = destination.split(",").map((p) => p.trim()).filter(Boolean);
  return parts.length > 1 ? parts[parts.length - 1] : null;
}

// Countries that share a flying day with each other. Kept small on purpose:
// the rule only has to tell a Toronto → New York hop from a Toronto → Pisa
// overnight.
const REGION: Record<string, string> = {};
for (const c of ["canada", "usa", "us", "united states", "united states of america", "mexico", "costa rica", "bahamas", "jamaica", "cuba", "dominican republic", "barbados", "aruba", "turks and caicos", "puerto rico", "belize", "panama", "guatemala"]) REGION[c] = "north america";
for (const c of ["italy", "france", "spain", "portugal", "uk", "united kingdom", "england", "scotland", "ireland", "germany", "netherlands", "belgium", "switzerland", "austria", "greece", "croatia", "romania", "denmark", "sweden", "norway", "iceland", "czechia", "czech republic", "hungary", "poland", "monaco"]) REGION[c] = "europe";

/**
 * Long-haul flights east leave the night before (6 Oct 2026). When the
 * journey has no flight cards and home and the destination are in different
 * countries — and not two countries of the same region (Canada and the US,
 * Italy and France) — the outbound search is the day before the journey
 * starts. Unknown on either side: no shift.
 */
export function overnightOutbound(homeCountry: string | null, destCountry: string | null): boolean {
  if (!homeCountry || !destCountry) return false;
  const a = homeCountry.trim().toLowerCase(), b = destCountry.trim().toLowerCase();
  if (a === b) return false;
  return !(REGION[a] && REGION[a] === REGION[b]);
}

/** The town most of these addresses are in. */
function townOf(addresses: (string | null | undefined)[]): { town: string; address: string } | null {
  const count = new Map<string, { n: number; address: string }>();
  for (const a of addresses) {
    const t = townFromAddress(a ?? null);
    if (!t) continue;
    const was = count.get(t);
    count.set(t, { n: (was?.n ?? 0) + 1, address: was?.address ?? a! });
  }
  let best: { town: string; address: string } | null = null, n = 0;
  count.forEach((v, t) => { if (v.n > n) { n = v.n; best = { town: t, address: v.address }; } });
  return best;
}

export function checklistRows(input: CheckInput): CheckRow[] {
  const { trip, home } = input;
  const manual = readChecklist(trip.booking_checklist);
  const costs = readCosts(trip.booking_checklist);
  const dayIds = new Set(input.days.map((d) => d.id));
  const dateOf = new Map(input.days.map((d) => [d.id, d.date]));
  const onTheDays = input.cards.filter((c) => onDays(c, dayIds));
  // A copied journey's flights, stays and car are placeholders to book again
  // (7 Oct 2026, lib/trips/copyJourney): they never tick a row, but they say
  // where (the airports, the hotel) until the real booking replaces them.
  const mine = onTheDays.filter((c) => !isToBook(c));
  const again = onTheDays.filter(isToBook);
  const party = partyOf(input);
  const people = travellers(party);
  const homeAirport = isIata(home.airport) ? home.airport : null;
  // Kayak's site for where they live, so its prices are in their currency (6 Oct 2026).
  const base = kayakBase(home.country || home.passport);
  const destCountry = destinationCountry(trip.destination);
  const destName = trip.destination.split(",")[0].trim() || trip.destination;

  // ── Flights on the days, by date ─────────────────────────────────────────
  const flights = mine
    .filter((c) => FLIGHT.has(c.place?.sub_type ?? ""))
    .map((c) => ({ c, date: dateOf.get(c.day_id!)! }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const own = ownAirports(input);
  const asked = (input.airports ?? []).filter(isIata);
  const airports = (own.length ? own : asked.filter((c) => c !== homeAirport)).slice(0, 3);

  // Every flight's span on the journey clock (minutes from the earliest day): Stays skips the nights
  // in the air, Car picks up on the day the flight lands.
  const firstDate = input.days.reduce<string | null>((min, d) => (min === null || d.date < min ? d.date : min), null);
  const airCards = mine.map((c) => ({ ...c, start_time: c.start_time ?? null, end_time: c.end_time ?? null }));
  const spans = firstDate ? flightsInAir(input.days, airCards) : [];

  const rows: CheckRow[] = [];
  // The mark says booked / to book / not needed, so the line never does: it
  // says where and how many (6 Oct 2026 redesign).
  // handLine: what a row ticked by hand says when its cards are on the days ("24 Aug and 5 Sep"), not "Marked booked" (28 Nov 2026).
  // The one way a row's link is made: criteria in, the URL out of searchUrl, so the row's url and
  // its search (the connector's get_booking_links) are the same string by construction.
  const search = (criteria: SearchCriteria): Search => ({ url: searchUrl(criteria, base), site: base, criteria });
  const row = (key: RowKey, auto: { state: "booked" | "skip"; line: string } | null, openIn: { line: string; search: Search }, at: { dayId: string | null; name: string | null }, items: CheckRow["items"] = [], handLine: string | null = null): CheckRow => {
    const m = manual[key] ?? null;
    const cost = m === "booked" ? costs[key] ?? null : null;
    const open = { line: openIn.line, url: openIn.search.url };
    const base = { key, title: TITLES[key], dayId: at.dayId, name: at.name, items, auto: auto?.state ?? null, search: openIn.search };
    if (m === "open") return { ...base, line: open.line, state: "open", manual: m, url: open.url, cost: null };
    if (m) return { ...base, line: m === "booked" ? (cost ? `Paid ${costLabel(cost)}` : handLine ?? "Marked booked") : "Not needed", state: m, manual: m, url: null, cost };
    if (auto) return { ...base, line: auto.line, state: auto.state, manual: null, url: null, cost: null };
    return { ...base, line: open.line, state: "open", manual: null, url: open.url, cost: null };
  };

  // ── Flights ──────────────────────────────────────────────────────────────
  {
    const dates = Array.from(new Set(flights.map((f) => f.date)));
    const airline = flights.map(({ c }) => str(c.details?.airline)).find(Boolean) ?? null;
    // Many flights read as a count and a span, one line however many (17 Nov 2026).
    const many = dates.length > 2;
    const when = many ? `${flights.length} flights · ${range(dates[0], dates[dates.length - 1])}` : dates.map(short).join(" and ");
    // Every flight day has a Booked flight; a placeholder's day says so on the open row.
    const unbooked = dates.filter((d) => !flights.some((f) => f.date === d && isBooked(f.c)));
    const auto = dates.length && !unbooked.length
      ? { state: "booked" as const, line: airline && !many ? `${airline} · ${when}` : when }
      // Every airport Kayak could fly to is home: a journey from the doorstep.
      : !own.length && asked.length > 0 && !airports.length ? { state: "skip" as const, line: "Not needed" } : null;
    // Flights already on the days say when they leave (8 Dec 2026): Tuscany's 7 PM flight is on 24 Aug,
    // and the night-before guess sent Kayak to the 23rd. The guess is only for a journey with no flights.
    // Only a flight at the start counts as the way there: a journey with just its flight home still guesses.
    const outbound = dates.find((d) => d <= addDays(trip.start_date, 1));
    const out = outbound ?? (overnightOutbound(home.country, destCountry) ? addDays(trip.start_date, -1) : trip.start_date);
    // City names, not the airport list: the codes stay in the Kayak link.
    const from = airportCity(homeAirport) ?? homeAirport;
    const to = airportCity(airports[0]) ?? airports[0] ?? destName;
    const planned = unbooked.length ? `Planned for ${unbooked.length > 2 ? range(unbooked[0], unbooked[unbooked.length - 1]) : unbooked.map(short).join(" and ")} · not booked` : null;
    // No home airport: flightsUrl's plain flights page, the same as before.
    const open = {
      line: planned ?? (homeAirport ? `${from} → ${to} · ${peopleLine(people)}` : "Add your home airport in Profile"),
      search: search({ kind: "flights", from: homeAirport, to: airports, out, back: trip.end_date, party }),
    };
    // Two people on the same flight are two cards and one line (22 Dec 2026: "1993 · 14 Mar" twice).
    const seen = new Set<string>();
    const flightItems = flights.filter(({ c, date }) => {
      const num = str(c.details?.flight_number);
      const key = `${num} ${date}`;
      if (!num || !seen.has(key)) { seen.add(key); return true; }
      return false;
    }).map(({ c, date }) => {
      const num = str(c.details?.flight_number);
      const what = num ?? str(c.details?.title) ?? str(c.place?.title) ?? "Flight";
      // A bare number says nothing: "American Airlines 1993".
      const line = str(c.details?.airline);
      return { label: `${line && /^\d+$/.test(what) ? `${line} ` : ""}${what} · ${short(date)}`, dayId: c.day_id ?? null, cardId: c.id };
    });
    rows.push(row("flights", auto, open, { dayId: flights[0]?.c.day_id ?? null, name: airline }, flightItems, dates.length ? (airline && !many ? `${airline} · ${when}` : when) : null));
  }

  // ── Stays ────────────────────────────────────────────────────────────────
  {
    // A night in the air needs no bed (28 Nov 2026): Tuscany's 7 PM flight lands at Pisa the next morning.
    const inAir = new Set<string>();
    // flightsInAir counts minutes from the journey's earliest day.
    if (firstDate) {
      for (const f of spans) {
        for (let n = Math.floor(f.start / 1440); n < Math.floor(f.end / 1440); n++) inAir.add(addDays(firstDate, n));
      }
    }
    const nights: string[] = [];
    for (let d = trip.start_date; d < trip.end_date; d = addDays(d, 1)) if (!inAir.has(d)) nights.push(d);
    const runs = stayRuns(input.days.map((d) => ({ date: d.date, cards: mine.filter((c) => c.day_id === d.id) })), trip.end_date);
    // A stay covers its nights when its check-in card is Booked; a placeholder only names the gap.
    const bookedRun = (r: (typeof runs)[number]) => { const c = mine.find((x) => x.id === r.cardId); return !!c && isBooked(c); };
    const covered = new Set<string>();
    for (const r of runs.filter(bookedRun)) for (let d = r.checkIn; d < r.checkOut; d = addDays(d, 1)) covered.add(d);
    const plannedRun = runs.find((r) => !bookedRun(r));
    const open = nights.filter((n) => !covered.has(n));
    let auto: { state: "booked" | "skip"; line: string } | null = null;
    // Every night covered (or none to cover): the search a "Not booked yet" row opens is the whole
    // journey, in the booked stay's town, else the destination (8 Dec 2026; it was Kayak's bare stays page).
    const firstRunAt = runs[0] ? mine.find((c) => c.place_id === runs[0].placeId)?.place?.address ?? null : null;
    const wholeTown = englishTown(townOf([firstRunAt])?.town ?? destName);
    let openRow = { line: `${wholeTown} · ${plural(Math.max(1, nights.length), "night")}`, search: search({ kind: "stays", place: kayakPlace(wholeTown), checkIn: trip.start_date, checkOut: trip.end_date, party }) };
    if (!nights.length) auto = { state: "skip", line: "Not needed" };
    else if (!open.length) { const rs = runs.filter(bookedRun); auto = { state: "booked", line: `${rs.length === 1 ? rs[0].title : `${rs.length} hotels`} · ${plural(nights.length, "night")}` }; }
    else {
      // The first run of open nights.
      const checkIn = open[0];
      let last = checkIn;
      while (open.includes(addDays(last, 1))) last = addDays(last, 1);
      const checkOut = addDays(last, 1);
      // Where: the town the first open night's plans are in, else the stay
      // next to the gap, else the destination.
      const dayId = input.days.find((d) => d.date === checkIn)?.id;
      const there = townOf(mine.filter((c) => c.day_id === dayId && !AWAY.has(c.place?.sub_type ?? "")).map((c) => c.place?.address));
      const addressOf = (placeId: string) => mine.find((c) => c.place_id === placeId)?.place?.address ?? null;
      const before = runs.filter((r) => r.checkOut <= checkIn).pop();
      const after = runs.find((r) => r.checkIn >= checkOut);
      const near = there ?? townOf([before ? addressOf(before.placeId) : null]) ?? townOf([after ? addressOf(after.placeId) : null]);
      const town = englishTown(near?.town ?? destName);
      const country = (near ? countryFromAddress(near.address) : null) ?? destCountry;
      // The plain English town, no country: "Florence-Italy" and "Lisboa-Portugal" opened the AIRPORT
      // on Kayak, "Florence" and "Lisbon" the city (tested live 6 Oct 2026). A region ("Tuscany") is
      // not a Kayak place and falls back to the stays page with dates and guests kept.
      void country;
      const s = search({ kind: "stays", place: kayakPlace(englishTown(town)), checkIn, checkOut, party });
      // Last time's hotel, copied as a placeholder, names the gap: "11 Howard ·
      // 22–25 Jul · book again" (7 Oct 2026, mock t07).
      const lastTime = stayRuns(input.days.map((d) => ({ date: d.date, cards: again.filter((c) => c.day_id === d.id) })), trip.end_date)
        .find((r) => r.checkIn <= checkIn && checkIn < r.checkOut);
      openRow = lastTime
        ? { line: `${lastTime.title} · ${range(lastTime.checkIn, lastTime.checkOut)} · book again`, search: s }
        : plannedRun && !covered.size
        ? { line: `${plannedRun.title} planned · not booked`, search: s }
        : covered.size
        ? { line: `${covered.size} of ${nights.length} nights booked`, search: s }
        : { line: `${town} · ${plural(nights.length, "night")}`, search: s };
    }
    const first = runs[0] ? mine.find((c) => c.id === runs[0].cardId) ?? null : null;
    const stayItems = runs.map((r) => ({ label: `${r.title} · ${short(r.checkIn)} → ${short(r.checkOut)} · ${plural(r.nights, "night")}`, dayId: mine.find((c) => c.id === r.cardId)?.day_id ?? null, cardId: r.cardId }));
    rows.push(row("stays", auto, openRow, { dayId: first?.day_id ?? null, name: runs.length === 1 ? runs[0].title : null }, stayItems, runs.length ? `${runs.length === 1 ? runs[0].title : `${runs.length} hotels`} · ${plural(nights.length, "night")}` : null));
  }

  // ── Car ──────────────────────────────────────────────────────────────────
  {
    const carItems = (list: typeof mine) => list.map((c) => ({ label: `${str(c.place?.title) ?? str(c.details?.title) ?? "Rental car"} · ${range(dateOf.get(c.day_id!)!, str(c.details?.drop_off) ?? trip.end_date)}`, dayId: c.day_id ?? null, cardId: c.id }));
    const cars = mine.filter(isRentalCar).sort((a, b) => dateOf.get(a.day_id!)!.localeCompare(dateOf.get(b.day_id!)!));
    const car = cars[0];
    const carName = car ? str(car.place?.title) ?? str(car.details?.title) : null;
    const lastCar = cars[cars.length - 1];
    const carBooked = cars.some(isBooked);
    const carLine = car ? (cars.length > 1
      ? `${cars.length} cars · ${range(dateOf.get(car.day_id!)!, str(lastCar.details?.drop_off) ?? trip.end_date)}`
      : `${carName ?? "Rental car"} · ${range(dateOf.get(car.day_id!)!, str(car.details?.drop_off) ?? trip.end_date)}`) : null;
    const auto = carLine && carBooked ? { state: "booked" as const, line: carLine } : null;
    // Picked up where the journey lands: two hours after a known landing, else 2 pm.
    const landing = flights.find(({ c }) => c.place?.sub_type === "flight_arrival" && codeOf(c.details?.arriving_at) !== homeAirport);
    const landAt = landing ? cardTimes({ start_time: landing.c.start_time ?? null, end_time: landing.c.end_time ?? null, details: landing.c.details ?? null, place: { sub_type: landing.c.place?.sub_type ?? null } }).start : null;
    // The day and time it LANDS (8 Dec 2026): Tuscany's 7 PM red-eye sits on 24 Aug and lands at Pisa
    // at 11:30 on the 25th, and the car was searched from 9 PM on the 24th. The flight's span on the
    // journey clock (lib/week/flightTime, the same one Stays reads) says both.
    const span = landing && firstDate ? spans.find((f) => f.card.id === landing.c.id || f.landing?.id === landing.c.id) : null;
    const landsOn = span && firstDate ? addDays(firstDate, Math.floor(span.end / 1440)) : null;
    const spanHm = span ? `${Math.floor((span.end % 1440) / 60)}:${String(span.end % 60).padStart(2, "0")}` : null;
    const hm = (spanHm ?? landAt)?.match(/^(\d{1,2}):(\d{2})/);
    const pickUpHour = hm ? Math.min(22, Number(hm[1]) + 2 + (Number(hm[2]) > 0 ? 1 : 0)) : 14;
    const pickUp = (landsOn && landing && landsOn > landing.date ? landsOn : landing?.date) ?? trip.start_date;
    const code = (landing ? codeOf(landing.c.details?.arriving_at) : null) ?? airports[0] ?? null;
    // No airport yet: the town the first day's plans are in ("Toronto & the GTA" is no place to Kayak).
    const firstDay = input.days.find((d) => d.date === pickUp)?.id;
    const town = townOf(mine.filter((c) => c.day_id === firstDay && !AWAY.has(c.place?.sub_type ?? "")).map((c) => c.place?.address))?.town ?? destName;
    const at = code ?? kayakPlace(englishTown(town));
    // Seats for the whole party (Kayak's filter); ten or more need two cars.
    rows.push(row("car", auto, {
      // A car card not marked Booked says it is planned, not where to search (28 Nov 2026).
      line: car && !carBooked
        ? `Planned for ${range(dateOf.get(car.day_id!)!, str(lastCar.details?.drop_off) ?? trip.end_date)} · not booked`
        : `${code ? `${airportCity(code) ?? code} airport` : englishTown(town)} · ${plural(people, "seat")}${twoCars(people) ? ", two cars" : ""}`,
      search: search({ kind: "car", at, pickUp, pickUpHour, dropOff: trip.end_date, dropOffHour: 10, people }),
    }, { dayId: car?.day_id ?? null, name: carName }, carItems(cars), carLine));
  }
  return rows;
}

/**
 * The airports the journey's own flight cards name ("LGA", or "Pisa
 * International Airport (PSA)"), in date order, never the home airport.
 */
export function ownAirports(input: Pick<CheckInput, "home" | "days" | "cards">): string[] {
  const dayIds = new Set(input.days.map((d) => d.id));
  const dateOf = new Map(input.days.map((d) => [d.id, d.date]));
  const home = isIata(input.home.airport) ? input.home.airport : null;
  const out: string[] = [];
  input.cards
    .filter((c) => onDays(c, dayIds) && FLIGHT.has(c.place?.sub_type ?? ""))
    .sort((a, b) => dateOf.get(a.day_id!)!.localeCompare(dateOf.get(b.day_id!)!))
    .forEach((c) => {
      for (const v of [c.details?.arriving_at, c.details?.origin_airport]) {
        const code = codeOf(v);
        if (code && code !== home && !out.includes(code)) out.push(code);
      }
    });
  return out.slice(0, 3);
}

/**
 * Whether the sheet should ask /api/booking/airports: only while the Flights
 * or Car row is open, and only when the journey's own flights carry no codes.
 */
export function needsAirports(input: CheckInput): boolean {
  if (input.airports != null || ownAirports(input).length) return false;
  const rows = checklistRows({ ...input, airports: null });
  return rows.some((r) => (r.key === "flights" || r.key === "car") && r.state === "open");
}
