/**
 * "This row reached the server" (20 Dec 2026, phone copy of a trip).
 *
 * queuedWrite says so after each write that lands, now or when the queue
 * replays. The copy of the trip on the phone (lib/offline/tripCopy) listens:
 * from then on the server's version of that row can be believed again.
 */
export interface Wrote { table: string; id: string; startedAt: number }

const listeners = new Set<(w: Wrote) => void>();

export function onWrote(f: (w: Wrote) => void): () => void {
  listeners.add(f);
  return () => { listeners.delete(f); };
}

export function tellWrote(table: string, match: Record<string, string>, startedAt: number): void {
  const w = { table, id: match.id ?? "", startedAt };
  listeners.forEach((f) => f(w));
}
