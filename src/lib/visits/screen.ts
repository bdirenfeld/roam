/**
 * The kind of screen an address is, for counting what people open in a visit (app_visits, 29 Dec 2026).
 * Only the kind: never a trip, a day or anything typed. The words must stay lower-case letters; mark_visit()
 * drops anything else.
 */
export function screenName(path: string): string {
  const p = path.split(/[?#]/)[0].replace(/\/+$/, "").split("/");
  if (p[1] === "trips") {
    if (p.length === 2) return "journeys";
    const kinds: Record<string, string> = { days: "day", map: "map", plan: "plan", estimate: "budget", settings: "settings" };
    return kinds[p[3]] ?? "other";
  }
  const top: Record<string, string> = { world: "world", profile: "profile", share: "share", admin: "admin" };
  return top[p[1]] ?? "other";
}

/** While Roam is in front, the open visit is nudged this often. */
export const BEAT_MS = 60_000;
