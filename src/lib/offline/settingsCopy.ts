import { createClient } from "@/lib/supabase/client";
import { landingDemoShare } from "@/lib/landingDemoClient";
import type { ShareState } from "@/lib/share-actions";
import type { Person } from "@/components/trip/TravellersSection";
import { tripHere } from "./tripSync";

/** The two things Settings shows that are not in the trip itself (20 Dec 2026, phone-first). */
export interface SettingsState { people: Person[]; share: ShareState }

const NO_SHARE: ShareState = { shareAvailable: false, shareToken: null, guests: [], invites: [] };

export const settingsHere = (tripId: string): SettingsState | null => (tripHere(tripId)?.settings as SettingsState | undefined) ?? null;

/**
 * Travellers and sharing from the server, kept with the trip's copy. Sharing that
 * cannot be read hides the Share section rather than the whole screen, but never
 * replaces what is already here. null: no answer.
 */
export async function askSettings(tripId: string): Promise<SettingsState | null> {
  const had = settingsHere(tripId);
  const [people, share] = await Promise.all([
    createClient().from("people").select("id, name, birthdate, notes, position").eq("trip_id", tripId).order("position", { ascending: true }),
    // The front page demo hands its examples' sharing over (lib/landingDemoClient); everyone else asks the server.
    askShare(tripId).catch(() => null),
  ]);
  if (people.error && had) return null;
  const state: SettingsState = { people: (people.data ?? []) as Person[], share: share ?? had?.share ?? NO_SHARE };
  const trip = tripHere(tripId);
  if (trip && !people.error && share) { trip.settings = state; trip.save(); }
  return state;
}

/** Who a trip is shared with. Null for a guest: only the owner and co-hosts may see it. */
export async function askShare(tripId: string): Promise<ShareState | null> {
  const demo = landingDemoShare(tripId);
  if (demo) return demo;
  const res = await fetch(`/api/trips/${tripId}/share-state`);
  return res.ok ? ((await res.json()) as ShareState) : null;
}
