import samplePlaces from '@/lib/sampleTrip/places.json';
import { SAMPLE_NAME } from '@/lib/sampleTrip/itinerary';
import type { SamplePlace } from '@/lib/sampleTrip/plan';
import { buildExample } from './exampleTrip';
import parisRoutes from './parisRoutes.json';

// The landing page's first example (30 Nov 2026): the same Paris and Normandy trip every new
// account opens as its example, built by the same pure builder (plan.ts), so the demo and the
// example can never drift apart. Photos load live from Google (app/demo/photo, 1 Dec 2026).

// Same id as the New York fixture: the demo guard (lib/landingDemoClient) lets landing- paths through.
export const PARIS_ID = 'landing-sample';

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

// The family on the trip (party of four, 41 / 40 / 10 / 7), so the flights show four boarding
// passes and Settings has its travellers. Names are made up.
const FAMILY = [
  { name: 'Alex Martin', seat: '32A', birthdate: '1985-04-12' },
  { name: 'Sam Martin', seat: '32B', birthdate: '1986-09-03' },
  { name: 'Maya Martin', seat: '32C', birthdate: '2016-07-21' },
  { name: 'Leo Martin', seat: '32D', birthdate: '2019-11-30' },
];

const paris = buildExample({
  id: PARIS_ID, prefix: 'demo', name: SAMPLE_NAME,
  snapshot: samplePlaces as unknown as (SamplePlace & Record<string, unknown>)[],
  routes: parisRoutes as Record<string, unknown>,
  notes: PARIS_NOTES,
  travellers: FAMILY,
  passSet: (f) => (f.flight_number === 'EX 873' ? 'home' : 'out'),
});

export const PARIS_TRIP = paris.trip;
export const PARIS_DAYS = paris.days;
export const PARIS_CARDS = paris.cards;
export const PARIS_SAVED = paris.saved;
export const PARIS_PLACES = paris.places;
export const PARIS_PEOPLE = paris.people;
/** The demo's answer for /api/travel/estimate: the saved route for that pair, if it is one of ours. */
export const parisRoute = paris.route;

/** A booking deadline, nine days out whenever someone looks: the nice dinner in Bayeux, which takes bookings 30 days ahead. */
export function parisDeadlines(now = new Date()) {
  const angle = PARIS_CARDS.find((c) => c.place?.google_place_id === 'ChIJWaD_b6usC0gRAWiM0sIvn78');
  const due = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 9, 8, 0, 0));
  return [{ id: 'demo-deadline-angle', trip_id: PARIS_ID, title: "L'Angle Saint-Laurent table", due_at: due.toISOString(), time_zone: 'Europe/Paris', note: 'Reservations open 30 days ahead at 10:00, Paris time. Book a table for four.', card_id: angle?.id ?? null, done_at: null, created_at: now.toISOString() }];
}

// The owner's Profile home (a sample address in Toronto, not anyone's), so each flight shows
// "Leave home" and the drive to the airport the way it does for a signed-in owner.
export const PARIS_HOME = { lat: 43.6629, lng: -79.3957, airport: { lat: 43.6798345, lng: -79.6283834 }, driveToAirport: 35 };
export const PARIS_OWNER = { id: 'owner-preview', home_airport: 'YYZ', home_lat: PARIS_HOME.lat, home_lng: PARIS_HOME.lng, home_address: 'Toronto, ON', has_paid: true };
