/**
 * Who a trip is shared with (29 Dec 2026), for the admin's trip window: the guests who joined it, and the
 * addresses Roam emailed an invite to that haven't joined. A link copied by hand leaves no record until someone joins.
 */
import type { Model, Person, Snapshot } from "./model";

export interface Shared { /** Joined, by name. */ joined: Person[]; /** Emailed an invite, not joined yet. */ invited: string[] }

export function sharedWith(trip: string, m: Pick<Model, "byId">, s: Pick<Snapshot, "guests" | "invites">): Shared {
  const joined: Person[] = [], seen = new Set<string>();
  for (const g of s.guests) { const p = g.trip === trip ? m.byId.get(g.user) : null; if (p && !seen.has(p.id)) { seen.add(p.id); joined.push(p); } }
  const here = new Set(joined.map((p) => (p.email ?? "").toLowerCase()).filter(Boolean));
  const invited: string[] = [];
  for (const v of s.invites ?? []) { const e = v.email.trim().toLowerCase(); if (v.trip === trip && !v.joined && e && !here.has(e) && !invited.includes(e)) invited.push(e); }
  return { joined: joined.sort((a, b) => a.label.localeCompare(b.label)), invited: invited.sort() };
}
