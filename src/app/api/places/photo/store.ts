// The server side of lib/places/photoStore: the `google_place_photos` table,
// the `place-photos` bucket and Google. Server only (service role).
//
// The service role is the point here (see lib/supabase/admin): the table is
// shared by every user and no policy exposes it. Callers check who is asking
// before they get this far; all a caller can do is have a public place's
// photos copied, at most MAX_PHOTOS, once.

import { createAdminClient } from "@/lib/supabase/admin";
import { asPhotoCache, placePhotos, thumbLink, type PhotoIO, type Slot, type Stored } from "@/lib/places/photoStore";
import { resolvePhotoLocation } from "./google";

const BUCKET = "place-photos";
const MAX_BYTES = 5 * 1024 * 1024;
const LEASE_MS = 30_000;
const GID_RE = /^[A-Za-z0-9_-]{10,400}$/;

/** A Google place id we'd put in a storage path. */
export function goodGid(gid: unknown): gid is string {
  return typeof gid === "string" && GID_RE.test(gid);
}

async function copyToBucket(path: string, source: string): Promise<string | null> {
  try {
    const res = await fetch(source);
    if (!res.ok) return null;
    const type = res.headers.get("content-type") ?? "image/jpeg";
    if (!type.startsWith("image/")) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_BYTES) return null;
    const admin = createAdminClient();
    const { error } = await admin.storage.from(BUCKET).upload(path, bytes, {
      contentType: type, upsert: true, cacheControl: "31536000",
    });
    if (error) { console.error("[Roam] photo copy failed:", error.message); return null; }
    return admin.storage.from(BUCKET).getPublicUrl(path).data?.publicUrl ?? null;
  } catch (e) {
    console.error("[Roam] photo copy failed:", (e as Error).message);
    return null;
  }
}

function toStored(row: { slots?: unknown; total?: unknown } | null): Stored | null {
  if (!row) return null;
  return { slots: Array.isArray(row.slots) ? (row.slots as Slot[]) : [], total: typeof row.total === "number" ? row.total : null };
}

/**
 * Every `places` row for this Google place gets the copies in its
 * `photo_cache`, so the screens that read that column load them directly.
 */
export async function rememberOnPlaces(gid: string, s: Stored): Promise<void> {
  if (!s.slots.some(Boolean)) return;
  const { error } = await createAdminClient().from("places").update({ photo_cache: asPhotoCache(s) }).eq("google_place_id", gid);
  if (error) console.error("[Roam] photo_cache sync failed:", error.message);
}

/** New places whose photos the whole app may buy in a day: at most three photos each, about C$23 (23 Dec 2026). */
export const PLACES_A_DAY = 1000;
let counted = { at: 0, n: 0 };

/**
 * Room left today, whoever is asking. Each person has an allowance, but a thousand people
 * at theirs is a bill nobody agreed to. Over it, places show without a photo until
 * tomorrow (UTC) and nothing is recorded, so they are asked for then. Read once a minute.
 */
export async function roomToday(admin: ReturnType<typeof createAdminClient>, now = Date.now()): Promise<boolean> {
  if (now - counted.at > 60_000) {
    const day = new Date(now).toISOString().slice(0, 10);
    const { count, error } = await admin.from("google_place_photos").select("google_place_id", { count: "exact", head: true }).gte("updated_at", `${day}T00:00:00Z`);
    if (error) { console.error("[Roam] photo ceiling check failed:", error.message); return true; }
    counted = { at: now, n: count ?? 0 };
    if (counted.n >= PLACES_A_DAY) console.error(`[Roam] photo ceiling reached: ${counted.n} places today`);
  }
  return counted.n < PLACES_A_DAY;
}

/** The real I/O. `allow` is the caller's daily allowance check (none for server-side callers). */
export function serverIO(allow: () => Promise<boolean> = async () => true): PhotoIO {
  const admin = createAdminClient();
  const key = process.env.GOOGLE_PLACES_API_KEY ?? "";
  const read = async (gid: string) => {
    const { data } = await admin.from("google_place_photos").select("slots, total").eq("google_place_id", gid).maybeSingle();
    return toStored(data);
  };
  return {
    read,
    async claim(gid) {
      if (!key) return false; // no key: Google is unavailable, nothing to fetch
      await admin.from("google_place_photos").upsert({ google_place_id: gid }, { onConflict: "google_place_id", ignoreDuplicates: true });
      const now = new Date();
      const { data } = await admin.from("google_place_photos")
        .update({ lease_until: new Date(now.getTime() + LEASE_MS).toISOString() })
        .eq("google_place_id", gid)
        .or(`lease_until.is.null,lease_until.lt.${now.toISOString()}`)
        .select("google_place_id");
      return !!data?.length;
    },
    async write(gid, s) {
      const { error } = await admin.from("google_place_photos")
        .update({ slots: s.slots, total: s.total, lease_until: null, updated_at: new Date().toISOString() })
        .eq("google_place_id", gid);
      if (error) console.error("[Roam] photo store write failed:", error.message);
      await rememberOnPlaces(gid, s);
    },
    async release(gid) {
      await admin.from("google_place_photos").update({ lease_until: null }).eq("google_place_id", gid);
    },
    async waitFor(gid) {
      for (let i = 0; i < 20; i++) {
        await new Promise((r) => setTimeout(r, 400));
        const { data } = await admin.from("google_place_photos").select("slots, total, lease_until").eq("google_place_id", gid).maybeSingle();
        if (!data?.lease_until || Date.parse(data.lease_until) < Date.now()) return toStored(data);
      }
      return read(gid);
    },
    async details(gid) {
      if (!key) return null;
      const u = new URL("https://maps.googleapis.com/maps/api/place/details/json");
      u.searchParams.set("place_id", gid);
      u.searchParams.set("fields", "photos");
      u.searchParams.set("key", key);
      try {
        const j = await (await fetch(u, { cache: "no-store" })).json() as { status?: string; result?: { photos?: { photo_reference?: string }[] } };
        if (j.status !== "OK" && j.status !== "ZERO_RESULTS" && j.status !== "NOT_FOUND") return null;
        return (j.result?.photos ?? []).map((p) => p.photo_reference).filter((r): r is string => !!r);
      } catch { return null; }
    },
    resolve: (ref) => resolvePhotoLocation(ref, key, "full"),
    async copy(gid, index, location) {
      const url = await copyToBucket(`g/${gid}/${index}.jpg`, location);
      if (!url) return null;
      const small = thumbLink(location);
      const thumb = small ? await copyToBucket(`g/${gid}/${index}-thumb.jpg`, small) : null;
      return { url, thumb: thumb ?? url };
    },
    allow: async () => (await roomToday(admin)) && (await allow()),
  };
}

/** What we already hold for a place. Never asks Google: this is all a LIST may show (1 Jan 2027, the Google bill). */
export async function keptPhotos(gid: unknown): Promise<Stored | null> {
  if (!goodGid(gid)) return null;
  const { data } = await createAdminClient().from("google_place_photos").select("slots, total").eq("google_place_id", gid).maybeSingle();
  return toStored(data);
}

/** keptPhotos for a whole list in one read: each place's cover thumbnail, where we hold one. */
export async function keptThumbs(gids: unknown[]): Promise<Map<string, string>> {
  const out = new Map<string, string>(), ids = Array.from(new Set(gids.filter(goodGid))).slice(0, 200);
  if (!ids.length) return out;
  const { data } = await createAdminClient().from("google_place_photos").select("google_place_id, slots").in("google_place_id", ids);
  for (const row of (data ?? []) as { google_place_id: string; slots?: unknown }[]) {
    const first = Array.isArray(row.slots) ? (row.slots as Slot[])[0] : null;
    if (first?.thumb) out.set(row.google_place_id, first.thumb);
  }
  return out;
}

/** placePhotos with the real I/O; a bad id gets no photos. */
export function storedPhotos(
  gid: unknown,
  opts: { want: number; refs?: (string | null | undefined)[]; refsComplete?: boolean },
  allow?: () => Promise<boolean>,
): Promise<Slot[]> {
  if (!goodGid(gid)) return Promise.resolve([]);
  return placePhotos(gid, opts, serverIO(allow));
}
