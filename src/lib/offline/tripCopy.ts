import type { Card, Day, DayWithCards, Trip } from "@/types/database";
import { savedPile, sourceOf, weekDays } from "./views";

/**
 * One trip, whole, on the phone (20 Dec 2026, phone-first).
 *
 * Every day tap used to wait for the server to draw the next day. The day
 * screen now draws from this copy and the server only corrects it. Pure: no
 * network and no storage here (lib/offline/tripSync does both), so the one
 * rule that matters can be tested on its own:
 *
 *   A row changed on this phone wins over the server until the server has had
 *   time to hear about it. After that the server wins.
 *
 * "Had time" = the answer was ASKED FOR after the write landed (`wrote`), or
 * HOLD_MS after the edit when nobody told us it landed, and nothing is still
 * waiting in the offline queue for that row. An answer asked for before the
 * write landed may hold the old row, however late it arrives.
 */

/** Longer than queuedWrite's 8 s timeout, after which an unsent edit is in the queue. */
export const HOLD_MS = 10_000;

export interface TripRows { trip: Trip; days: Day[]; cards: Card[] }
export interface SavedCopy extends TripRows {
  at: number;
  /** May only look. Missing on copies saved before 20 Dec 2026 (step 2). */
  readOnly?: boolean;
  /** What Settings last showed: travellers and sharing (lib/offline/settingsCopy). */
  settings?: unknown;
}

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
const live = (c: Card) => c.status !== "cut" && !(c as { archived?: boolean | null }).archived;
const byPosition = (a: Card, b: Card) => (a.position ?? 0) - (b.position ?? 0);

export class TripCopy {
  trip: Trip;
  days: Day[];
  /** Every day's stops are here. Until then only the opened day can be drawn. */
  whole = false;
  /** When the newest server answer in here was asked for (ms). */
  at = 0;
  /** Goes up on every change that a screen should hear about. */
  version = 0;
  /** The last answer had something newer or older than an edit made here, and was not believed about it yet. */
  held = false;

  /** When the newest page in here was made: one the phone had kept can be older than the saved copy. */
  private seededAt = 0;
  private rows = new Map<string, Card>();
  /** Rows changed or removed on this phone, and when. */
  private edited = new Map<string, { at: number; until: number }>();
  /** Journey notes and day names typed here, held the same way. */
  private notes: { value: string | null; until: number } | null = null;
  private names = new Map<string, { value: string | null; until: number }>();
  private listeners = new Set<() => void>();

  constructor(trip: Trip, days: Day[]) {
    this.trip = trip;
    this.days = days;
  }

  subscribe = (f: () => void) => { this.listeners.add(f); return () => { this.listeners.delete(f); }; };
  private changed() { this.version++; this.listeners.forEach((f) => f()); }

  has(dayId: string): boolean { return this.whole && this.days.some((d) => d.id === dayId); }

  dayCards(dayId: string): Card[] {
    return Array.from(this.rows.values()).filter((c) => c.day_id === dayId && c.status === "in_itinerary" && live(c)).sort(byPosition);
  }
  /** Hotels and ports, as the day page's own query asks for them. */
  stays(): Card[] { return this.ofKind(["hotel", "port"]); }
  /** Every stop and saved place, as the map page's own query orders them. */
  mapCards(): Card[] {
    const day = (c: Card) => c.day_id ?? "\uffff";
    return Array.from(this.rows.values()).filter(live).sort((a, b) => (day(a) < day(b) ? -1 : day(a) > day(b) ? 1 : byPosition(a, b)));
  }
  /** The computer's week, and the saved places beside it. */
  week(): DayWithCards[] { return weekDays(this.days, Array.from(this.rows.values()).filter(live).sort(byPosition)); }
  pile(): Card[] { return savedPile(Array.from(this.rows.values()).filter(live)); }
  flights(): Card[] { return this.ofKind(["flight_arrival", "flight_departure"]); }
  private ofKind(kinds: string[]): Card[] {
    return Array.from(this.rows.values()).filter((c) => live(c) && kinds.includes(c.place?.sub_type ?? ""));
  }

  /** What the day page brought with it. Older than what is here already: ignored. */
  seed(dayId: string, rows: TripRows, servedAt: number, waiting: (id: string) => boolean): void {
    if (servedAt < this.at) return;
    const head = this.takeHead(rows, servedAt);
    const cards = this.take(rows.cards, servedAt, waiting, (c) => c.day_id === dayId && c.status === "in_itinerary");
    this.seededAt = Math.max(this.seededAt, servedAt);
    if (head || cards) this.version++; // called while drawing, so nobody is told: they are about to read it
  }

  /**
   * What the map or the week brought with it: the stops `covers` says it asked for,
   * and the whole trip when that is all of them.
   */
  seedMany(rows: TripRows, servedAt: number, waiting: (id: string) => boolean, covers: (c: Card) => boolean, whole: boolean): void {
    if (servedAt < this.at) return;
    const head = this.takeHead(rows, servedAt);
    const cards = this.take(rows.cards, servedAt, waiting, covers);
    this.seededAt = Math.max(this.seededAt, servedAt);
    if (whole) { if (!this.whole) this.version++; this.whole = true; this.at = servedAt; }
    if (head || cards) this.version++;
  }

  /** The whole trip from the server. True when anything on it changed. */
  merge(rows: TripRows, startedAt: number, waiting: (id: string) => boolean): boolean {
    if (startedAt < this.at) return false;
    this.held = false;
    let moved = !this.whole;
    if (this.takeHead(rows, startedAt)) moved = true;
    if (this.take(rows.cards, startedAt, waiting, () => true)) moved = true;
    this.whole = true;
    this.at = startedAt;
    if (moved) this.changed();
    return moved;
  }

  /** The copy saved last time: under a newer page, over an older one, never over an edit made here. */
  restore(saved: SavedCopy): void {
    if (this.whole) return;
    const newer = saved.at > this.seededAt;
    if (newer) {
      this.takeHead(saved, saved.at);
      const kept = new Set(saved.cards.map((c) => c.id));
      for (const id of Array.from(this.rows.keys())) if (!kept.has(id) && !this.edited.has(id)) this.rows.delete(id);
    }
    for (const c of saved.cards) if ((newer || !this.rows.has(c.id)) && !this.edited.has(c.id)) this.rows.set(c.id, c);
    this.whole = true;
    this.at = Math.max(this.at, saved.at);
    this.changed();
  }

  private takeHead(rows: TripRows, startedAt: number): boolean {
    const notes = this.notes && startedAt < this.notes.until ? this.notes : null;
    const trip = notes ? { ...rows.trip, notes: notes.value } : rows.trip;
    const days = rows.days.map((d) => {
      const n = this.names.get(d.id);
      return n && startedAt < n.until ? { ...d, theme: n.value } : d;
    });
    const t = same(this.trip, trip), d = same(this.days, days);
    if (!t) this.trip = trip;
    if (!d) this.days = days;
    return !t || !d;
  }

  private take(cards: Card[], startedAt: number, waiting: (id: string) => boolean, covers: (c: Card) => boolean): boolean {
    let moved = false;
    const mine = (id: string) => {
      if (waiting(id)) return true;
      const e = this.edited.get(id);
      if (!e) return false;
      if (startedAt < e.until) return true;
      this.edited.delete(id);
      return false;
    };
    const sent = new Set<string>();
    for (const c of cards) {
      sent.add(c.id);
      const had = this.rows.get(c.id);
      // Held back for an edit made here. A row this copy has never had (a fresh
      // page, the edit still waiting for signal) is taken: the caller laid the edit over it.
      if (mine(c.id) && (had || this.edited.has(c.id))) { if (!had || !same(had, c)) this.held = true; continue; }
      // The same object when nothing changed, so a screen can tell by identity.
      if (had && same(had, c)) continue;
      this.rows.set(c.id, c);
      moved = true;
    }
    for (const c of Array.from(this.rows.values())) {
      if (sent.has(c.id) || !covers(c)) continue;
      if (mine(c.id)) { this.held = true; continue; }
      this.rows.delete(c.id);
      moved = true;
    }
    return moved;
  }

  /**
   * The open day went from `before` to `after`. Only that difference is an edit:
   * a stop the server has just added or changed is not on screen yet, and must
   * not be read as one taken off or put back here.
   */
  shown(dayId: string, before: Card[], after: Card[], now: number): void {
    const was = new Map(before.map((c) => [c.id, c]));
    const ids = new Set<string>();
    for (const c of after) {
      ids.add(c.id);
      if (was.get(c.id) === c || this.rows.get(c.id) === c) continue;
      this.put(c, now);
    }
    for (const c of before) if (!ids.has(c.id) && this.rows.get(c.id)?.day_id === dayId) this.remove(c.id, now);
  }

  /** The same for a screen that shows the whole trip (the map, the week). */
  shownAll(before: Card[], after: Card[], now: number): void {
    const was = new Map(before.map((c) => [c.id, c]));
    const ids = new Set<string>();
    for (const c of after) {
      ids.add(c.id);
      if (was.get(c.id) === c || this.rows.get(c.id) === sourceOf(c)) continue;
      this.put(c, now);
    }
    // Still in the copy as the very row that left the screen: taken off here. A newer one is the server's.
    for (const c of before) if (!ids.has(c.id) && this.rows.get(c.id) === sourceOf(c)) this.remove(c.id, now);
  }

  /** A card this phone put on, or moved to, another day. */
  put(card: Card, now: number): void {
    this.rows.set(card.id, card);
    this.edited.set(card.id, { at: now, until: now + HOLD_MS });
  }

  remove(id: string, now: number): void {
    this.rows.delete(id);
    this.edited.set(id, { at: now, until: now + HOLD_MS });
  }

  setNotes(value: string | null, now: number): void {
    this.trip = { ...this.trip, notes: value };
    this.notes = { value, until: now + HOLD_MS };
  }

  nameDay(dayId: string, theme: string | null, now: number): void {
    this.names.set(dayId, { value: theme, until: now + HOLD_MS });
    this.days = this.days.map((d) => (d.id === dayId ? { ...d, theme } : d));
  }

  /** A write that landed: answers asked for from now on know this row, unless it was edited again since. */
  wrote(id: string, startedAt: number, now: number): void {
    const e = this.edited.get(id);
    if (e && e.at <= startedAt) e.until = now;
  }

  toSave(): SavedCopy | null {
    return this.whole ? { trip: this.trip, days: this.days, cards: Array.from(this.rows.values()), at: this.at } : null;
  }
}
