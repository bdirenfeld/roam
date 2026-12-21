import { resolveDefaultDay } from "@/lib/resolveDefaultDay";

/**
 * Which addresses the phone can draw by itself (20 Dec 2026, phone-first step 2).
 * Pure; components/offline/LocalScreens does the going.
 */
export type Screen =
  | { kind: "journeys" }
  | { kind: "day"; tripId: string; dayId: string }
  | { kind: "map"; tripId: string }
  | { kind: "plan"; tripId: string };

export function screenOf(path: string): Screen | null {
  const p = path.replace(/\/+$/, "").split("/");
  if (p[1] !== "trips") return null;
  if (p.length === 2) return { kind: "journeys" };
  const tripId = p[2];
  if (p.length === 4 && (p[3] === "map" || p[3] === "plan")) return { kind: p[3], tripId };
  if (p.length === 5 && p[3] === "days") return { kind: "day", tripId, dayId: p[4] };
  return null;
}

/**
 * Is the page Next is holding (`segments`) the one this address asks for? Then Next
 * draws it. Days of one trip share a page: the day screen changes day by itself.
 */
export function pageMatches(segments: string[], path: string): boolean {
  const want = screenOf(path);
  if (!want) return true;
  const have = screenOf("/" + segments.filter((s) => !s.startsWith("(")).join("/"));
  if (!have || have.kind !== want.kind) return false;
  return want.kind === "journeys" || (have as { tripId: string }).tripId === want.tripId;
}

/** What is on this phone for one trip. */
export interface HereTrip { days: { id: string; date: string }[]; hasCard: (id: string) => boolean }
interface Here {
  origin: string;
  phone: boolean;
  /** The list of journeys is here. */
  journeys: boolean;
  trip: (id: string) => HereTrip | undefined;
  /** This screen's code has arrived. */
  drawable: (kind: Screen["kind"]) => boolean;
}

/** The address to open from the phone's copy, or null: ask the server, as before. */
export function localHref(href: string, here: Here): string | null {
  let u: URL;
  try { u = new URL(href, here.origin); } catch { return null; }
  if (u.origin !== here.origin) return null;
  let path = u.pathname.replace(/\/+$/, "") || "/trips";
  // The trip's front door: its day on a phone, its week on a computer (trips/[tripId]/page).
  const door = /^\/trips\/([^/]+)$/.exec(path);
  if (door) {
    const day = resolveDefaultDay(here.trip(door[1])?.days ?? []);
    if (!day) return null;
    path = here.phone ? `/trips/${door[1]}/days/${day.id}` : `/trips/${door[1]}/plan`;
  }
  let s = screenOf(path);
  if (!s) return null;
  if (s.kind === "journeys") return here.journeys && here.drawable("journeys") ? path + u.search : null;
  const trip = here.trip(s.tripId);
  if (!trip) return null;
  if (s.kind === "day") {
    const { dayId } = s;
    if (u.searchParams.has("narrow") || !trip.days.some((d) => d.id === dayId)) return null;
    // A day on a computer lives inside the week (days/[dayId]/page).
    if (!here.phone) {
      s = { kind: "plan", tripId: s.tripId };
      path = `/trips/${s.tripId}/plan`;
      u.searchParams.set("day", dayId);
    }
  }
  if (s.kind === "plan" && here.phone) return null;
  // A stop saved a moment ago somewhere else may not be here yet.
  for (const k of ["card", "pin"]) { const id = u.searchParams.get(k); if (id && !trip.hasCard(id)) return null; }
  return here.drawable(s.kind) ? path + u.search + u.hash : null;
}
