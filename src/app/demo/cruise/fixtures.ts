import type { SamplePlace } from '@/lib/sampleTrip/plan';
import { buildExample } from '../exampleTrip';
import { CRUISE_NAME, CRUISE_SPEC, P } from './itinerary';
import places from './places.json';
import routes from './routes.json';

// The front page's third example: a Mediterranean cruise for two couples (cruise/itinerary).

export const CRUISE_ID = 'landing-cruise';

const NOTES = [
  'Before we go',
  '- Passports valid six months past the trip (Montenegro checks)',
  '- Cruise check-in online, 30 days before: boarding passes and luggage tags',
  '- Travel insurance that covers missing the ship',
  '- Book the shore days ourselves; the ship tours fill and cost double',
  '- Cash: euros, plus a little for Montenegro (they use euros too)',
  '',
  'On board',
  '- Cabins 9214 and 9216, deck 9, balconies side by side',
  '- Main dining room, second sitting, table 212',
  '- Drinks package for all four (it pays for itself by day 3)',
  '- All aboard is 30 minutes before sailing. The ship does not wait.',
  '',
  'Packing',
  '- One dressy outfit for the steakhouse night',
  '- Light jackets for the evenings on deck',
  '- Shoes for cobblestones, and sandals for the ship',
  '- A power strip without a surge protector (allowed on board)',
  '- Seasickness bands, just in case',
].join(String.fromCharCode(10));

// Two retired couples, friends since university. Names are made up.
const FRIENDS = [
  { name: 'Tom Nguyen', seat: '18A', birthdate: '1962-03-15' },
  { name: 'Grace Nguyen', seat: '18B', birthdate: '1964-07-02' },
  { name: 'Ade Okafor', seat: '19A', birthdate: '1965-10-21' },
  { name: 'Bisi Okafor', seat: '19B', birthdate: '1967-01-09' },
];

const cruise = buildExample({
  id: CRUISE_ID, prefix: 'cr', name: CRUISE_NAME, spec: CRUISE_SPEC, cruise: true,
  snapshot: places as unknown as (SamplePlace & Record<string, unknown>)[],
  routes: routes as Record<string, unknown>,
  notes: NOTES,
  travellers: FRIENDS,
  passSet: (f) => (f.flight_number === 'EX 841' ? 'cruise-home' : 'cruise-out'),
});

export const CRUISE_TRIP = cruise.trip;
export const CRUISE_DAYS = cruise.days;
export const CRUISE_CARDS = cruise.cards;
export const CRUISE_SAVED = cruise.saved;
export const CRUISE_PLACES = cruise.places;
export const CRUISE_PEOPLE = cruise.people;
export const cruiseRoute = cruise.route;

/** Two deadlines, five days and two weeks out whenever someone looks. */
export function cruiseDeadlines(now = new Date()) {
  const at = (days: number) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + days, 8, 0, 0)).toISOString();
  const card = (gid: string) => CRUISE_CARDS.find((c) => c.place?.google_place_id === gid)?.id ?? null;
  return [
    { id: 'cr-deadline-checkin', trip_id: CRUISE_ID, title: 'Cruise online check-in', due_at: at(5), time_zone: 'America/Toronto', note: 'Opens 30 days before sailing. Pick the 1 pm boarding slot and print the luggage tags.', card_id: card(P.bcnTerminal), done_at: null, created_at: now.toISOString() },
    { id: 'cr-deadline-pompeii', trip_id: CRUISE_ID, title: 'Pompeii tickets and guide', due_at: at(14), time_zone: 'Europe/Rome', note: 'The 9:30 entry with a guide sells out in September. Four tickets.', card_id: card(P.pompeii), done_at: null, created_at: now.toISOString() },
  ];
}
