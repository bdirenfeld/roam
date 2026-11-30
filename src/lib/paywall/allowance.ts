// ── The paywall, in one place ─────────────────────────────────────────────
// Roam's first journey is free. After it (Brennan, 30 Nov 2026): C$29.95 for one more journey, or C$70
// once for every journey for a year. Anyone who bought the old C$5 unlock (24 Nov 2026) keeps unlimited.
// The first journey stays free so a stranger reaches a filled trip before being asked to pay.
//
// The database enforces the same rule: a BEFORE INSERT trigger on `trips` (migrations 021 and 029)
// raises PAYMENT_REQUIRED, so a client that skips this check still cannot create one more journey.
// The connector (service role, which the trigger skips) checks here itself. Keep the numbers here and
// in that trigger in step.

/** Journeys a traveller can own before paying. */
export const FREE_JOURNEYS = 1;

/** Checkout currency. CAD because the Stripe account settles and pays out in
 *  CAD, so a USD charge would lose ~2% to conversion (Brennan, 24 Nov 2026). */
export const PRICE_CURRENCY = "cad";

export type Plan = "trip" | "year";

/** What each choice costs and what Stripe's receipt calls it. */
export const PLANS: Record<Plan, { cents: number; label: string; name: string; button: string }> = {
  trip: { cents: 2995, label: "$29.95", name: "Roam: one more journey", button: "This journey · $29.95" },
  year: { cents: 7000, label: "$70", name: "Roam: every journey for a year", button: "Every journey for a year · $70" },
};

export function isPlan(s: unknown): s is Plan {
  return s === "trip" || s === "year";
}

import { SAMPLE_TITLE } from "@/lib/sampleTrip/itinerary";
// The sample journey the onboarding can add never counts toward the free one.
// The trigger matches the same title, so keep SAMPLE_TITLE and it in step.

/** The marker the database trigger raises; the client maps it to the paywall. */
export const PAYMENT_REQUIRED = "PAYMENT_REQUIRED";

export interface OwnedJourney {
  title: string | null;
}

/** What a traveller has bought: the old unlock, journeys one at a time, a year pass. */
export interface Entitlement {
  has_paid?: boolean | null;
  trip_credits?: number | null;
  pass_until?: string | null;
}

/** Journeys that count toward the allowance: the traveller's own, minus the sample. */
export function countedJourneys(owned: OwnedJourney[]): number {
  return owned.filter((t) => t.title !== SAMPLE_TITLE).length;
}

/** Any number of new journeys: the old C$5 unlock, or a year pass still running. */
export function unlimited(e: Entitlement | boolean | null | undefined, now = Date.now()): boolean {
  if (typeof e === "boolean") return e;
  if (!e) return false;
  if (e.has_paid) return true;
  return !!e.pass_until && Date.parse(e.pass_until) > now;
}

/** May this traveller create one more journey? (A bare boolean is the old has_paid.) */
export function canCreateJourney(e: Entitlement | boolean | null | undefined, owned: OwnedJourney[], now = Date.now()): boolean {
  if (unlimited(e, now)) return true;
  const credits = e && typeof e === "object" ? Math.max(0, e.trip_credits ?? 0) : 0;
  return countedJourneys(owned) < FREE_JOURNEYS + credits;
}

/** Did a failed insert fail because of the paywall (the trigger's marker)? */
export function isPaymentRequired(err: { message?: string | null } | null | undefined): boolean {
  return !!err?.message && err.message.includes(PAYMENT_REQUIRED);
}

/** The page that offers the two choices: the app's paywall, and the link the connector hands the AI. */
export const PASS_PATH = "/pass";
