// The world map's one-time animations: WHEN each plays (9 Dec 2026, Brennan approved the 17 from
// the mock: "push everything else"). The drawing is components/world/worldFxEngine.js; the wiring is
// WorldFx.tsx. Pure: what is true of the map now, and what has already played.
//
// - Each moment plays once, the first time the map opens after it became true: the first pin, a
//   new country or continent, a journey that ended, 25 places, and so on. One per open, the
//   biggest first; the rest wait for the next open.
// - The very first open plays the opening (space parts to show your globe) and counts everything
//   already on the map as played, so nobody gets a backlog of "new country" for places they had.
// - Places come from the journeys, the past places and the wishlist as stored, not the map's
//   merged pins (lib/world/pins), so going back to a city still counts as going back.
import { HOME_RADIUS_KM, SAME_PLACE_KM, kmBetween } from "./pins";

export type MilestoneKind = "firstPin" | "firstWish" | "country" | "continent" | "booked" | "journeyEnd" | "milestone" | "open" | "far" | "south" | "cruise" | "seven" | "back" | "wishVisited" | "arctic" | "together" | "year";

export interface FxPlace {
  key: string;
  kind: "booked" | "been" | "wish";
  name: string;
  lat: number;
  lng: number;
  country: string | null;
  /** When he was there (a journey's last day, a past place's year as `YYYY-07-01`); null unknown. */
  when: string | null;
  tripId?: string;
  cruise?: boolean;
  party?: number;
}

export interface Milestone {
  id: string;
  kind: MilestoneKind;
  /** The place it lands on (FxPlace.key); null for the screen-wide ones. */
  key: string | null;
  text: string;
  /** More for the scene: n, km, year, years, prev, places (keys, in order). */
  n?: number;
  km?: number;
  year?: number;
  years?: string[];
  prev?: string[];
  keys?: string[];
  stamp?: string;
}

export interface FxSeen { v: 1; played: string[] }

export const CONTINENTS = ["North America", "South America", "Europe", "Africa", "Asia", "Oceania", "Antarctica"] as const;
export type Continent = (typeof CONTINENTS)[number];
export const PLACE_MILESTONES = [10, 25, 50, 100, 200];
export const FAR_KM = 10000;
export const ARCTIC_LAT = 66.56;

/** Which continent a point is on: boxes, good enough for "your 4th continent" (not a border survey). */
export function continentOf(lat: number, lng: number): Continent {
  if (lat < -60) return "Antarctica";
  if (lng > 110 && lat < -10) return "Oceania";
  if (lng < -170 || (lng > 160 && lat < 0)) return "Oceania";
  if (lng > -93 && lng < -30 && (lat < 8 || (lng > -77 && lat < 12.6))) return "South America";
  if (lng < -25) return "North America";
  if (lat > 35.8 && lng >= -25 && lng < 45 && !(lng > 26 && lat < 42 && lng > 36)) return "Europe";
  if (lat <= 37.5 && lng >= -20 && lng < 52 && !(lat > 12 && lng > 34)) return "Africa";
  return "Asia";
}

const US_STATES = new Set("AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC".split(" "));
const CA_PROVINCES = new Set(["ON", "QC", "BC", "AB", "MB", "SK", "NS", "NB", "NL", "PE", "YT", "NT", "NU", "Ontario", "Quebec", "Québec", "British Columbia", "Alberta", "Manitoba", "Saskatchewan", "Nova Scotia", "New Brunswick", "Newfoundland and Labrador", "Prince Edward Island", "Yukon"]);
const ALIAS: Record<string, string> = { USA: "United States", US: "United States", "U.S.": "United States", "United States of America": "United States", UK: "United Kingdom", England: "United Kingdom", Scotland: "United Kingdom", Wales: "United Kingdom", "Dominican Rep.": "Dominican Republic" };

/** The country at the end of an address or a journey's destination: "Tuscany, Italy" → Italy, "Austin, TX" → United States. */
export function countryOf(text: string | null | undefined): string | null {
  const parts = (text ?? "").split(/,|—/).map((s) => s.trim()).filter(Boolean);
  if (parts.length < 2) return null;
  let last = parts[parts.length - 1].replace(/\s+\d[\d\s-]*$/, "").trim();
  const code = last.split(/\s+/)[0];
  if (US_STATES.has(code) && /^[A-Z]{2}(\s+\d+)?$/.test(last)) return "United States";
  if (CA_PROVINCES.has(last) || CA_PROVINCES.has(code)) return "Canada";
  last = ALIAS[last] ?? last;
  return /\d/.test(last) || last.length < 3 ? null : last;
}

type TripIn = { id: string; title: string; destination: string | null; destination_lat: number | null; destination_lng: number | null; start_date: string; end_date: string; archived?: boolean | null; cruise?: boolean | null; party_size?: number | null };
type BeenIn = { id: string; name: string; lat: number; lng: number; year?: number | null; address?: string | null };
type WishIn = { id: string; name: string; location: string | null; lat: number | null; lng: number | null };

/** Every place the animations look at. A journey is been once its last day has passed. */
export function fxPlaces(trips: TripIn[], been: BeenIn[], wish: WishIn[], home: { lat: number | null; lng: number | null } | null, today: string, sampleTitle?: string): FxPlace[] {
  const near = (lat: number, lng: number) => home?.lat != null && home.lng != null && kmBetween(home.lat, home.lng, lat, lng) < HOME_RADIUS_KM;
  const out: FxPlace[] = [];
  for (const t of trips) {
    if (t.archived || t.title === sampleTitle || t.destination_lat == null || t.destination_lng == null) continue;
    if (near(t.destination_lat, t.destination_lng)) continue;
    const name = (t.destination ?? "").split(/,|—/)[0].trim() || t.title;
    out.push({ key: `trip:${t.id}`, kind: t.end_date < today ? "been" : "booked", name, lat: t.destination_lat, lng: t.destination_lng, country: countryOf(t.destination), when: t.end_date, tripId: t.id, cruise: !!t.cruise, party: t.party_size ?? 1 });
  }
  for (const b of been) {
    if (near(b.lat, b.lng)) continue;
    out.push({ key: `been:${b.id}`, kind: "been", name: b.name, lat: b.lat, lng: b.lng, country: countryOf(b.address ?? null), when: b.year ? `${b.year}-07-01` : null });
  }
  for (const w of wish) {
    if (w.lat == null || w.lng == null) continue;
    out.push({ key: `wish:${w.id}`, kind: "wish", name: w.name, lat: w.lat, lng: w.lng, country: countryOf(w.location), when: null });
  }
  return out;
}

const ordinal = (n: number) => { const s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
const yearOf = (p: FxPlace) => (p.when ? Number(p.when.slice(0, 4)) : null);
const byWhen = (a: FxPlace, b: FxPlace) => (a.when ?? "9999").localeCompare(b.when ?? "9999");
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Everything true of the map now that has an animation, biggest first. */
export function milestones(places: FxPlace[], home: { lat: number | null; lng: number | null } | null, today: string, trips: Pick<TripIn, "id" | "start_date" | "end_date">[] = []): Milestone[] {
  const onMap = places.filter((p) => p.kind !== "wish").sort(byWhen);
  const been = onMap.filter((p) => p.kind === "been");
  const wish = places.filter((p) => p.kind === "wish");
  const latest = (xs: FxPlace[]) => xs[xs.length - 1];
  const out: Milestone[] = [];
  const homeKm = (p: FxPlace) => (home?.lat != null && home.lng != null ? kmBetween(home.lat, home.lng, p.lat, p.lng) : 0);

  // The opening: every place on the map, oldest first.
  if (onMap.length) {
    const ys = onMap.map(yearOf).filter((y): y is number => y != null);
    const span = ys.length ? (Math.min(...ys) === Math.max(...ys) ? `Your travels, ${ys[0]}` : `Your travels, ${Math.min(...ys)} to ${Math.max(...ys)}`) : "Your travels";
    out.push({ id: "open", kind: "open", key: null, text: span, keys: onMap.map((p) => p.key) });
  }
  // Your year: in January, last year's places replayed.
  if (today.slice(5, 7) === "01") {
    const y = Number(today.slice(0, 4)) - 1, xs = been.filter((p) => yearOf(p) === y);
    if (xs.length >= 2) {
      let km = 0; for (let i = 1; i < xs.length; i++) km += kmBetween(xs[i - 1].lat, xs[i - 1].lng, xs[i].lat, xs[i].lng);
      out.push({ id: `year:${y}`, kind: "year", key: null, text: `Your ${y} on the map`, year: y, km: Math.round(km), keys: xs.map((p) => p.key) });
    }
  }
  const conts = new Map<Continent, FxPlace[]>();
  for (const p of onMap) { const c = continentOf(p.lat, p.lng); conts.set(c, [...(conts.get(c) ?? []), p]); }
  if (conts.size === 7) out.push({ id: "seven", kind: "seven", key: null, text: "All 7 continents", n: 7 });
  const contOrder = Array.from(conts.entries()).sort((a, b) => byWhen(a[1][0], b[1][0]));
  contOrder.forEach(([c, xs], i) => out.push({ id: `continent:${c}`, kind: "continent", key: xs[0].key, text: `${c} · continent ${i + 1} of 7`, n: i + 1, stamp: c, prev: contOrder.slice(0, i).map(([n]) => n.replace("North ", "N. ").replace("South ", "S. ")).reverse().slice(0, 2), year: yearOf(xs[0]) ?? undefined }));
  if (onMap.length) { const p = latest(onMap); out.push({ id: "firstPin", kind: "firstPin", key: p.key, text: "First place on your map" }); }
  if (wish.length) out.push({ id: "firstWish", kind: "firstWish", key: wish[0].key, text: "First place on your wishlist" });
  for (const p of been.filter((x) => x.tripId)) out.push({ id: `journeyEnd:${p.key}`, kind: "journeyEnd", key: p.key, text: `${p.name} is on your map`, stamp: p.country ?? p.name });
  for (const w of wish) {
    const trip = onMap.find((p) => p.kind === "booked" && kmBetween(p.lat, p.lng, w.lat, w.lng) < SAME_PLACE_KM);
    if (trip) {
      const t = trips.find((x) => `trip:${x.id}` === trip.key);
      const d = t ? new Date(t.start_date + "T12:00:00") : null, e = t ? new Date(t.end_date + "T12:00:00") : null;
      const dates = d && e ? `${d.getDate()} ${MON[d.getMonth()]} – ${e.getDate()} ${MON[e.getMonth()]}` : "";
      out.push({ id: `booked:${w.key}`, kind: "booked", key: trip.key, text: d ? `Booked: ${trip.name}, ${d.getDate()} ${MON[d.getMonth()]}` : `Booked: ${trip.name}`, n: trip.party ?? 1, stamp: dates });
    }
    const visit = been.find((p) => kmBetween(p.lat, p.lng, w.lat, w.lng) < SAME_PLACE_KM);
    if (visit) out.push({ id: `wishVisited:${w.key}`, kind: "wishVisited", key: w.key, text: `Off the wishlist: ${w.name}` });
  }
  const tally = [...PLACE_MILESTONES].reverse().find((n) => been.length >= n);
  if (tally) out.push({ id: `milestone:${tally}`, kind: "milestone", key: null, text: `${tally} places on your map`, n: tally });
  const countries: string[] = [];
  for (const p of onMap) {
    if (!p.country || countries.includes(p.country)) continue;
    countries.push(p.country);
    out.push({ id: `country:${p.country}`, kind: "country", key: p.key, text: `${p.country} · your ${ordinal(countries.length)} country`, n: countries.length, stamp: p.country, year: yearOf(p) ?? undefined });
  }
  const far = onMap.find((p) => homeKm(p) > FAR_KM);
  if (far) out.push({ id: "far", kind: "far", key: far.key, text: "", km: Math.round(homeKm(far)) });
  const homeNorth = (home?.lat ?? 1) >= 0;
  const south = onMap.find((p) => (homeNorth ? p.lat < 0 : p.lat > 0));
  if (south) out.push({ id: "south", kind: "south", key: south.key, text: "You crossed the equator" });
  const arctic = onMap.find((p) => p.lat > ARCTIC_LAT);
  if (arctic) out.push({ id: "arctic", kind: "arctic", key: arctic.key, text: "Above the Arctic Circle" });
  const cruise = onMap.find((p) => p.cruise);
  if (cruise) out.push({ id: "cruise", kind: "cruise", key: cruise.key, text: "First cruise" });
  // Going back: two visits within 50 km of each other, a journey the later one.
  const seenBack = new Set<string>();
  for (let i = 0; i < onMap.length; i++) {
    const p = onMap[i];
    if (!p.tripId) continue;
    const before = onMap.slice(0, i).filter((q) => kmBetween(p.lat, p.lng, q.lat, q.lng) < SAME_PLACE_KM);
    if (!before.length || seenBack.has(p.key)) continue;
    seenBack.add(p.key);
    out.push({ id: `back:${p.key}`, kind: "back", key: p.key, text: `Back in ${p.name} · ${ordinal(before.length + 1)} visit`, n: before.length + 1, years: [String(yearOf(before[0]) ?? ""), String(yearOf(p) ?? "")] });
  }
  const together = onMap.find((p) => p.tripId && (p.party ?? 1) > 1);
  if (together) out.push({ id: "together", kind: "together", key: together.key, text: `First journey together · ${together.party} people`, n: together.party });
  return out;
}

/** What plays now, and what to keep: the first open plays the opening and counts the rest as played. */
export function pickMilestone(all: Milestone[], seen: FxSeen | null): { pick: Milestone | null; seen: FxSeen } {
  if (!seen) {
    const open = all.find((m) => m.kind === "open") ?? null;
    return { pick: open, seen: { v: 1, played: all.map((m) => m.id) } };
  }
  const pick = all.find((m) => !seen.played.includes(m.id)) ?? null;
  return { pick, seen: pick ? { v: 1, played: [...seen.played, pick.id] } : seen };
}

/** The stored record, read forgivingly: anything unreadable is "never opened". */
export function readSeen(raw: string | null): FxSeen | null {
  try {
    const v = raw ? JSON.parse(raw) : null;
    return v && v.v === 1 && Array.isArray(v.played) ? { v: 1, played: v.played.filter((x: unknown) => typeof x === "string") } : null;
  } catch { return null; }
}
