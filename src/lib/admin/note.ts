/**
 * A message Brennan approved in the admin, as the person sees it in Roam (24 Dec 2026). Pure rules; the rows are
 * admin_messages (migration 041), written by api/admin/message and read by api/note.
 */
import { awayIn, phaseOf, STOPS } from "./model";
import { daysBetween } from "./period";

export const SITE = "https://planwithroam.com";
/** Step for something Brennan wrote himself: it can reach someone on a trip, the other steps can't. */
export const OWN_WORDS = "Note";
export const isStep = (v: unknown): v is string => v === OWN_WORDS || (STOPS as readonly unknown[]).includes(v);

export interface Note { body: string; button: string | null; link: string | null }
/** The link becomes a button, so the words read without an address in them. Only Roam's own pages. */
export function forApp(text: string): Note {
  const m = /https:\/\/planwithroam\.com(\/[^\s]*)?/.exec(text);
  if (!m) return { body: text.trim(), button: null, link: null };
  const link = (m[1] ?? "").replace(/[.,!)]+$/, "") || "/trips", at = m.index;
  const body = (text.slice(0, at).replace(/[ \t]*:[ \t]*$/, ".").replace(/[ \t]+$/, "") + text.slice(at + m[0].length)).trim();
  const button = /^\/trips\/[^/]+\/map\?plan=1$/.test(link) ? "Plan my trip" : link === "/trips/new" ? "Plan a journey" : "Open";
  return { body: body || "Open this in Roam.", button, link };
}

export interface NoteRow { id: string; trip_id: string | null; step: string; body: string; button: string | null; link: string | null; created_at: string }
export interface NoteTrip { id: string; start_date: string | null; end_date: string | null; created_at: string }

/**
 * What to show, or null when the moment has passed: they are away, they have carried on since, or it is old.
 * The countdown is counted again, so "11 days to Tuscany" sent on Monday says 9 on Wednesday.
 */
export function noteToShow(n: NoteRow, trips: NoteTrip[], plannedSince: boolean, today: string): (Note & { id: string }) | null {
  const sent = new Date(n.created_at).toLocaleDateString("en-CA", { timeZone: "America/Toronto" });
  const out = { id: n.id, body: n.body, button: n.button, link: n.link };
  const to = /^\/trips\/([0-9a-f-]{36})/.exec(n.link ?? "");
  if (to && !trips.some((t) => t.id === to[1])) return null;
  if (daysBetween(sent, today) > (n.step === "Next trip" ? 14 : 30)) return null;
  // His own words reach someone who is away, but one about a trip stops when the trip does.
  if (n.step === OWN_WORDS) { const about = trips.find((t) => t.id === n.trip_id); return about?.end_date && about.end_date < today ? null : out; }
  const phase = (t: NoteTrip) => phaseOf({ start: t.start_date, end: t.end_date }, today);
  if (trips.some((t) => phase(t) === "Away now")) return null;
  if (plannedSince || trips.some((t) => Date.parse(t.created_at) > Date.parse(n.created_at))) return null;
  const trip = trips.find((t) => t.id === n.trip_id);
  if (n.step === "Plan" && trip?.start_date) {
    if (phase(trip) === "Past") return null;
    const left = (day: string) => awayIn({ start: trip.start_date, end: trip.end_date, phase: "Upcoming" }, day).replace(/^in /, "").replace("tomorrow", "1 day") + " to ";
    out.body = out.body.replace(left(sent), () => left(today));
  }
  return out;
}
