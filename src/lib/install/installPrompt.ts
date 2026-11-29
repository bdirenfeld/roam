/**
 * When Roam asks to go on the home screen (29 Nov 2026, the connector → app → home screen brief).
 *
 * The flow: your own AI plans the trip through the connector, then hands you the trip's link
 * (app_url). The first time you land on one of your trips in the app, with it on screen, Roam asks.
 * Never on the front page or sign-in (those are outside the app), never on a guest link (/journey,
 * also outside), never when Roam is already running from the home screen.
 *
 * "Later" waits 30 days. "Yes", or the app turning up installed, ends it for good on that phone.
 */
export const INSTALL_KEY = "roam_install_prompt_v3";
export const LATER_DAYS = 30;
/** A beat after the trip arrives, so you see your trip first. */
export const ASK_AFTER_MS = 1200;

export type InstallState = { later?: number; done?: boolean };

/** A trip on screen: the trip, a day of it, or its plan. Not the trip list, not the map (its Filter pill sits where the card goes). */
export function isTripScreen(path: string | null | undefined): boolean {
  return !!path && /^\/trips\/(?!new(?:\/|$))[^/]+(?:\/plan|\/days\/[^/]+)?\/?$/.test(path);
}

export function readState(raw: string | null): InstallState {
  if (!raw) return {};
  try {
    const v = JSON.parse(raw) as InstallState;
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

export function shouldAsk(o: { path: string | null | undefined; standalone: boolean; state: InstallState; now: number }): boolean {
  if (o.standalone || o.state.done) return false;
  if (!isTripScreen(o.path)) return false;
  if (o.state.later && o.now - o.state.later < LATER_DAYS * 86400000) return false;
  return true;
}

export type Platform = "android" | "ios" | null;

/** iPhone and iPad in Safari get the steps; Chrome and others on iOS can't add to the home screen the same way. */
export function iosSafari(ua: string): boolean {
  return /iPhone|iPad|iPod/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
}
