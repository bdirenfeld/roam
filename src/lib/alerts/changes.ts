/** What counts as news in a travel advisory, and whose trips it is news for (24 Dec 2026). Pure. */
import { daysBetween } from "@/lib/admin/period";
import { tripCountries } from "@/lib/entry/countries";
import { codeOf } from "./countries";
import { levelWords, US_WORDS, type Advisory, type Source } from "./feeds";

/** One country as kept in advisory_state. `*_on` is the day it last went up, and empty again once it comes down. */
export interface State extends Advisory { level_from: number | null; level_on: string | null; regional_from: number | null; regional_on: string | null }

/** Leaving within this many days, or already there. */
export const AHEAD_DAYS = 90;
/** A rise older than this isn't news to a trip that has only now come into range. */
export const NEWS_DAYS = 90;

/** The first time a country is seen it is only written down. After that, up is news and down takes the news back. */
export function nextState(was: State | undefined, now: Advisory, today: string): State {
  if (!was) return { ...now, level_from: null, level_on: null, regional_from: null, regional_on: null };
  const s: State = { ...was, ...now };
  if (now.level > was.level) { s.level_from = was.level; s.level_on = today; } else if (now.level < was.level) { s.level_from = null; s.level_on = null; }
  // An area is news on its own only while the country itself stays where it was.
  if (now.level !== was.level || now.regional < was.regional) { s.regional_from = null; s.regional_on = null; }
  else if (now.regional > was.regional || (now.raising && !was.raising)) { s.regional_from = was.regional; s.regional_on = today; }
  return s;
}

export type Kind = "advisory" | "regional";
export interface News { kind: Kind; key: string; on: string; source: Source; country: string; before: string; after: string; link: string }

const area = (source: Source, n: number, was: number | null) =>
  source === "us" ? (n ? `${US_WORDS[n]} in some areas` : "No areas singled out") : !n ? "No regional advisory" : was ? "Regional advisory raised" : "Regional advisory";
export function newsOf(s: State): News[] {
  const of = (kind: Kind, on: string, before: string, after: string): News => ({ kind, key: `${kind}|${s.source}|${s.country}|${on}`, on, source: s.source, country: s.country, before, after, link: s.link });
  const out: News[] = [];
  if (s.level_on && s.level_from) out.push(of("advisory", s.level_on, levelWords(s.source, s.level_from), levelWords(s.source, s.level)));
  if (s.regional_on && s.regional_from != null) out.push(of("regional", s.regional_on, area(s.source, s.regional_from, null), area(s.source, s.regional, s.regional_from)));
  return out;
}

/** Americans hear from the State Department, by passport and then by home. Everyone else hears from Canada. */
export const sourceFor = (lives: { passport: string; country: string }): Source => (codeOf(lives.passport || lives.country) === "US" ? "us" : "ca");

/** Where a trip goes, as codes, without the country they live in. */
export function placesOf(destination: string | null, addresses: (string | null | undefined)[], home: string | null): string[] {
  const seen = new Set(tripCountries(null, addresses).map(codeOf));
  const said = tripCountries(destination, []).map(codeOf);
  // "Atlanta, Georgia" is not Tbilisi: only an address can say which Georgia.
  for (const c of said) if (c !== "GE") seen.add(c);
  return Array.from(seen).filter((c): c is string => !!c && c !== home);
}

export const inRange = (t: { start: string; end: string }, today: string): boolean => t.end >= today && daysBetween(today, t.start) <= AHEAD_DAYS;
/** News for a trip that was already being planned when it happened. */
export const isNews = (n: News, made: string, today: string): boolean => made <= n.on && daysBetween(n.on, today) <= NEWS_DAYS;
