/**
 * Is the open app older than what is live? (20 Dec 2026.) Brennan tested on his
 * phone an hour after a fix shipped and hit the old bugs: an open Roam keeps the
 * code it loaded until it fully reloads. Unknown builds (local dev, a failed
 * check) never count as outdated, so the app never reloads on a guess.
 */
export function isOutdated(mine: string | null | undefined, live: string | null | undefined): boolean {
  if (!mine || !live) return false;
  return mine !== live;
}

/** How often an open app asks, at most. */
export const CHECK_EVERY_MS = 5 * 60 * 1000;
