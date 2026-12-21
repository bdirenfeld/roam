import type { SavedCopy } from "./tripCopy";
import type { Journeys } from "./journeys";

/**
 * Where a trip's copy waits between visits (20 Dec 2026, phone-first): the
 * phone's own database, one entry per person and trip. Everything here is best
 * effort. A phone that refuses storage simply asks the server, as before.
 *
 * Not localStorage: that is 5 MB shared with the queue of unsent edits, and a
 * full trip could crowd those out.
 */
const DB = "roam-trips";
const STORE = "copies";
/** The list of journeys, one entry per person (step 2). */
const LISTS = "lists";
/** Older trips are dropped past this many, so the phone never fills up. */
export const KEEP = 12;

interface Entry { key: string; user: string; savedAt: number; copy: SavedCopy }

const done = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

async function open(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return null;
  const req = indexedDB.open(DB, 2);
  req.onupgradeneeded = () => {
    const db = req.result;
    if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "key" });
    if (!db.objectStoreNames.contains(LISTS)) db.createObjectStore(LISTS, { keyPath: "user" });
  };
  const db = await done(req);
  // A newer version of the app in another tab may need to change the store.
  db.onversionchange = () => db.close();
  return db;
}

async function using<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => Promise<T>, store = STORE): Promise<T | null> {
  let db: IDBDatabase | null = null;
  try {
    db = await open();
    return db ? await work(db.transaction(store, mode).objectStore(store)) : null;
  } catch {
    return null;
  } finally {
    db?.close();
  }
}

export async function readCopy(user: string, tripId: string): Promise<SavedCopy | null> {
  const e = await using("readonly", (s) => done(s.get(`${user}:${tripId}`) as IDBRequest<Entry | undefined>));
  return e?.copy ?? null;
}

/** Every trip this person has kept here, for the first tap after opening the app. */
export async function readAllCopies(user: string): Promise<SavedCopy[]> {
  const all = await using("readonly", (s) => done(s.getAll() as IDBRequest<Entry[]>));
  return (all ?? []).filter((e) => e.user === user).map((e) => e.copy);
}

export async function saveCopy(user: string, tripId: string, copy: SavedCopy): Promise<void> {
  await using("readwrite", async (s) => {
    const all = await done(s.getAll() as IDBRequest<Entry[]>);
    for (const k of toDrop(all, user, `${user}:${tripId}`)) s.delete(k);
    await done(s.put({ key: `${user}:${tripId}`, user, savedAt: Date.now(), copy } satisfies Entry));
  });
}

/** Another person's trips, and the oldest of this person's past the limit. */
export function toDrop(all: { key: string; user: string; savedAt: number }[], user: string, saving: string): string[] {
  const others = all.filter((e) => e.user !== user).map((e) => e.key);
  const mine = all.filter((e) => e.user === user && e.key !== saving).sort((a, b) => b.savedAt - a.savedAt);
  return [...others, ...mine.slice(KEEP - 1).map((e) => e.key)];
}

export async function forgetCopy(user: string, tripId: string): Promise<void> {
  await using("readwrite", (s) => done(s.delete(`${user}:${tripId}`)));
}

/** Signing out takes the trips off the phone. */
export async function forgetAllCopies(): Promise<void> {
  await using("readwrite", (s) => done(s.clear()));
  await using("readwrite", (s) => done(s.clear()), LISTS);
}

export interface SavedList { data: Journeys; at: number }
export async function readList(user: string): Promise<SavedList | null> {
  const e = await using("readonly", (s) => done(s.get(user) as IDBRequest<{ list: SavedList } | undefined>), LISTS);
  return e?.list ?? null;
}
export async function saveList(user: string, list: SavedList): Promise<void> {
  await using("readwrite", async (s) => { await done(s.clear()); await done(s.put({ user, list })); }, LISTS);
}
