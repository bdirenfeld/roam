/**
 * The brake (25 Dec 2026). Autopilot runs with nobody watching, so it stops itself when the people it emails start
 * saying no: emails bouncing, or people pressing "Stop emails". It says why on the Dashboard and stays off until
 * Brennan switches it on again.
 */
import type { Model } from "./model";
import { daysBetween } from "./period";

/** Looked at over this many days. */
export const BRAKE_DAYS = 7;
/** Not judged on fewer emails than this. */
export const BRAKE_SENT = 20;
/** More than one in twenty. */
export const BRAKE_SHARE = 0.05;

/** Why Autopilot should stop, or null to carry on. */
export function brakeReason(m: Model): string | null {
  const lately = (d: string | null | undefined) => !!d && daysBetween(d.slice(0, 10), m.today) < BRAKE_DAYS;
  let sent = 0, bounced = 0, stopped = 0;
  for (const p of m.people) {
    sent += p.messages.filter((x) => x.channel === "email" && x.status === "sent" && lately(x.on)).length;
    if (lately(p.bouncedOn)) bounced++;
    else if (lately(p.stoppedOn)) stopped++;
  }
  if (sent < BRAKE_SENT) return null;
  if (bounced / sent > BRAKE_SHARE) return `${bounced} of ${sent} emails bounced this week`;
  if (stopped / sent > BRAKE_SHARE) return `${stopped} of ${sent} people stopped emails this week`;
  return null;
}
