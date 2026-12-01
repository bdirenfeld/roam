// The example trips' photos (1 Dec 2026): /api/places/photo?place_id=demo-p-<google id> is rewritten here
// (middleware). Each place's own Google photos, fetched live and never stored, so the galleries swipe
// like the real app's. Only places in the example snapshots and only their first few photos are served,
// and the browser and CDN keep the answer a day, so a visitor can't run up the Google bill.
import { NextRequest } from 'next/server';
import paris from '@/lib/sampleTrip/places.json';
import italy from '../italy/places.json';
import cruise from '../cruise/places.json';
import japan from '../japan/places.json';
import { DEMO_GALLERY } from '../gallery';

export const dynamic = 'force-dynamic';

type Snap = { google_place_id: string; details?: { photos?: { photo_reference?: string }[] } };
const REFS = new Map<string, string[]>();
for (const p of [...(paris as unknown as Snap[]), ...(italy as unknown as Snap[]), ...(cruise as unknown as Snap[]), ...(japan as unknown as Snap[])]) {
  const refs = (p.details?.photos ?? []).map((x) => x.photo_reference).filter((r): r is string => !!r).slice(0, DEMO_GALLERY);
  if (refs.length) REFS.set(`demo-p-${p.google_place_id}`, refs);
}

const DAY = 'public, max-age=86400, s-maxage=86400';
const none = () => new Response(null, { status: 204, headers: { 'Cache-Control': DAY } });

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get('place_id') ?? '';
  const index = Number.parseInt(req.nextUrl.searchParams.get('index') ?? '0', 10);
  const key = process.env.GOOGLE_PLACES_API_KEY;
  const known = REFS.get(id);
  if (!known || !key || !Number.isInteger(index) || index < 0 || index >= known.length) return none();
  const width = req.nextUrl.searchParams.get('size') === 'thumb' ? '320' : '800';
  // The snapshot's reference first; Google retires references after a while, so on a miss ask
  // for the place's current ones once (kept for this server's life) and try again.
  const first = await imageAt(FRESH.get(id)?.[index] ?? known[index], width, key);
  if (first) return found(first);
  const fresh = await freshRefs(id.slice('demo-p-'.length), key);
  if (fresh.length) FRESH.set(id, fresh);
  const second = fresh[index] ? await imageAt(fresh[index], width, key) : null;
  return second ? found(second) : none();
}

const FRESH = new Map<string, string[]>();
const found = (location: string) => new Response(null, { status: 302, headers: { Location: location, 'Cache-Control': DAY } });

/** Google answers a photo request with a redirect to the image itself; pass that on, never the key. */
async function imageAt(ref: string, width: string, key: string): Promise<string | null> {
  const u = new URL('https://maps.googleapis.com/maps/api/place/photo');
  u.searchParams.set('maxwidth', width);
  u.searchParams.set('photo_reference', ref);
  u.searchParams.set('key', key);
  try {
    const r = await fetch(u, { redirect: 'manual', cache: 'no-store' });
    return r.status >= 300 && r.status < 400 ? r.headers.get('location') : null;
  } catch { return null; }
}

async function freshRefs(googlePlaceId: string, key: string): Promise<string[]> {
  const u = new URL('https://maps.googleapis.com/maps/api/place/details/json');
  u.searchParams.set('place_id', googlePlaceId);
  u.searchParams.set('fields', 'photos');
  u.searchParams.set('key', key);
  try {
    const j = await (await fetch(u, { cache: 'no-store' })).json();
    return ((j.result?.photos ?? []) as { photo_reference?: string }[]).map((p) => p.photo_reference).filter((r): r is string => !!r).slice(0, DEMO_GALLERY);
  } catch { return []; }
}
