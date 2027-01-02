// What a gallery draws before every photo is bought (1 Jan 2027, the Google bill).
// A place's photos are bought one at a time: the cover when the place is opened,
// the second and third only when someone swipes to them. Pure rules; the hook is
// hooks/usePlacePhotos and the route is api/places/photos.

import { MAX_PHOTOS } from "./photoStore";

/** How many rows at the top of a list may buy their photo; every row under them shows only a copy we hold (his call, 1 Jan 2027: a list of plain tiles looked dead). */
export const LIST_PHOTOS = 3;

/** What /api/places/photos answers: our copies, how many were tried, how many the place has. */
export interface PhotoAnswer { urls: string[]; tried: number; total: number | null }

/** One slide per photo the place has (three at most): our copy's link, or null = not bought yet. */
export function photoSlides(a: PhotoAnswer): (string | null)[] {
  const urls = a.urls.slice(0, MAX_PHOTOS);
  const left = a.total === null ? 0 : Math.max(0, Math.min(a.total, MAX_PHOTOS) - Math.max(a.tried, urls.length));
  return [...urls, ...Array.from({ length: Math.min(left, MAX_PHOTOS - urls.length) }, () => null)];
}

/** How many photos to ask for when slide `i` comes into view; null when it is already ours (or isn't a slide). */
export function askFor(a: PhotoAnswer, i: number): number | null {
  const s = photoSlides(a);
  if (i < 0 || i >= s.length || s[i] !== null) return null;
  return Math.min(MAX_PHOTOS, Math.max(a.tried, a.urls.length) + (i - a.urls.length) + 1);
}
