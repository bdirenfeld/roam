// ── A place's photos, fetched from Google once and kept (1 Dec 2026) ──────
// The Google bill was almost all Places Photo: 4,543 requests in November
// ($34.83 of $37.87), for about 200 new places. Copies lapsed after 30 days
// and were bought again, the thumbnail and the full image were bought
// separately, and the search, Find, stay and add-a-place screens asked Google
// on every open without keeping anything.
//
// Now every photo of every place goes through here, keyed by Google place id
// so all of Roam shares one copy: a place on two trips, in a search result and
// on the front page's example trips is bought once. At most MAX_PHOTOS per
// place. Each photo is asked for once: a slot Google refused or that failed to
// copy is recorded as null and never asked for again, so the place shows
// without that photo instead of retrying. The thumbnail comes free from the
// same Google answer (its image link takes a size), not from a second request.
//
// Rows live in `google_place_photos` (service role only). The pure rules are
// exported for the tests; the I/O is passed in.

export const MAX_PHOTOS = 3;

/** One stored photo: the full image (800 px) and its thumbnail (320 px). null = tried once, none. */
export type Slot = { url: string; thumb: string } | null;

export interface Stored {
  /** One entry per photo index already tried, in order. */
  slots: Slot[];
  /** How many photos Google has for the place (capped at MAX_PHOTOS), once known. */
  total: number | null;
}

export interface PhotoIO {
  read(gid: string): Promise<Stored | null>;
  /** Take the place's fetch lease; false if another request holds it. */
  claim(gid: string): Promise<boolean>;
  /** Write the result and give the lease back. */
  write(gid: string, s: Stored): Promise<void>;
  release(gid: string): Promise<void>;
  /** Wait for whoever holds the lease, then read. */
  waitFor(gid: string): Promise<Stored | null>;
  /** The place's current photo references from Place Details (free); null when unavailable. */
  details(gid: string): Promise<string[] | null>;
  /** One Places Photo request: Google's image link, and its status. */
  resolve(ref: string): Promise<{ location: string | null; status: number }>;
  /** Copy the image (and its thumbnail) into our bucket; null on failure. */
  copy(gid: string, index: number, location: string): Promise<Slot>;
  /** Daily allowance; false = stop without recording anything. */
  allow(): Promise<boolean>;
}

/** How many photos a request for `want` needs, given what is known. */
export function target(want: number, total: number | null): number {
  return Math.max(0, Math.min(Math.floor(want), MAX_PHOTOS, total ?? MAX_PHOTOS));
}

/** True when nothing more needs fetching for `want` photos. */
export function enough(s: Stored | null, want: number): boolean {
  return (s?.slots.length ?? 0) >= target(want, s?.total ?? null);
}

/** Google refuses a stale reference with 400/403; worth one fresh Place Details. */
export function wentStale(status: number): boolean {
  return status === 400 || status === 403;
}

/**
 * Google's photo answer is an image link whose tail sets the size
 * ("…=s1600-w800"). The same image at 320 px is that link with "=w320": no
 * second Places Photo request. null when the link isn't of that shape.
 */
export function thumbLink(location: string): string | null {
  if (!/^https:\/\/lh\d\.googleusercontent\.com\//.test(location)) return null;
  const m = /=([swh]\d+)(-[swh]\d+)*$/.exec(location);
  return m ? location.slice(0, m.index) + "=w320" : null;
}

const FOREVER = "9999-12-31T00:00:00.000Z";

/**
 * The same photos in the shape `places.photo_cache` has always had ("0", "t0",
 * …, each { url, until }), so the screens that read that column keep working.
 * "warmed" marks a finished gallery so the browser doesn't ask for more.
 */
export function asPhotoCache(s: Stored): Record<string, { url: string; until: string }> {
  const out: Record<string, { url: string; until: string }> = {};
  s.slots.forEach((slot, i) => {
    if (!slot) return;
    out[String(i)] = { url: slot.url, until: FOREVER };
    out[`t${i}`] = { url: slot.thumb, until: FOREVER };
  });
  if (enough(s, MAX_PHOTOS)) out.warmed = { url: "", until: FOREVER };
  return out;
}

const busy = new Map<string, Promise<Slot[]>>();

/**
 * The place's first `want` photos (at most MAX_PHOTOS), from our copies; any
 * not yet tried are fetched from Google now, once. `refs` are references the
 * caller already holds (from a search answer or the place row); `refsComplete`
 * says they are all of the place's photos. Returns one slot per index tried.
 */
export function placePhotos(
  gid: string,
  opts: { want: number; refs?: (string | null | undefined)[]; refsComplete?: boolean },
  io: PhotoIO,
): Promise<Slot[]> {
  const key = `${gid}:${target(opts.want, null)}`;
  const running = busy.get(key);
  if (running) return running;
  const job = fetchOnce(gid, opts, io);
  busy.set(key, job);
  job.finally(() => busy.delete(key)).catch(() => {});
  return job;
}

async function fetchOnce(
  gid: string,
  opts: { want: number; refs?: (string | null | undefined)[]; refsComplete?: boolean },
  io: PhotoIO,
): Promise<Slot[]> {
  const given = (opts.refs ?? []).filter((r): r is string => !!r);
  const first = await io.read(gid);
  if (enough(first, opts.want)) return first?.slots ?? [];
  if (!(await io.claim(gid))) return (await io.waitFor(gid))?.slots ?? [];

  let wrote = false;
  try {
    // Re-read under the lease: another request may have just finished.
    const now = (await io.read(gid)) ?? { slots: [], total: null };
    const slots = [...now.slots];
    let total = now.total ?? (opts.refsComplete ? Math.min(given.length, MAX_PHOTOS) : null);
    let refs = given;
    let fresh = false;
    const refresh = async () => {
      fresh = true;
      const r = await io.details(gid);
      if (r) { refs = r; total = Math.min(r.length, MAX_PHOTOS); }
      return r;
    };

    while (slots.length < target(opts.want, total)) {
      const i = slots.length;
      if (!refs[i] && !fresh && !(await refresh())) break; // Google unavailable: nothing recorded, ask another day
      if (!refs[i]) break; // the place has fewer photos (total now says so)
      if (!(await io.allow())) break; // over today's allowance: nothing recorded
      let got = await io.resolve(refs[i]);
      if (!got.location && wentStale(got.status) && !fresh) {
        await refresh();
        if (refs[i] && (await io.allow())) got = await io.resolve(refs[i]);
      }
      slots.push(got.location ? await io.copy(gid, i, got.location) : null);
    }
    const out: Stored = { slots, total };
    await io.write(gid, out);
    wrote = true;
    return slots;
  } finally {
    if (!wrote) await io.release(gid);
  }
}
