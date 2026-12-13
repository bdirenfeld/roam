/**
 * A hotel booking's terms (12 Dec 2026, from Muse's "booking channel + perks" spec, cut down
 * by Brennan to the part that removes friction): the free-cancellation date, whether it is
 * prepaid or paid at the hotel, and one plain line of what the rate includes
 * ("Breakfast for 2 · $100 credit · late checkout"). They live on the stay card's details as
 * cancel_by, payment and includes. Roam only shows them; reminding is the AI's job (get_trip
 * carries them), so there is no countdown or warning here, by design.
 */

export type Payment = "prepaid" | "pay_at_property";

export interface StayTerms {
  /** YYYY-MM-DD: the last day the stay can be cancelled for free. */
  cancel_by: string | null;
  payment: Payment | null;
  /** What the rate includes, one short line. */
  includes: string | null;
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const MAX_INCLUDES = 160;

function isoDate(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim().slice(0, 10);
  if (!ISO.test(t)) return null;
  return Number.isNaN(Date.parse(t + "T00:00:00Z")) ? null : t;
}

/** "prepaid", "Pay at property", "pay_at_hotel", "paid" … → the two kinds; anything else is null. */
export function asPayment(v: unknown): Payment | null {
  if (typeof v !== "string") return null;
  const t = v.trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (!t) return null;
  if (/^(prepaid|paid|paid_in_full|pre_paid)$/.test(t)) return "prepaid";
  if (/^pay_(at|on)_(the_)?(property|hotel|arrival|check_?in)$|^pay_later$/.test(t)) return "pay_at_property";
  return null;
}

function line(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.replace(/\s+/g, " ").trim();
  return t ? t.slice(0, MAX_INCLUDES) : null;
}

/** The terms read off anything (a card's details, a parsed booking, an AI's arguments), each checked. */
export function stayTerms(src: Record<string, unknown> | null | undefined): StayTerms {
  const s = src ?? {};
  return { cancel_by: isoDate(s.cancel_by), payment: asPayment(s.payment), includes: line(s.includes) };
}

/** Only the terms that are set, for writing onto a card's details or returning from get_trip. */
export function termsDetails(src: Record<string, unknown> | null | undefined): Partial<Record<keyof StayTerms, string>> {
  const t = stayTerms(src);
  const out: Partial<Record<keyof StayTerms, string>> = {};
  if (t.cancel_by) out.cancel_by = t.cancel_by;
  if (t.payment) out.payment = t.payment;
  if (t.includes) out.includes = t.includes;
  return out;
}

/** The card's words for each. */
export const PAYMENT_LABEL: Record<Payment, string> = { prepaid: "Prepaid", pay_at_property: "Pay at the hotel" };

/** "Free cancellation until" before the date, "Free cancellation ended" on any day after it. */
export function cancelLabel(cancelBy: string, today: string): string {
  return today > cancelBy ? "Free cancellation ended" : "Free cancellation until";
}
