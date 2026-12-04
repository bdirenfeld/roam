// ── One day as a text message (4 Dec 2026) ─────────────────────────────────
// The share icon on the phone's day header sends this through the phone's own
// share sheet (WhatsApp, Messages, Copy). Brennan: "we just need the ability to
// send someone the daily itinerary." Plain text, readable in a group chat:
//
//   Italy 2027 · Mon 7 Dec · Day 3 · Colosseum day
//
//   9:00 AM  Colosseum
//   12:30 PM  Armando al Pantheon
//   4:00 PM  Drive to Hotel Artemide
//   Also: Trevi Fountain, Pantheon
//
//   Staying at Hotel Artemide
//   https://…/journey/<token>
//
// Saved-only cards (interested, cut) and bare notes stay out: the message is
// the plan, not the pile.

import { agendaOrder } from "@/lib/agendaOrder";
import { cardTimes } from "@/lib/cardTime";
import { cardTitle } from "@/lib/cardTitle";
import { formatTimeValue } from "@/lib/formatTime";
import { isTravelLeg, legDestTitle, legModeWord } from "@/lib/travel/leg";

type MessageCard = {
  start_time: string | null;
  end_time: string | null;
  status?: string | null;
  position: number | null;
  details: unknown;
  place?: { title?: string | null; type?: string | null; sub_type: string | null } | null;
};

export interface DayMessageInput {
  /** "YYYY-MM-DD" */
  date: string;
  dayNumber: number;
  /** The journey's name. Not the destination: that is trip-wide, and day 5 of a
   *  Florence-then-Rome trip is not "in Florence". */
  tripTitle?: string | null;
  /** The day's own name, if it has one. */
  dayTitle?: string | null;
  cards: MessageCard[];
  /** Where the night is spent. */
  stay?: string | null;
  /** The journey's shared page, when a link exists. */
  link?: string | null;
}

function lineTitle(card: MessageCard): string {
  if (isTravelLeg(card as never)) {
    const mode = legModeWord(card.details);
    const dest = legDestTitle(card as never);
    if (dest) return mode ? `${mode} to ${dest}` : `To ${dest}`;
  }
  return cardTitle(card);
}

/** A card worth a line: on the day for real, and named (a place or a title). */
function counts(card: MessageCard): boolean {
  if (card.status === "interested" || card.status === "cut") return false;
  const det = (card.details ?? null) as Record<string, unknown> | null;
  const own = typeof det?.title === "string" && det.title.trim() !== "";
  return !!card.place?.title?.trim() || own;
}

export function dayMessage(input: DayMessageInput): string {
  const when = new Date(input.date + "T12:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
  const head = [input.tripTitle?.trim() || null, when, `Day ${input.dayNumber}`, input.dayTitle?.trim() || null]
    .filter(Boolean)
    .join(" · ");

  // The day screen's order and clock (lib/agendaOrder, cardTimes): an arriving
  // flight reads at its landing time, not the takeoff it is stored at.
  const cards = input.cards.filter(counts).sort(agendaOrder);
  const timed = cards.filter((c) => cardTimes(c).start);
  const untimed = cards.filter((c) => !cardTimes(c).start);

  const plan: string[] = timed.map((c) => `${formatTimeValue(cardTimes(c).start)}  ${lineTitle(c)}`);
  if (untimed.length) plan.push(`${timed.length ? "Also: " : ""}${untimed.map(lineTitle).join(", ")}`);
  if (!plan.length) plan.push("Nothing planned yet.");

  const tail = [input.stay?.trim() ? `Staying at ${input.stay.trim()}` : null, input.link || null].filter(Boolean) as string[];

  return [head, "", ...plan, ...(tail.length ? ["", ...tail] : [])].join("\n");
}
