import { describe, expect, it } from 'vitest';
import { PARIS_CARDS, PARIS_DAYS, PARIS_PLACES, PARIS_SAVED, PARIS_TRIP } from './parisFixtures';

// The landing page's clickable sample (30 Nov 2026). Brennan walked it and found: travel cards
// without when-to-leave, rows at the same time, cards opening with no photo, notes saying
// "Made up for this example". These read the demo's data the way he reads the screen.
const min = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

describe('Paris demo data', () => {
  it('is the 8-day Paris and Normandy example with journey notes', () => {
    expect(PARIS_TRIP.title).toBe('Paris and Normandy');
    expect(PARIS_DAYS).toHaveLength(8);
    expect(PARIS_TRIP.notes).toMatch(/Packing/);
    expect(PARIS_SAVED.length).toBeGreaterThan(10);
  });

  it('gives every travel leg a chosen way with its legs, so the card says when to leave', () => {
    const legs = PARIS_CARDS.filter((c) => (c.details as { from?: unknown } | null)?.from);
    expect(legs.length).toBeGreaterThanOrEqual(9);
    for (const c of legs) {
      const d = c.details as { way?: string; estimate?: { ways?: unknown[] } };
      expect(d.estimate?.ways?.length, c.place?.title ?? c.id).toBeGreaterThan(0);
      expect(d.way, c.place?.title ?? c.id).toBeTruthy();
      expect(c.end_time, c.place?.title ?? c.id).toBeTruthy();
    }
  });

  it('never puts two timed rows of a day at the same time or overlapping', () => {
    for (const day of PARIS_DAYS) {
      // An overnight flight ends the next morning, and a stay's start is its check-in: neither is a block of the day.
      const timed = PARIS_CARDS.filter((c) => c.day_id === day.id && c.start_time)
        .map((c) => ({ title: (c.details as { title?: string } | null)?.title ?? c.place?.title ?? c.id, s: min(c.start_time!), e: c.end_time && min(c.end_time) > min(c.start_time!) ? min(c.end_time) : min(c.start_time!) + 1 }))
        .sort((a, b) => a.s - b.s);
      for (let i = 1; i < timed.length; i++) {
        expect(timed[i].s, `${day.date}: ${timed[i - 1].title} → ${timed[i].title}`).toBeGreaterThanOrEqual(timed[i - 1].e);
        expect(timed[i].s, `${day.date}: ${timed[i].title} starts with ${timed[i - 1].title}`).not.toBe(timed[i - 1].s);
      }
    }
  });

  it('gives both flights a boarding pass and a seat for each of the four travellers', () => {
    const flights = PARIS_CARDS.filter((c) => (c.details as { airline?: string } | null)?.airline);
    expect(flights).toHaveLength(2);
    for (const f of flights) {
      const t = (f.details as { travellers?: { boarding_pass?: { path: string } }[] }).travellers ?? [];
      expect(t).toHaveLength(4);
      expect(t.every((p) => p.boarding_pass?.path.startsWith('demo-pass/'))).toBe(true);
    }
  });

  it('says nothing about being made up', () => {
    const text = JSON.stringify([PARIS_CARDS, PARIS_SAVED, PARIS_TRIP]);
    expect(text).not.toMatch(/made up/i);
  });

  it('has a photo for every place on a day', () => {
    const missing = PARIS_CARDS.filter((c) => c.place?.google_place_id)
      .filter((c) => !(PARIS_PLACES.find((p) => p.id === c.place_id) as { photo_cache?: Record<string, unknown> } | undefined)?.photo_cache?.['0'])
      .map((c) => c.place!.title);
    expect(missing).toEqual([]);
  });
});
