import { describe, expect, it } from 'vitest';
import type { Card, Day } from '@/types/database';
import { CRUISE_CARDS, CRUISE_DAYS, CRUISE_PLACES, CRUISE_SAVED, CRUISE_TRIP } from './cruise/fixtures';
import { JAPAN_CARDS, JAPAN_DAYS, JAPAN_PLACES, JAPAN_SAVED, JAPAN_TRIP } from './japan/fixtures';
import { ITALY_CARDS, ITALY_DAYS } from './italy/fixtures';
import { PARIS_CARDS, PARIS_DAYS } from './parisFixtures';
import { cruiseDayIds } from '@/lib/plan/cruiseDays';
import { CRUISE_PEOPLE } from './cruise/fixtures';
import { JAPAN_PEOPLE } from './japan/fixtures';
import { ITALY_PEOPLE, ITALY_PLACES, ITALY_SAVED } from './italy/fixtures';
import { PARIS_PEOPLE, PARIS_PLACES, PARIS_SAVED } from './parisFixtures';

// The cruise and the bachelor trip (1 Dec 2026), read the way a visitor reads them: the same checks
// Paris and Italy pass, plus what each is there to show.
const min = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const title = (c: Card) => (c.details as { title?: string } | null)?.title ?? c.place?.title ?? c.id;

function common(name: string, cards: Card[], days: Day[], places: Record<string, unknown>[]) {
  it(`${name}: every travel leg has a chosen way, so the card says when to leave`, () => {
    for (const c of cards.filter((x) => (x.details as { from?: unknown } | null)?.from)) {
      const d = c.details as { way?: string; estimate?: { ways?: unknown[] } };
      expect(d.estimate?.ways?.length, title(c)).toBeGreaterThan(0);
      expect(d.way, title(c)).toBeTruthy();
    }
  });
  it(`${name}: no two timed rows of a day overlap (a port's hours ashore hold the day's plans; flights carry different people)`, () => {
    for (const day of days) {
      const timed = cards.filter((c) => c.day_id === day.id && c.start_time && c.place?.sub_type !== 'port' && !(c.details as { airline?: string } | null)?.airline)
        .map((c) => ({ t: title(c), s: min(c.start_time!), e: c.end_time && min(c.end_time) > min(c.start_time!) ? min(c.end_time) : min(c.start_time!) + 1 }))
        .sort((a, b) => a.s - b.s);
      for (let i = 1; i < timed.length; i++) expect(timed[i].s, `${day.date}: ${timed[i - 1].t} → ${timed[i].t}`).toBeGreaterThanOrEqual(timed[i - 1].e);
    }
  });
  it(`${name}: photos for the places on its days`, () => {
    const thin = cards.filter((c) => c.place?.google_place_id && c.place.sub_type !== 'port')
      .filter((c) => ((places.find((p) => p.id === c.place_id) as { photo_count?: number } | undefined)?.photo_count ?? 0) < 3).map(title);
    expect(thin).toEqual([]);
  });
}

describe('Mediterranean cruise', () => {
  common('cruise', CRUISE_CARDS, CRUISE_DAYS, CRUISE_PLACES);
  it('flies into Barcelona and home from Milan, with six ports and a day at sea between', () => {
    expect(CRUISE_TRIP.cruise).toBe(true);
    expect(CRUISE_DAYS).toHaveLength(13);
    const flights = CRUISE_CARDS.filter((c) => (c.details as { airline?: string } | null)?.airline).map((c) => (c.details as { origin_airport: string }).origin_airport);
    expect(flights).toEqual(['Toronto Pearson (YYZ)', 'Milan Malpensa (MXP)']);
    expect(CRUISE_CARDS.filter((c) => c.place?.sub_type === 'port').map((c) => c.place!.title)).toEqual(['Marseille', 'Villefranche-sur-Mer', 'La Spezia', 'Naples', 'Kotor', 'Split']);
    expect(CRUISE_SAVED.length).toBeGreaterThan(5);
  });
  it('is on the ship from boarding in Barcelona to getting off in Venice, and not after', () => {
    const on = cruiseDayIds(CRUISE_DAYS, CRUISE_CARDS);
    const dayOf = (t: RegExp) => CRUISE_CARDS.find((c) => t.test(title(c)))!.day_id!;
    const idx = (id: string) => CRUISE_DAYS.findIndex((d) => d.id === id);
    expect(Array.from(on).map(idx).sort((a, b) => a - b)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(idx(dayOf(/^Board/))).toBe(2);
    expect(idx(dayOf(/^Disembark/))).toBe(10);
  });
});

describe('Bachelor trip, Japan', () => {
  common('japan', JAPAN_CARDS, JAPAN_DAYS, JAPAN_PLACES);
  it('flies eight friends in from three cities, each flight carrying only its people', () => {
    expect(JAPAN_TRIP.party_size).toBe(8);
    const flights = JAPAN_CARDS.filter((c) => (c.details as { airline?: string } | null)?.airline);
    expect(flights).toHaveLength(6);
    const counts = flights.map((f) => ((f.details as { travellers?: unknown[] }).travellers ?? []).length);
    expect(counts).toEqual([2, 4, 2, 2, 4, 2]);
    expect(counts.slice(0, 3).reduce((a, b) => a + b)).toBe(8);
    expect(flights.every((f) => !('who' in (f.details as object)))).toBe(true);
    expect(JAPAN_SAVED.length).toBeGreaterThan(5);
  });
  it('takes the bullet train with its line named, as a hand-written way', () => {
    const shinkansen = JAPAN_CARDS.find((c) => /Kyoto Station/.test(String((c.details as { title?: string }).title)) && (c.details as { from?: { title?: string } }).from?.title === 'Tokyo Station')!;
    const legs = (shinkansen.details as { legs?: { line?: string }[]; way?: string });
    expect(legs.way).toBe('transit');
    expect(JSON.stringify((shinkansen.details as { estimate: unknown }).estimate)).toMatch(/Nozomi/);
  });
});

describe('four examples in one set of tables', () => {
  // The demo keeps these in sessionStorage (about 5 MB a site): too big and the second trip a visitor
  // opened crashed (1 Dec 2026). Stored as DemoClient stores them: cards without their place.
  it('fit comfortably in sessionStorage', () => {
    const cards = [...PARIS_CARDS, ...PARIS_SAVED, ...ITALY_CARDS, ...ITALY_SAVED, ...CRUISE_CARDS, ...CRUISE_SAVED, ...JAPAN_CARDS, ...JAPAN_SAVED].map((c) => ({ ...c, place: undefined }));
    const tables = { days: [...PARIS_DAYS, ...ITALY_DAYS, ...CRUISE_DAYS, ...JAPAN_DAYS], cards, places: [...PARIS_PLACES, ...ITALY_PLACES, ...CRUISE_PLACES, ...JAPAN_PLACES], people: [...PARIS_PEOPLE, ...ITALY_PEOPLE, ...CRUISE_PEOPLE, ...JAPAN_PEOPLE] };
    const chars = JSON.stringify(tables).length;
    console.log('demo tables', Math.round(chars / 1024), 'KB');
    // UTF-16: two bytes a character, against a 5 MB budget.
    expect(chars * 2).toBeLessThan(2.5 * 1024 * 1024);
  });
  it('share no day or card id', () => {
    const all = [...PARIS_DAYS, ...PARIS_CARDS, ...ITALY_DAYS, ...ITALY_CARDS, ...CRUISE_DAYS, ...CRUISE_CARDS, ...JAPAN_DAYS, ...JAPAN_CARDS].map((r) => r.id);
    expect(new Set(all).size).toBe(all.length);
  });
  it('say nothing about being made up', () => {
    expect(JSON.stringify([CRUISE_CARDS, CRUISE_SAVED, JAPAN_CARDS, JAPAN_SAVED])).not.toMatch(/made up/i);
  });
});
