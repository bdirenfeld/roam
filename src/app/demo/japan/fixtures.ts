import type { SamplePlace } from '@/lib/sampleTrip/plan';
import { buildExample } from '../exampleTrip';
import { JAPAN_NAME, JAPAN_SPEC, P } from './itinerary';
import places from './places.json';
import routes from './routes.json';

// The front page's fourth example: Marcus's bachelor trip to Japan, eight friends from three cities
// (japan/itinerary).

export const JAPAN_ID = 'landing-japan';

const NOTES = [
  'Before we go',
  '- International Driving Permit for everyone (Street Kart will not let you drive without one)',
  '- Suica card in your phone wallet, topped up with ¥5,000',
  '- eSIM for Japan, or the pocket wifi Jordan is picking up',
  '- The groom does NOT see the Friday afternoon',
  '',
  'Money',
  '- Each person pays their own flight; everything else goes through Jordan',
  '- Cash: ¥30,000 each. Golden Gai and the food stalls are cash only',
  '- Tipping is not a thing. Do not tip.',
  '',
  'Rules',
  '- Shoes off where you see the step up',
  '- No eating while walking, except at the markets',
  '- Quiet on trains. Calls go between the cars.',
  '- Groom\'s phone goes in Jordan\'s pocket at karaoke',
].join(String.fromCharCode(10));

// The groom and seven friends: four from Toronto, two from Vancouver, two from New York. Made up.
const FRIENDS = [
  { name: 'Marcus Reid', seat: '41A', birthdate: '1993-04-18' },
  { name: 'Jordan Blake', seat: '41B', birthdate: '1992-09-07' },
  { name: 'Dev Patel', seat: '41C', birthdate: '1994-01-25' },
  { name: 'Chris Lam', seat: '41D', birthdate: '1993-06-30' },
  { name: 'Ethan Moore', seat: '38A', birthdate: '1991-12-02' },
  { name: 'Kenji Sato', seat: '38B', birthdate: '1994-08-14' },
  { name: 'Omar Haddad', seat: '27A', birthdate: '1992-02-11' },
  { name: 'Luca Romano', seat: '27B', birthdate: '1993-10-05' },
];

const FROM: Record<string, string> = { 'EX 101': 'jfk-out', 'EX 11': 'yyz-out', 'EX 31': 'yvr-out', 'EX 102': 'jfk-home', 'EX 12': 'yyz-home', 'EX 32': 'yvr-home' };

const japan = buildExample({
  id: JAPAN_ID, prefix: 'jp', name: JAPAN_NAME, spec: JAPAN_SPEC,
  snapshot: places as unknown as (SamplePlace & Record<string, unknown>)[],
  routes: routes as Record<string, unknown>,
  notes: NOTES,
  travellers: FRIENDS,
  passSet: (f) => `japan-${FROM[f.flight_number as string] ?? 'yyz-out'}`,
});

export const JAPAN_TRIP = japan.trip;
export const JAPAN_DAYS = japan.days;
export const JAPAN_CARDS = japan.cards;
export const JAPAN_SAVED = japan.saved;
export const JAPAN_PLACES = japan.places;
export const JAPAN_PEOPLE = japan.people;
export const japanRoute = japan.route;

/** Three deadlines over the next month, whenever someone looks. */
export function japanDeadlines(now = new Date()) {
  const at = (days: number) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + days, 1, 0, 0)).toISOString();
  const card = (gid: string) => JAPAN_CARDS.find((c) => c.place?.google_place_id === gid)?.id ?? null;
  return [
    { id: 'jp-deadline-sumo', trip_id: JAPAN_ID, title: 'Sumo box seats go on sale', due_at: at(3), time_zone: 'Asia/Tokyo', note: 'Online at 10 am Tokyo time, which is 9 pm the night before in Toronto. Two boxes for four. They sell out in minutes.', card_id: card(P.sumo), done_at: null, created_at: now.toISOString() },
    { id: 'jp-deadline-usj', trip_id: JAPAN_ID, title: 'Universal Express Pass 4', due_at: at(10), time_zone: 'Asia/Tokyo', note: 'With the Super Nintendo World timed entry. Eight passes, one booking.', card_id: card(P.usj), done_at: null, created_at: now.toISOString() },
    { id: 'jp-deadline-kart', trip_id: JAPAN_ID, title: 'Driving permits for Street Kart', due_at: at(21), time_zone: 'America/Toronto', note: 'CAA, $35 each, takes a day. Everyone, or they stay on the sidewalk.', card_id: card(P.streetKart), done_at: null, created_at: now.toISOString() },
  ];
}
