// The list of journeys on this phone (20 Dec 2026, phone-first step 2): what the
// Journeys page draws from, so going back to it does not wait on the server.

import { createClient } from "@/lib/supabase/client";
import { adminTripFromCookies } from "@/lib/adminView";
import { loadJourneys } from "@/lib/trips/loadJourneys";
import { readList, saveList } from "./tripStore";
import type { FamilyDate } from "@/lib/yearView/familyDates";
import type { BookingMark } from "@/lib/booking/marks";
import type { Trip } from "@/types/database";

export interface Journeys {
  userId: string;
  profile: { avatar_url: string | null; has_paid?: boolean | null; trip_credits?: number | null; pass_until?: string | null; home_lat?: number | null; home_lng?: number | null } | null;
  trips: Trip[];
  days: { id: string; trip_id: string; date: string }[];
  marks: Record<string, BookingMark[]>;
  /** Your year's birthdays: sent by the server to one household only (lib/household), never in the app's own code. */
  familyDates: FamilyDate[] | null;
}

let list: Journeys | null = null;
let at = 0;
let version = 0;
let busy = false;
const listeners = new Set<() => void>();
const changed = () => { version++; listeners.forEach((f) => f()); };

export const journeysHere = () => list;
export const journeysVersion = () => version;
export const journeysAt = () => at;
export const onJourneys = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

function keep() {
  if (list && !adminTripFromCookies(document.cookie)) void saveList(list.userId, { data: list, at });
}

/** The server's list, asked for at `startedAt`. An older one than what is here changes nothing. */
export function takeJourneys(data: Journeys, startedAt: number): void {
  if (typeof window === "undefined" || startedAt < at) return;
  const same = JSON.stringify(list) === JSON.stringify(data);
  at = startedAt;
  if (!same) { list = data; changed(); }
  keep();
}

export async function refreshJourneys(): Promise<void> {
  const mine = list;
  if (!mine || busy || navigator.onLine === false) return;
  busy = true;
  try {
    const startedAt = Date.now();
    const got = await loadJourneys(createClient(), mine.userId);
    // Signed out, or someone else, while it was on its way.
    if (got && list?.userId === mine.userId) takeJourneys({ ...got, familyDates: mine.familyDates }, startedAt);
  } catch {
    // No answer: the list stands.
  } finally {
    busy = false;
  }
}

/** The list kept from last time, when nothing newer is here. */
export async function wakeJourneys(user: string | null): Promise<void> {
  if (!user || list || adminTripFromCookies(document.cookie)) return;
  const saved = await readList(user);
  if (!saved || list || saved.data.userId !== user) return;
  list = saved.data;
  at = saved.at;
  changed();
}

/** The list for a phone that has none yet: opened on a trip, not on Journeys. */
export async function fetchJourneys(user: string | null): Promise<void> {
  if (!user || list || navigator.onLine === false || adminTripFromCookies(document.cookie)) return;
  const startedAt = Date.now();
  try {
    const res = await fetch("/api/journeys");
    const got = res.ok ? ((await res.json()) as Journeys) : null;
    if (got && !list && got.userId === user) takeJourneys(got, startedAt);
  } catch {
    // Next time.
  }
}

/** A journey changed or deleted on this phone: right here at once, and no answer asked for earlier can undo it. */
export function patchJourney(tripId: string, patch: Partial<Trip> | null): void {
  if (!list) return;
  list = { ...list, trips: patch ? list.trips.map((t) => (t.id === tripId ? { ...t, ...patch } : t)) : list.trips.filter((t) => t.id !== tripId) };
  at = Date.now();
  changed();
  keep();
}

export function forgetJourneys(): void {
  list = null;
  at = 0;
  changed();
}
