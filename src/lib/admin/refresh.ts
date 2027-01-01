/**
 * Keeping the admin current (1 Jan 2027). It used to read everything once, when it opened, and a phone's
 * home-screen app has no pull-down to reload. Now it reads again when he comes back to it, when he pulls the
 * page down, and when he taps the time it was last read.
 */

/** Coming back to the admin reads again only when what is on screen is older than this. */
export const STALE_MS = 30_000;
export const isStale = (readAt: number | null, now: number) => readAt !== null && now - readAt >= STALE_MS;

/** How far a finger must pull the page down, in px. */
export const PULL_PX = 70;
/** A pull: downward, far enough, and more down than sideways (a sideways move is the swipe between lists). */
export const pulled = (dx: number, dy: number) => dy >= PULL_PX && Math.abs(dx) < dy / 2;

/** "Updated 2:14 pm", in the clock of whoever is looking. Spelled by hand: browsers disagree on am and pm. */
export function stampText(readAt: number): string {
  const d = new Date(readAt), h = d.getHours(), m = d.getMinutes();
  return `Updated ${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}

/** Nothing above the finger is scrolled down: only then is a pull a pull, and not a scroll back up. */
export function atTop(el: Element | null, root: Element | null, pageY: number): boolean {
  if (pageY > 0) return false;
  for (let n: Element | null = el; n && n !== root; n = n.parentElement) if (n.scrollTop > 0) return false;
  return true;
}
