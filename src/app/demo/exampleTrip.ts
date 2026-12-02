import type { Card, Day, Place, Trip } from '@/types/database';
import { agendaOrder } from '@/lib/agendaOrder';
import { cardTimes } from '@/lib/cardTime';
import { buildSample, type SamplePlace, type SampleSpec } from '@/lib/sampleTrip/plan';
import { endAfter, estimateKey, planMinutes } from '@/lib/travel/estimate';
import { cardModeOf, type Way } from '@/lib/travel/ways';

// One of the front page's example trips, built for the demo (1 Dec 2026). Same pure builder the
// app's own example uses (lib/sampleTrip/plan), so an example reads exactly like a journey someone
// made. Nothing touches the database: ids are fixed strings, and the rows live only in the
// visitor's browser (trainingState). Paris was the first (parisFixtures); Italy is the second.

import { DEMO_GALLERY } from './gallery';

export interface Traveller { name: string; seat: string; birthdate: string }

export interface ExampleInput {
  /** The trip's id; the demo routes treat every `landing-` id as an example. */
  id: string;
  /** Prefix for the trip's day and card ids, so two examples can sit in one table. */
  prefix: string;
  name: string;
  spec?: SampleSpec;
  snapshot: (SamplePlace & Record<string, unknown>)[];
  routes: Record<string, unknown>;
  notes: string;
  travellers: Traveller[];
  /** A cruise: the trip row says so (the ship shading and Plan my trip read the cards either way). */
  cruise?: boolean;
  /** Which set of boarding pass pictures a flight uses (public/landing/pass-<set>-<n>.png). */
  passSet: (flight: Record<string, unknown>) => string;
}

export interface Example {
  trip: Trip;
  days: Day[];
  cards: Card[];
  saved: Card[];
  places: Record<string, unknown>[];
  people: Record<string, unknown>[];
  route: (from: { lat: number; lng: number }, to: { lat: number; lng: number }) => unknown;
}

const until = '2099-01-01T00:00:00Z';
const photoUrl = (id: string, i: number, thumb = false) => `/api/places/photo?place_id=${id}&index=${i}${thumb ? '&size=thumb' : ''}`;

export function buildExample(input: ExampleInput): Example {
  const { snapshot, routes } = input;
  const placeId = new Map(snapshot.map((p) => [p.google_place_id, `demo-p-${p.google_place_id}`]));
  let n = 0;
  const rows = buildSample({ userId: 'owner-preview', today: new Date(), newId: () => `${input.prefix}-${++n}`, placeId, snapshot, spec: input.spec });
  const builtTripId = rows.trip.id as string;
  const fixTrip = <T extends Record<string, unknown>>(r: T): T => (r.trip_id === builtTripId ? { ...r, trip_id: input.id } : r);

  // A place's photos: Google's references (up to DEMO_GALLERY) and, for each, the demo's own photo
  // route as the stored copy, so the card's small photo and the swipeable gallery both load.
  const withPhotos = (p: Record<string, unknown>): Place => {
    const id = p.id as string;
    const g = (p.details ?? {}) as { photos?: { html_attributions?: unknown }[]; types?: unknown; website?: unknown };
    const refs = (g.photos ?? []).slice(0, DEMO_GALLERY);
    const cache: Record<string, { url: string; until: string }> = {};
    refs.forEach((_, i) => { cache[String(i)] = { url: photoUrl(id, i), until }; cache[`t${i}`] = { url: photoUrl(id, i, true), until }; });
    return {
      cover_image_url: null, rating: null, price_level: null, hours: null, loved: false,
      ...p,
      // Only what the screens read (types, website); the rest of Google's answer stays on the server.
      // The demo keeps its tables in sessionStorage, about 5 MB a site: four trips of full details went over
      // it and the second trip a visitor opened crashed (1 Dec 2026).
      details: { ...(g.types ? { types: g.types } : {}), ...(g.website ? { website: g.website } : {}) },
      photo_count: refs.length,
      // The gallery counts these and shows each one's credit; the picture itself comes from photo_cache.
      photos: refs.map((x) => ({ html_attributions: x.html_attributions ?? [] })),
      photo_cache: cache,
      ...(refs.length ? { photo_t0: { url: photoUrl(id, 0, true), until } } : {}),
    } as unknown as Place;
  };
  const places = new Map<string, Place>();
  for (const p of snapshot) places.set(placeId.get(p.google_place_id)!, withPhotos({ ...p, id: placeId.get(p.google_place_id) }));
  for (const p of rows.legPlaces) places.set(p.id as string, withPhotos(p));

  // A travel leg carries the ways to go that the app saves on it the first time the card asks
  // (/api/travel/estimate), fetched once from Google for these exact legs. The way that matches
  // the plan is chosen as a tap does in the app (CardBottomSheet applyWay), so every leg shows
  // when to leave and each step's time.
  const withRoute = (details: Record<string, unknown>, p: Place | null, start: string | null): { details: Record<string, unknown>; end?: string } => {
    const from = details?.from as { lat: number; lng: number } | undefined;
    if (!from || !p?.lat || !p?.lng) return { details };
    const estimate = (routes as Record<string, { ways?: Way[] }>)[estimateKey(from, { lat: p.lat, lng: p.lng })];
    if (!estimate) return { details };
    const wanted = details.mode === 'drive' ? ['drive'] : ['transit', 'mix'];
    // A train leg takes the train before a drive-to-the-station mix.
    const way = wanted.map((k) => estimate.ways?.find((w) => w.kind === k)).find(Boolean);
    if (!way) return { details: { ...details, estimate } };
    const next: Record<string, unknown> = { ...details, estimate, way: way.kind, mode: cardModeOf(way.legs) };
    if (way.legs.length > 1) next.legs = way.legs;
    const end = start ? endAfter(start, planMinutes(way.mins)) : null;
    return { details: next, end: end ? (end.length === 5 ? `${end}:00` : end) : undefined };
  };

  const trip = { ...rows.trip, id: input.id, title: input.name, trip_purpose: null, trip_type: null, cruise: input.cruise === true, accommodation_name: null, accommodation_address: null, stay_nights: null, booking_checklist: null, archived: false, archived_at: null, notes: input.notes, created_at: '2026-09-01T00:00:00Z' } as unknown as Trip;
  const days = rows.days.map((d) => ({ ...fixTrip(d), day_name: null, narrative_position: null, theme: null, created_at: '2026-09-01T00:00:00Z' })) as unknown as Day[];
  const all = rows.cards.map((c) => {
    const start = c.start_time ? `${c.start_time}:00` : null;
    const place = c.place_id ? places.get(c.place_id as string) ?? null : null;
    const routed = withRoute(c.details as Record<string, unknown>, place, start);
    return {
      list_id: null, ai_generated: false, created_at: '2026-09-01T00:00:00Z',
      ...fixTrip(c),
      start_time: start,
      end_time: routed.end ?? (c.end_time ? `${c.end_time}:00` : null),
      details: routed.details,
      place,
    };
  }) as unknown as Card[];
  const cards = all.filter((c) => c.day_id);

  // Every timed stop gets an end (1 Dec 2026: "no end yet" on half the demo's cards read as unfinished).
  // A length by kind, never past the next stop that day. Stays are a check-in, not a block, and keep none.
  const toM = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}:00`;
  const lengthOf = (c: Card): number => {
    const sub = c.place?.sub_type ?? '', type = c.place?.type ?? '', start = toM(c.start_time!);
    if (type === 'food') return sub === 'dessert' || sub === 'coffee' ? 30 : sub === 'bar' ? 60 : sub === 'market' ? 60 : start >= 17 * 60 ? 90 : start >= 11 * 60 ? 75 : 45;
    if (type === 'activity') return 90;
    if (type === 'logistics') return 30;
    return 60;
  };
  for (const day of days) {
    // The day in the app's own order (lib/agendaOrder): an arriving flight sits at its landing, not its push-back.
    const timed = cards.filter((c) => c.day_id === day.id && c.start_time).sort(agendaOrder);
    const at = (x: Card) => toM(cardTimes(x).start ?? x.start_time!);
    timed.forEach((c, i) => {
      if (c.end_time || c.place?.sub_type === 'hotel' || (c.details as { airline?: unknown } | null)?.airline) return;
      const start = toM(c.start_time!);
      const next = timed.slice(i + 1).find((x) => at(x) > start && x.place?.sub_type !== 'port');
      const end = Math.min(start + lengthOf(c), next ? at(next) : 24 * 60 - 1, 24 * 60 - 1);
      if (end > start) c.end_time = hhmm(end);
    });
  }

  // Each flight carries a traveller per person with their own seat and boarding pass
  // (lib/flights/travellers). The passes are pictures in public/landing, served by the demo stub.
  const people = input.travellers.map((p, i) => ({ id: `${input.prefix}-person-${i + 1}`, trip_id: input.id, name: p.name, birthdate: p.birthdate, notes: null, position: i, created_at: '2026-09-01T00:00:00Z' }));
  for (const c of cards) {
    const d = c.details as Record<string, unknown> | null;
    if (!d?.airline) continue;
    const set = input.passSet(d);
    // A flight with `who` carries only those travellers (the friends flying in from three cities).
    const who = Array.isArray(d.who) ? (d.who as number[]) : null;
    delete d.who;
    const onBoard = who ? who.map((i) => input.travellers[i]) : input.travellers;
    d.seat = onBoard[0].seat;
    d.travellers = onBoard.map((p, i) => ({
      name: p.name,
      ...(i > 0 ? { seat: p.seat, confirmation: d.confirmation ?? null, notes: null } : {}),
      boarding_pass: { path: `demo-pass/${set}-${i + 1}.png`, name: `Boarding pass, ${p.name.split(' ')[0]}.png`, type: 'image/png' },
    }));
  }

  return {
    trip, days, cards,
    saved: all.filter((c) => !c.day_id),
    places: Array.from(places.values()) as unknown as Record<string, unknown>[],
    people,
    route: (from, to) => (routes as Record<string, unknown>)[estimateKey(from, to)],
  };
}
