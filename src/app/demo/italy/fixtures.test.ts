import { describe, expect, it } from 'vitest';
import { ITALY_CARDS, ITALY_DAYS, ITALY_PLACES, ITALY_SAVED, ITALY_TRIP, italyDeadlines } from './fixtures';
import { PARIS_CARDS, PARIS_DAYS } from '../parisFixtures';

// The front page's second example (1 Dec 2026): read the way a visitor reads the screen,
// the same checks the Paris example passes.
const min = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const title = (c: (typeof ITALY_CARDS)[number]) => (c.details as { title?: string } | null)?.title ?? c.place?.title ?? c.id;

describe('Italy demo data', () => {
  it('is eleven days for seven, with journey notes and saved ideas', () => {
    expect(ITALY_TRIP.title).toMatch(/Tuscany and Rome/);
    expect(ITALY_DAYS).toHaveLength(11);
    expect(ITALY_TRIP.party_size).toBe(7);
    expect(ITALY_TRIP.notes).toMatch(/Packing/);
    expect(ITALY_SAVED.length).toBeGreaterThan(10);
  });

  it('runs Friday to Monday, so nothing lands on a closed day', () => {
    const wd = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay();
    expect(wd(ITALY_DAYS[0].date)).toBe(5);
    expect(wd(ITALY_DAYS[10].date)).toBe(1);
  });

  it('gives every travel leg a chosen way, so the card says when to leave', () => {
    const legs = ITALY_CARDS.filter((c) => (c.details as { from?: unknown } | null)?.from);
    expect(legs.length).toBeGreaterThanOrEqual(11);
    for (const c of legs) {
      const d = c.details as { way?: string; estimate?: { ways?: unknown[] } };
      expect(d.estimate?.ways?.length, title(c)).toBeGreaterThan(0);
      expect(d.way, title(c)).toBeTruthy();
      expect(c.end_time, title(c)).toBeTruthy();
    }
  });

  it('never puts two timed rows of a day at the same time or overlapping', () => {
    for (const day of ITALY_DAYS) {
      const timed = ITALY_CARDS.filter((c) => c.day_id === day.id && c.start_time)
        .map((c) => ({ t: title(c), s: min(c.start_time!), e: c.end_time && min(c.end_time) > min(c.start_time!) ? min(c.end_time) : min(c.start_time!) + 1 }))
        .sort((a, b) => a.s - b.s);
      for (let i = 1; i < timed.length; i++) {
        expect(timed[i].s, `${day.date}: ${timed[i - 1].t} → ${timed[i].t}`).toBeGreaterThanOrEqual(timed[i - 1].e);
      }
    }
  });

  it('gives all three flights a boarding pass and a seat for each of the seven', () => {
    const flights = ITALY_CARDS.filter((c) => (c.details as { airline?: string } | null)?.airline);
    expect(flights).toHaveLength(3);
    for (const f of flights) {
      const t = (f.details as { travellers?: { boarding_pass?: { path: string } }[] }).travellers ?? [];
      expect(t).toHaveLength(7);
      expect(t.every((p) => p.boarding_pass?.path.startsWith('demo-pass/italy-'))).toBe(true);
    }
  });

  it('has several photos for every place on a day, served by the demo photo route', () => {
    const thin = ITALY_CARDS.filter((c) => c.place?.google_place_id).filter((c) => {
      const p = ITALY_PLACES.find((x) => x.id === c.place_id) as { photo_count?: number; photo_cache?: Record<string, { url: string }> } | undefined;
      return !p || (p.photo_count ?? 0) < 3 || !p.photo_cache?.['0']?.url.startsWith('/api/places/photo?place_id=demo-p-');
    }).map(title);
    expect(thin).toEqual([]);
  });

  it('sits beside Paris in one set of tables without an id in common', () => {
    const ids = (rows: { id: string }[]) => new Set(rows.map((r) => r.id));
    const paris = ids([...PARIS_DAYS, ...PARIS_CARDS]);
    expect([...ITALY_DAYS, ...ITALY_CARDS].filter((r) => paris.has(r.id))).toEqual([]);
    expect(italyDeadlines().every((d) => d.card_id)).toBe(true);
  });

  it('says nothing about being made up', () => {
    expect(JSON.stringify([ITALY_CARDS, ITALY_SAVED, ITALY_TRIP])).not.toMatch(/made up/i);
  });
});
