// The front page hero rotates through Brennan's own trip photos (3 Dec 2026): a random one each
// visit, never the same one twice in a row. Only his photos, never a face. Files live in
// public/landing at 1600px wide.
export type HeroPhoto = { src: string; alt: string };

export const HERO_PHOTOS: HeroPhoto[] = [
  { src: '/landing/trip-hero.jpg', alt: 'Sunrise above the clouds, Haleakalā, Maui' },
  { src: '/landing/hero-sydney.jpg', alt: 'Sydney Opera House under a blue sky' },
  { src: '/landing/hero-lombok-pool.jpg', alt: 'Infinity pool above the sea, Lombok' },
  { src: '/landing/hero-lombok-beach.jpg', alt: 'A beach deck on the sea, Lombok' },
  { src: '/landing/hero-croatia.jpg', alt: 'Sailboats in a green bay, Croatia' },
  { src: '/landing/hero-maui.jpg', alt: 'Beach and turquoise sea, Maui' },
  { src: '/landing/hero-lake-louise.jpg', alt: 'Lake Louise under the glacier, Banff' },
];

export const HERO_LAST_KEY = 'roam-hero-last';

// Picks an index into a list of `count` photos. `last` is the one shown on the previous visit
// (or null); it is skipped so a reload always changes the picture. `rand` is in [0, 1).
export function pickHero(count: number, last: number | null, rand: number): number {
  if (count <= 0) return -1;
  if (count === 1) return 0;
  const skip = last !== null && last >= 0 && last < count;
  const pool = skip ? count - 1 : count;
  const i = Math.min(pool - 1, Math.floor(rand * pool));
  return skip && i >= last ? i + 1 : i;
}
