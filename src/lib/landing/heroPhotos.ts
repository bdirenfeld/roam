// The front page hero rotates through Brennan's own trip photos (3 Dec 2026): a random one each
// visit, never the same one twice in a row. Only his photos. He asked for every shortlisted one
// (3 Dec 2026), including Marrakech, which has a crowd in it. Files live in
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
  { src: '/landing/hero-singapore.jpg', alt: 'Marina Bay Sands across the water, Singapore' },
  { src: '/landing/hero-iguazu.jpg', alt: 'Iguazú Falls through the rainforest, Argentina' },
  { src: '/landing/hero-sahara-dunes.jpg', alt: 'Orange dunes under a blue sky, Sahara, Morocco' },
  { src: '/landing/hero-rome.jpg', alt: 'The temple on the lake, Villa Borghese, Rome' },
  { src: '/landing/hero-seville.jpg', alt: 'A courtyard garden in the Alcázar, Seville' },
  { src: '/landing/hero-gili.jpg', alt: 'Turquoise water off a white beach, Gili Islands' },
  { src: '/landing/hero-singapore-sunset.jpg', alt: 'The skyline at sunset, Singapore' },
  { src: '/landing/hero-marrakech.jpg', alt: 'Jemaa el-Fna square at dusk, Marrakech' },
  { src: '/landing/hero-kyoto-pavilion.jpg', alt: 'The Golden Pavilion across its pond, Kyoto' },
  { src: '/landing/hero-kyoto-garden.jpg', alt: 'The zen rock garden in blossom season, Kyoto' },
  { src: '/landing/hero-montserrat.jpg', alt: 'The mountains of Montserrat, Spain' },
  { src: '/landing/hero-haleakala-crater.jpg', alt: 'Haleakalā crater above the clouds, Maui' },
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
