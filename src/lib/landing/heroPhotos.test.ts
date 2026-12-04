import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { HERO_PHOTOS, pickHero } from './heroPhotos';

describe('pickHero', () => {
  it('never repeats the last photo, and can reach every other one', () => {
    for (let last = 0; last < 7; last++) {
      const seen = new Set<number>();
      for (let r = 0; r < 1; r += 0.01) seen.add(pickHero(7, last, r));
      expect(seen.has(last)).toBe(false);
      expect(seen.size).toBe(6);
    }
  });
  it('reaches all photos on a first visit', () => {
    const seen = new Set<number>();
    for (let r = 0; r < 1; r += 0.01) seen.add(pickHero(7, null, r));
    expect(seen.size).toBe(7);
  });
  it('stays in range at the edges and with odd input', () => {
    expect(pickHero(7, null, 0.999999)).toBe(6);
    expect(pickHero(7, 6, 0.999999)).toBe(5);
    expect(pickHero(7, 99, 0.5)).toBeLessThan(7);
    expect(pickHero(1, 0, 0.5)).toBe(0);
    expect(pickHero(0, null, 0.5)).toBe(-1);
  });
});

describe('HERO_PHOTOS', () => {
  it('every photo exists in public/ and is small enough to ship', () => {
    for (const p of HERO_PHOTOS) {
      const file = path.join(process.cwd(), 'public', p.src);
      expect(existsSync(file), p.src).toBe(true);
      expect(statSync(file).size, p.src).toBeLessThan(500 * 1024);
      expect(p.alt.length).toBeGreaterThan(0);
    }
  });
  it('the CSS no longer hard-codes one hero photo', () => {
    const css = readFileSync(path.join(process.cwd(), 'src/components/landing/roamLanding.css'), 'utf8');
    expect(css).not.toMatch(/\.rl-hero-img[^}]*url\(/);
  });
});
