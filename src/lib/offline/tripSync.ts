// The trips on this phone, and the one place that talks to the server about them
// (20 Dec 2026, phone-first step 2; step 1 had this inside the day screen). The
// day, the map, the week and Settings all draw from the same TripCopy, so what is
// changed on one is on the others. Whose version of a stop wins: lib/offline/tripCopy.

import { createClient } from "@/lib/supabase/client";
import { adminTripFromCookies } from "@/lib/adminView";
import { applyOverlayAll, getPending } from "./writeQueue";
import { TripCopy, type SavedCopy, type TripRows } from "./tripCopy";
import { forgetAllCopies, forgetCopy, readAllCopies, readCopy, saveCopy } from "./tripStore";
import { loadTrip } from "./loadTrip";
import { askMark, markOf } from "./tripMark";
import { onWrote } from "./wrote";
import { forgetJourneys } from "./journeys";
import { AI_CACHE_KEY } from "@/lib/connect/ai";
import type { Card } from "@/types/database";

/** A tap or a return to the app asks the server again, at most this often. */
export const FRESH_MS = 15_000;
/** While a trip is on screen: how often to ask whether anyone changed it. */
export const LOOK_MS = 15_000;
const AFTER_WRITE_MS = 600;
/** Never equal to a real mark (those are JSON). */
const HELD = "held";
const SAVE_MS = 500;
/** The database answers with at most this many rows; a longer trip stays with the server. */
const MAX_ROWS = 1000;

/** Stops with an edit still waiting for signal. Read once per answer, not once per stop. */
export function waitingNow() {
  const ids = new Set(getPending().filter((e) => e.table === "cards").map((e) => e.match.id));
  return (id: string) => ids.has(id);
}
/** The server's stops with this phone's unsent edits laid over them, less the ones deleted here. */
function withUnsent(cards: Card[]): Card[] {
  const gone = new Set(getPending().filter((e) => e.table === "cards" && e.operation === "delete").map((e) => e.match.id));
  const laid = applyOverlayAll("cards", cards);
  return gone.size ? laid.filter((c) => !gone.has(c.id)) : laid;
}

/** The admin view (lib/adminView) reads someone else's trip: nothing of it is kept or opened from here. */
export const viewingAsAdmin = () => typeof document !== "undefined" && !!adminTripFromCookies(document.cookie);

export class TripSync {
  readOnly = true;
  settings: unknown = undefined;
  /** Settings' travellers and sharing were asked for since the app was opened. */
  askedSettings = false;
  private busy = false;
  private again = false;
  private mark: string | null = null;
  private saving: ReturnType<typeof setTimeout> | undefined;
  private onGone = new Set<() => void>();

  constructor(readonly copy: TripCopy) {}
  get id() { return this.copy.trip.id; }
  get owner() { return !!me && this.copy.trip.user_id === me; }

  /** Ask the server for the whole trip and take what changed. */
  refresh = async (): Promise<void> => {
    if (navigator.onLine === false) return;
    if (this.busy) { this.again = true; return; }
    this.busy = true;
    try {
      const startedAt = Date.now();
      const db = createClient();
      const [rows, readOnly] = await Promise.all([loadTrip(db, this.id), this.askReadOnly()]);
      if (rows === "gone") {
        syncs.delete(this.id);
        if (me) void forgetCopy(me, this.id);
        this.onGone.forEach((f) => f());
        return;
      }
      if (!rows) return;
      if (readOnly !== null) this.readOnly = readOnly;
      const mark = markOf(rows as unknown as Parameters<typeof markOf>[0]);
      this.copy.merge({ ...rows, cards: withUnsent(rows.cards) }, startedAt, waitingNow());
      // Two people changed the same stop within seconds: this answer was held back for the
      // edit made here, so the next look must ask again or the other's change never shows.
      this.mark = this.copy.held ? HELD : mark;
      this.save();
    } catch {
      // No answer: the copy stands, and the next tap asks again.
    } finally {
      this.busy = false;
      if (this.again) { this.again = false; void this.refresh(); }
    }
  };

  /** The owner and a co-host may change the plan; anyone else reads (lib/trip-access). null: no answer. */
  private async askReadOnly(): Promise<boolean | null> {
    // The admin view may edit without being a member (lib/trip-access): the page's own answer stands.
    if (viewingAsAdmin()) return null;
    if (!me || this.copy.trip.user_id === me) return me ? false : null;
    const { data, error } = await createClient().from("trip_members").select("role").eq("trip_id", this.id).eq("user_id", me).maybeSingle();
    return error ? null : (data as { role?: string } | null)?.role !== "cohost";
  }

  /** Has anyone changed it since the last answer? A small question; the whole trip only when yes. */
  look = async (): Promise<void> => {
    if (this.busy || !this.copy.whole || !this.mark || navigator.onLine === false || document.visibilityState !== "visible") return;
    try {
      const was = this.mark;
      const now = await askMark(createClient(), this.id);
      if (now && was === this.mark && now !== was) await this.refresh();
    } catch { /* asked again next time */ }
  };

  /** Keep the copy on the phone, soon. Also after an edit made here, so one made with no signal survives a reload. */
  save = () => {
    clearTimeout(this.saving);
    this.saving = setTimeout(() => {
      const c = this.copy.toSave();
      if (c && me && !viewingAsAdmin() && syncs.get(this.id) === this) void saveCopy(me, this.id, { ...c, readOnly: this.readOnly, settings: this.settings });
    }, SAVE_MS);
  };

  restore(saved: SavedCopy) {
    if (this.copy.whole) return;
    if (saved.readOnly !== undefined) this.readOnly = saved.readOnly;
    this.settings ??= saved.settings;
    this.copy.restore({ ...saved, cards: withUnsent(saved.cards) });
  }

  /** A screen is showing this trip: keep it right until the returned function is called. */
  attach(gone: () => void): () => void {
    let off = false;
    this.onGone.add(gone);
    void (async () => {
      await whoAmI();
      if (off) return;
      if (me && !this.copy.whole) {
        const fresh = this.refresh();
        const saved = await readCopy(me, this.id);
        if (!off && saved) this.restore(saved);
        await fresh;
      } else if (Date.now() - this.copy.at > FRESH_MS || !this.mark) await this.refresh();
    })();
    let soon: ReturnType<typeof setTimeout> | undefined;
    const stop = onWrote((w) => {
      if (w.table !== "cards" && w.table !== "days") return;
      if (w.table === "cards") this.copy.wrote(w.id, w.startedAt, Date.now());
      clearTimeout(soon);
      soon = setTimeout(() => void this.refresh(), AFTER_WRITE_MS);
    });
    const back = () => { if (document.visibilityState === "visible" && Date.now() - this.copy.at > FRESH_MS) void this.refresh(); };
    // Plan my trip's Undo takes its stops off every day, not only the open one.
    const undone = (e: Event) => { for (const id of (e as CustomEvent<string[]>).detail ?? []) this.copy.remove(id, Date.now()); this.save(); };
    // Edits made without signal have just gone out (OfflineQueueIndicator): answered here, not by a page refresh.
    const synced = (e: Event) => { e.preventDefault(); void this.refresh(); };
    const looking = setInterval(() => void this.look(), LOOK_MS);
    document.addEventListener("visibilitychange", back);
    window.addEventListener("roam:draft-removed", undone);
    window.addEventListener("roam:synced", synced);
    return () => {
      off = true;
      this.onGone.delete(gone);
      clearTimeout(soon);
      clearInterval(looking);
      stop();
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("roam:draft-removed", undone);
      window.removeEventListener("roam:synced", synced);
    };
  }
}

// ── This page's trips ─────────────────────────────────────────────────────
// Only ever filled in the browser: on the server this module is shared by
// everyone, so there each request makes its own and keeps nothing.
const syncs = new Map<string, TripSync>();
let me: string | null = null;

/** The signed-in person, from this phone's own session. Someone else's trips are dropped. */
export async function whoAmI(): Promise<string | null> {
  const { data } = await createClient().auth.getSession().catch(() => ({ data: { session: null } }));
  const now = data.session?.user.id ?? null;
  if (me && now && me !== now) { syncs.clear(); forgetJourneys(); }
  return (me = now ?? me);
}

export const tripHere = (tripId: string): TripSync | undefined => syncs.get(tripId);
/** Can this trip be drawn with nothing from the server? */
export const wholeHere = (tripId: string): TripSync | undefined => { const s = syncs.get(tripId); return s?.copy.whole ? s : undefined; };

function syncOf(rows: TripRows, readOnly: boolean): TripSync {
  let s = syncs.get(rows.trip.id);
  if (!s) {
    s = new TripSync(new TripCopy(rows.trip, rows.days));
    if (typeof window !== "undefined") syncs.set(rows.trip.id, s);
  }
  s.readOnly = readOnly;
  return s;
}

/** The day page's answer. */
export function seedDay(dayId: string, rows: TripRows, readOnly: boolean, servedAt: number): TripSync {
  const s = syncOf(rows, readOnly);
  s.copy.seed(dayId, { ...rows, cards: withUnsent(rows.cards) }, servedAt, waitingNow());
  return s;
}
/** The map page's answer: every stop and saved place. */
export function seedMap(rows: TripRows, readOnly: boolean, servedAt: number): TripSync {
  const s = syncOf(rows, readOnly);
  s.copy.seedMany({ ...rows, cards: withUnsent(rows.cards) }, servedAt, waitingNow(), () => true, rows.days.length > 0 && rows.cards.length < MAX_ROWS);
  return s;
}
/** The week's answer: what is on days, and the saved places with a pin. */
export function seedWeek(rows: TripRows, readOnly: boolean, servedAt: number): TripSync {
  const s = syncOf(rows, readOnly);
  s.copy.seedMany({ ...rows, cards: withUnsent(rows.cards) }, servedAt, waitingNow(), (c) => c.status === "in_itinerary" || (c.status === "interested" && !!c.place_id), false);
  return s;
}

/** Bring every trip kept on the phone into memory, so the first tap on one opens it. */
export async function wakeTrips(): Promise<void> {
  if (viewingAsAdmin()) return;
  const user = await whoAmI();
  if (!user) return;
  for (const saved of await readAllCopies(user)) {
    if (syncs.get(saved.trip.id)?.copy.whole || saved.readOnly === undefined) continue;
    syncOf(saved, saved.readOnly).restore(saved);
  }
}

/** A trip deleted here. */
export function dropTrip(tripId: string): void {
  syncs.delete(tripId);
  if (me) void forgetCopy(me, tripId);
}

/** Signing out takes the trips and the list of them off the phone and out of this page. */
export function forgetEverything(): Promise<void> {
  syncs.clear();
  me = null;
  forgetJourneys();
  // Whether this person's AI is connected is theirs too (components/connect/aiStore).
  try { window.localStorage.removeItem(AI_CACHE_KEY); } catch { /* nothing kept */ }
  return forgetAllCopies();
}
export function __forgetCopies() { syncs.clear(); me = null; }
