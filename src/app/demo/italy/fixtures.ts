import type { SamplePlace } from '@/lib/sampleTrip/plan';
import { buildExample } from '../exampleTrip';
import { I, ITALY_NAME, ITALY_SPEC } from './itinerary';
import places from './places.json';
import routes from './routes.json';

// The front page's second example: Rome, Florence and a Chianti villa, three generations
// (italy/itinerary). Built the same way as Paris (exampleTrip), into the same tables, so the
// demo's journey switcher and Journeys page list both.

export const ITALY_ID = 'landing-italy';

const NOTES = [
  'Before we go',
  "- Passports for all seven: Lily's expires in August, so renew it now",
  '- Travel insurance, with the pre-existing conditions declared for Grandma and Grandpa',
  "- International driving permits for Dan and Priya (CAA, $35 each)",
  '- Tell the bank and the credit cards we are travelling',
  '- Wheelchair assistance booked on all three flights',
  '',
  'Packing',
  "- Grandma's and Grandpa's pills, in the carry-on, with the prescriptions",
  "- Grandpa's folding cane",
  '- Plug adapters (type L), three',
  '- Swimsuits for the villa pool',
  '- Shoulders and knees covered for the Vatican and the cathedrals',
  '- Booster seats come with the van',
  '',
  'Good to know',
  '- Emergency number in Italy: 112',
  '- Tip: round up, or 5 to 10% for a really good dinner',
  '- Most churches close 12 to 3',
].join(String.fromCharCode(10));

// Three generations: the grandparents, the parents and three kids. Names are made up.
const FAMILY = [
  { name: 'Dan Moretti', seat: '24A', birthdate: '1982-06-14' },
  { name: 'Priya Moretti', seat: '24B', birthdate: '1984-02-09' },
  { name: 'Ava Moretti', seat: '24C', birthdate: '2014-10-03' },
  { name: 'Noah Moretti', seat: '24D', birthdate: '2017-05-22' },
  { name: 'Lily Moretti', seat: '25A', birthdate: '2021-08-30' },
  { name: 'George Moretti', seat: '25C', birthdate: '1950-11-11' },
  { name: 'Ruth Moretti', seat: '25D', birthdate: '1952-03-27' },
];

const italy = buildExample({
  id: ITALY_ID, prefix: 'it', name: ITALY_NAME, spec: ITALY_SPEC,
  snapshot: places as unknown as (SamplePlace & Record<string, unknown>)[],
  routes: routes as Record<string, unknown>,
  notes: NOTES,
  travellers: FAMILY,
  passSet: (f) => (f.flight_number === 'EX 431' ? 'italy-fra' : f.flight_number === 'EX 300' ? 'italy-home' : 'italy-out'),
});

export const ITALY_TRIP = italy.trip;
export const ITALY_DAYS = italy.days;
export const ITALY_CARDS = italy.cards;
export const ITALY_SAVED = italy.saved;
export const ITALY_PLACES = italy.places;
export const ITALY_PEOPLE = italy.people;
export const italyRoute = italy.route;

/** Two booking deadlines, a week and three weeks out whenever someone looks. */
export function italyDeadlines(now = new Date()) {
  const at = (days: number) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + days, 8, 0, 0)).toISOString();
  const card = (gid: string) => ITALY_CARDS.find((c) => c.place?.google_place_id === gid)?.id ?? null;
  return [
    { id: 'it-deadline-passignano', trip_id: ITALY_ID, title: 'Osteria di Passignano table', due_at: at(7), time_zone: 'Europe/Rome', note: 'They take bookings 60 days ahead. Ask for the table by the window, for seven.', card_id: card(I.passignano), done_at: null, created_at: now.toISOString() },
    { id: 'it-deadline-vatican', trip_id: ITALY_ID, title: 'Vatican Museums early entry', due_at: at(21), time_zone: 'Europe/Rome', note: 'The 8 am slots open 60 days ahead and go in a day. Seven tickets; Grandpa gets the reduced price.', card_id: card(I.vatican), done_at: null, created_at: now.toISOString() },
  ];
}
