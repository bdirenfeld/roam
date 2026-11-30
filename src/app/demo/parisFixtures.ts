import type { Card, Day, Place, Trip } from '@/types/database';
import samplePlaces from '@/lib/sampleTrip/places.json';
import { SAMPLE_NAME } from '@/lib/sampleTrip/itinerary';
import { buildSample, type SamplePlace } from '@/lib/sampleTrip/plan';
import { endAfter, estimateKey, planMinutes } from '@/lib/travel/estimate';
import { cardModeOf, type Way } from '@/lib/travel/ways';
import parisRoutes from './parisRoutes.json';
import parisPhotos from './parisPhotos.json';

// The landing page's sample journey (30 Nov 2026): the same Paris and Normandy trip every new
// account opens as its example, built by the same pure builder (plan.ts), so the demo and the
// example can never drift apart. Nothing here touches the database: ids are fixed strings and
// the rows live only in the visitor's browser.
//
// Photos: every place has its cover stored in the place-photos bucket (parisPhotos.json: the
// copy /api/places/photo makes when a card first opens, made once for these places on 30 Nov 2026).
const PHOTOS = parisPhotos as Record<string, { id: string; full: string | null; thumb: string | null }>;

// Same id as the New York fixture: the demo guard (landingDemoClient.ts) only lets landing-sample paths through.
export const PARIS_ID = 'landing-sample';
const snapshot = samplePlaces as unknown as (SamplePlace & Record<string, unknown>)[];
const placeId = new Map(snapshot.map((p) => [p.google_place_id, `demo-p-${p.google_place_id}`]));
let n = 0;
const rows = buildSample({ userId: 'owner-preview', today: new Date(), newId: () => `demo-${++n}`, placeId, snapshot });
// buildSample makes the trip id first; give it the fixed demo id everywhere it appears.
const builtTripId = rows.trip.id as string;
const fixTrip = <T extends Record<string, unknown>>(r: T): T => (r.trip_id === builtTripId ? { ...r, trip_id: PARIS_ID } : r);

const until = '2099-01-01T00:00:00Z';
function withPhoto(p: Record<string, unknown>): Place {
  const photo = PHOTOS[p.google_place_id as string];
  return {
    cover_image_url: null, rating: null, price_level: null, hours: null, loved: false, photo_count: photo?.full ? 1 : 0,
    ...p,
    ...(photo?.thumb ? { photo_t0: { url: photo.thumb, until } } : {}),
  } as unknown as Place;
}
const places = new Map<string, Place>();
for (const p of snapshot) places.set(placeId.get(p.google_place_id)!, withPhoto({ ...p, id: placeId.get(p.google_place_id) }));
for (const p of rows.legPlaces) places.set(p.id as string, withPhoto(p));

// Journey notes: what a family keeps at hand for the whole trip.
const PARIS_NOTES = [
  'Before we go',
  '- Passports: check all four expire after December',
  '- Tell the bank and the credit card we are travelling',
  '- Download offline maps for Paris and Normandy',
  '- Book the Eiffel Tower lift: tickets open 60 days ahead',
  '',
  'Packing',
  '- Plug adapters (type E), two',
  '- Light rain jackets and one warm layer each',
  '- Comfortable walking shoes, broken in',
  '- Booster seat for the car (or book one with Hertz)',
  '- Kids: tablets, headphones, a deck of cards',
  '',
  'Good to know',
  '- Hotel wifi: BALCONS-GUEST',
  '- Emergency number in France: 112',
].join(String.fromCharCode(10));
export const PARIS_TRIP = { ...rows.trip, id: PARIS_ID, title: SAMPLE_NAME, trip_purpose: null, trip_type: null, cruise: false, accommodation_name: null, accommodation_address: null, stay_nights: null, booking_checklist: null, archived: false, archived_at: null, notes: PARIS_NOTES, created_at: '2026-09-01T00:00:00Z' } as unknown as Trip;
export const PARIS_DAYS = rows.days.map((d) => ({ ...fixTrip(d), day_name: null, narrative_position: null, theme: null, created_at: '2026-09-01T00:00:00Z' })) as unknown as Day[];
const allCards = rows.cards.map((c) => {
  const start = c.start_time ? `${c.start_time}:00` : null;
  const routed = withRoute(c.details as Record<string, unknown>, c.place_id ? places.get(c.place_id as string) ?? null : null, start);
  return {
    list_id: null, ai_generated: false, created_at: '2026-09-01T00:00:00Z',
    ...fixTrip(c),
    start_time: start,
    end_time: routed.end ?? (c.end_time ? `${c.end_time}:00` : null),
    details: routed.details,
    place: c.place_id ? places.get(c.place_id as string) ?? null : null,
  };
}) as unknown as Card[];

// A travel leg carries the ways to go that the app saves on it the first time the card asks
// (/api/travel/estimate). parisRoutes.json holds those answers, fetched once from Google for
// these exact legs, so the demo shows the real drive / train / mix options and their times.
// The way that matches the plan (a train leg takes transit, a drive takes the drive) is chosen
// on the card exactly as a tap does in the app (CardBottomSheet applyWay): its legs, the card's
// mode, and the end time moved to fit. So every leg shows when to leave and each step's time.
function withRoute(details: Record<string, unknown>, p: Place | null, start: string | null): { details: Record<string, unknown>; end?: string } {
  const from = details?.from as { lat: number; lng: number } | undefined;
  if (!from || !p?.lat || !p?.lng) return { details };
  const estimate = (parisRoutes as Record<string, { ways?: Way[] }>)[estimateKey(from, { lat: p.lat, lng: p.lng })];
  if (!estimate) return { details };
  const wanted = details.mode === 'drive' ? ['drive'] : ['transit', 'mix'];
  const way = estimate.ways?.find((w) => wanted.includes(w.kind));
  if (!way) return { details: { ...details, estimate } };
  const next: Record<string, unknown> = { ...details, estimate, way: way.kind, mode: cardModeOf(way.legs) };
  if (way.legs.length > 1) next.legs = way.legs;
  const end = start ? endAfter(start, planMinutes(way.mins)) : null;
  return { details: next, end: end ? (end.length === 5 ? `${end}:00` : end) : undefined };
}
/** The demo's answer for /api/travel/estimate: the saved route for that pair, if it is one of ours. */
export function parisRoute(from: { lat: number; lng: number }, to: { lat: number; lng: number }): unknown {
  return (parisRoutes as Record<string, unknown>)[estimateKey(from, to)];
}
export const PARIS_CARDS = allCards.filter((c) => c.day_id);
export const PARIS_SAVED = allCards.filter((c) => !c.day_id);
export const PARIS_PLACES = Array.from(places.values()).map((p) => {
  const photo = (p as Place & { photo_t0?: { url: string } }).photo_t0;
  const full = PHOTOS[(p as Place).google_place_id as string];
  return { ...p, photos: photo ? [{}] : [], photo_cache: full?.full ? { '0': { url: full.full, until }, 't0': { url: full.thumb ?? full.full, until } } : {} };
});

/** A booking deadline, nine days out whenever someone looks: the nice dinner in Bayeux, which takes bookings 30 days ahead. */
export function parisDeadlines(now = new Date()) {
  const angle = PARIS_CARDS.find((c) => c.place?.google_place_id === 'ChIJWaD_b6usC0gRAWiM0sIvn78');
  const due = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 9, 8, 0, 0));
  return [{ id: 'demo-deadline-angle', trip_id: PARIS_ID, title: "L'Angle Saint-Laurent table", due_at: due.toISOString(), time_zone: 'Europe/Paris', note: 'Reservations open 30 days ahead at 10:00, Paris time. Book a table for four.', card_id: angle?.id ?? null, done_at: null, created_at: now.toISOString() }];
}

// The family on the trip (party of four, 41 / 40 / 10 / 7), so the flights show four boarding
// passes and Settings has its travellers. Names are made up.
const FAMILY = [
  { name: 'Alex Martin', seat: '32A', birthdate: '1985-04-12' },
  { name: 'Sam Martin', seat: '32B', birthdate: '1986-09-03' },
  { name: 'Maya Martin', seat: '32C', birthdate: '2016-07-21' },
  { name: 'Leo Martin', seat: '32D', birthdate: '2019-11-30' },
];
export const PARIS_PEOPLE = FAMILY.map((p, i) => ({ id: `demo-person-${i + 1}`, trip_id: PARIS_ID, name: p.name, birthdate: p.birthdate, notes: null, position: i, created_at: '2026-09-01T00:00:00Z' }));

// Each flight carries a traveller per person with their own seat and boarding pass
// (lib/flights/travellers). The passes are pictures in public/landing, served by the demo stub.
for (const c of PARIS_CARDS) {
  const d = c.details as Record<string, unknown> | null;
  if (!d?.airline) continue;
  const leg = d.flight_number === 'EX 873' ? 'home' : 'out';
  d.seat = FAMILY[0].seat;
  d.travellers = FAMILY.map((p, i) => ({
    name: p.name,
    ...(i > 0 ? { seat: p.seat, confirmation: d.confirmation ?? null, notes: null } : {}),
    boarding_pass: { path: `demo-pass/${leg}-${i + 1}.png`, name: `Boarding pass, ${p.name.split(' ')[0]}.png`, type: 'image/png' },
  }));
}

// The owner's Profile home (a sample address in Toronto, not anyone's), so each flight shows
// "Leave home" and the drive to the airport the way it does for a signed-in owner.
export const PARIS_HOME = { lat: 43.6629, lng: -79.3957, airport: { lat: 43.6798345, lng: -79.6283834 }, driveToAirport: 35 };
export const PARIS_OWNER = { id: 'owner-preview', home_airport: 'YYZ', home_lat: PARIS_HOME.lat, home_lng: PARIS_HOME.lng, home_address: 'Toronto, ON', has_paid: true };
