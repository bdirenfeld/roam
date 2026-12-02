/**
 * Boarding passes and booking files on the phone (2 Dec 2026, offline).
 *
 * The saved days (lib/offline/saveDays) open with no signal, but every file
 * lives in the PRIVATE card-attachments bucket and opens through a signed link
 * made on the spot — no signal, no link, so the boarding pass at the gate said
 * "Opening…" forever. Now, when an upcoming journey's day opens online, the page
 * copies each of the journey's files into Cache Storage under a stable key
 * (`/__roam/file/<path>`, never a real address), plus one list of the journey's
 * attachment rows (`/__roam/file-index/<trip>`) so the card's Files and the
 * Bookings sheet can list them offline. Readers ask for the signed link first
 * and fall back to the saved copy (offline first when the browser says offline).
 *
 * The cache is "roam-files-v1"; public/sw.js keeps every "roam-files" cache when
 * it clears old versions. Files over MAX_FILE_BYTES are left out.
 */

import type { BoardingPass } from "@/lib/flights/travellers";
import { travellersOf } from "@/lib/flights/travellers";

export const FILE_CACHE = "roam-files-v1";
export const MAX_FILE_BYTES = 15 * 1024 * 1024;
/** At most once per half hour per journey on this device. */
export const SAVE_FILES_EVERY_MS = 30 * 60 * 1000;

export const fileKey = (path: string) => `/__roam/file/${encodeURIComponent(path)}`;
export const indexKey = (tripId: string) => `/__roam/file-index/${encodeURIComponent(tripId)}`;
export const savedFilesKey = (tripId: string) => `roam_files_saved_${tripId}`;

/** What a cache needs to offer here (window.caches' Cache, or a test's Map). */
export interface FileStore {
  match(key: string): Promise<Response | undefined>;
  put(key: string, res: Response): Promise<void>;
}

/** An attachment row as the Bookings sheet selects it. */
export interface IndexedAttachment {
  id: string;
  card_id: string | null;
  file_name: string;
  file_type: string | null;
  file_url: string | null;
  file_path: string | null;
  created_at: string;
  [k: string]: unknown;
}

/** The storage path of a row: file_path, or the tail of an old public URL. */
export function pathOf(r: { file_path: string | null; file_url: string | null }): string {
  if (r.file_path) return r.file_path;
  const tail = r.file_url?.split("/card-attachments/")[1];
  if (!tail) return "";
  try { return decodeURIComponent(tail); } catch { return tail; }
}

/** Every boarding pass on the journey's flight cards, for everyone on them. */
export function passesOf(cards: { details: unknown }[]): BoardingPass[] {
  const out: BoardingPass[] = [];
  for (const c of cards) {
    for (const t of travellersOf((c.details ?? null) as Record<string, unknown> | null)) {
      if (t.boarding_pass?.path) out.push(t.boarding_pass);
    }
  }
  return out;
}

/** The paths to keep: passes and attachments, each once, empties dropped. */
export function pathsToSave(passes: BoardingPass[], rows: IndexedAttachment[]): string[] {
  const seen = new Set<string>();
  for (const p of [...passes.map((b) => b.path), ...rows.map(pathOf)]) if (p) seen.add(p);
  return Array.from(seen);
}

/** Half an hour since this device last saved the journey's files (or never, or a clock gone back). */
export function dueToSave(lastSaved: number | null, now: number): boolean {
  return lastSaved === null || now < lastSaved || now - lastSaved >= SAVE_FILES_EVERY_MS;
}

/**
 * Copy the files not yet kept. `sign` turns paths into signed links (one call);
 * a file that fails, has no link or is too big is skipped, never fatal.
 */
export async function saveFiles(
  store: FileStore,
  paths: string[],
  sign: (paths: string[]) => Promise<Map<string, string>>,
  fetcher: (url: string) => Promise<Response>,
): Promise<{ saved: number; skipped: number }> {
  const missing: string[] = [];
  for (const p of paths) if (!(await store.match(fileKey(p)))) missing.push(p);
  if (!missing.length) return { saved: 0, skipped: 0 };
  let urls: Map<string, string>;
  try { urls = await sign(missing); } catch { return { saved: 0, skipped: missing.length }; }
  let saved = 0, skipped = 0;
  for (const p of missing) {
    const url = urls.get(p);
    if (!url) { skipped++; continue; }
    try {
      const res = await fetcher(url);
      if (!res.ok) { skipped++; continue; }
      const blob = await res.blob();
      if (blob.size === 0 || blob.size > MAX_FILE_BYTES) { skipped++; continue; }
      const type = blob.type || res.headers.get("Content-Type") || "application/octet-stream";
      await store.put(fileKey(p), new Response(blob, { headers: { "Content-Type": type } }));
      saved++;
    } catch {
      skipped++;
    }
  }
  return { saved, skipped };
}

export async function saveIndex(store: FileStore, tripId: string, rows: IndexedAttachment[]): Promise<void> {
  await store.put(indexKey(tripId), new Response(JSON.stringify(rows), { headers: { "Content-Type": "application/json" } }));
}

/** The journey's saved attachment rows, or [] when none were saved. */
export async function readIndex(store: FileStore, tripId: string): Promise<IndexedAttachment[]> {
  try {
    const res = await store.match(indexKey(tripId));
    if (!res) return [];
    const rows = await res.json();
    return Array.isArray(rows) ? (rows as IndexedAttachment[]) : [];
  } catch {
    return [];
  }
}

/** The saved copy of a file, as a Blob, or null. */
export async function readFile(store: FileStore, path: string): Promise<Blob | null> {
  try {
    const res = await store.match(fileKey(path));
    return res ? await res.blob() : null;
  } catch {
    return null;
  }
}

// ── Browser side ───────────────────────────────────────────────────────

/** The real cache, or null where there is none (old browser, private mode, server). */
export async function openFileStore(): Promise<FileStore | null> {
  try {
    if (typeof caches === "undefined") return null;
    const c = await caches.open(FILE_CACHE);
    return { match: (k) => c.match(k), put: (k, r) => c.put(k, r) };
  } catch {
    return null;
  }
}

/** A blob: URL for the saved copy (revoke it when done), or null. */
export async function savedFileUrl(path: string): Promise<string | null> {
  const store = await openFileStore();
  if (!store) return null;
  const blob = await readFile(store, path);
  return blob ? URL.createObjectURL(blob) : null;
}

export const isOffline = () => typeof navigator !== "undefined" && navigator.onLine === false;
