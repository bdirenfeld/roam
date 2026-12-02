// The example trips' photos (1 Dec 2026): /api/places/photo?place_id=demo-p-<google id> is rewritten here
// (middleware). Each place's own Google photos, so the galleries swipe like the real app's. Only places in
// the example snapshots and only their first DEMO_GALLERY photos are served. Since 1 Dec 2026 they go
// through the shared photo store (lib/places/photoStore): fetched from Google once, ever, then served
// from our storage, however many visitors open the front page.
import { NextRequest } from 'next/server';
import paris from '@/lib/sampleTrip/places.json';
import italy from '../italy/places.json';
import cruise from '../cruise/places.json';
import japan from '../japan/places.json';
import { DEMO_GALLERY } from '../gallery';
import { storedPhotos } from '@/app/api/places/photo/store';

export const dynamic = 'force-dynamic';

type Snap = { google_place_id: string; details?: { photos?: { photo_reference?: string }[] } };
const REFS = new Map<string, string[]>();
for (const p of [...(paris as unknown as Snap[]), ...(italy as unknown as Snap[]), ...(cruise as unknown as Snap[]), ...(japan as unknown as Snap[])]) {
  const refs = (p.details?.photos ?? []).map((x) => x.photo_reference).filter((r): r is string => !!r).slice(0, DEMO_GALLERY);
  if (refs.length) REFS.set(`demo-p-${p.google_place_id}`, refs);
}

const DAY = 'public, max-age=86400, s-maxage=86400';
const YEAR = 'public, max-age=31536000, s-maxage=31536000, immutable';
const none = () => new Response(null, { status: 204, headers: { 'Cache-Control': DAY } });

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get('place_id') ?? '';
  const index = Number.parseInt(req.nextUrl.searchParams.get('index') ?? '0', 10);
  const known = REFS.get(id);
  if (!known || !Number.isInteger(index) || index < 0 || index >= known.length) return none();
  // The snapshot's references are old; the store asks Place Details for current ones if Google refuses them.
  const slots = await storedPhotos(id.slice('demo-p-'.length), { want: index + 1, refs: known }).catch(() => []);
  const slot = slots[index];
  if (!slot) return none();
  const location = req.nextUrl.searchParams.get('size') === 'thumb' ? slot.thumb : slot.url;
  return new Response(null, { status: 302, headers: { Location: location, 'Cache-Control': YEAR } });
}
