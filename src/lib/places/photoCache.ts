// ── Cached place photos ───────────────────────────────────────────────────
// Reading a place's stored copies out of `places.photo_cache`. The copies are
// made by the photo store (lib/places/photoStore, app/api/places/photo/store):
// since 1 Dec 2026 each photo is fetched from Google once and kept, at most
// three per place. Older entries carry a 30-day `until` from when copies
// lapsed; the store holds the same images for those places.
//
// The pure rules (keys, expiry) live in photoWarm.ts so the gallery can read
// the same column in the browser.

import { liveCachedUrl, photoCacheKey, type CachedPhoto, type PhotoCache, type PhotoSize } from "./photoWarm";

export type { CachedPhoto, PhotoCache, PhotoSize };

/** Google's maxwidth for each size. Only "full" is ever requested; the thumbnail comes from its link. */
export const PHOTO_WIDTH: Record<PhotoSize, string> = { full: "800", thumb: "320" };

/** The cached URL for this index and size, if stored and still live. */
export function cachedPhotoUrl(cache: unknown, index: number, size: PhotoSize = "full"): string | null {
  return liveCachedUrl(cache, photoCacheKey(index, size));
}
