// A one-line description for a wishlist place Google says nothing about (9 Dec 2026). Google
// writes an editorial summary for a castle or a park, never for a city, region or country, so
// most of his wishlist had no description. Wikipedia's first sentence fills the gap. It is kept
// only when Wikipedia's page sits near the place, so a namesake on another continent can't be used.
import { kmBetween } from "./pins";

/** How far Wikipedia's coordinates may sit from the place: a country's middle can be far from its pin. */
export const ABOUT_MAX_KM = 1000;

// Wikipedia refuses an anonymous client (HTTP 429). A browser sends its own User-Agent and ignores
// this one; the server and scripts need it.
const UA = { "Api-User-Agent": "RoamTripPlanner/1.0", "User-Agent": "RoamTripPlanner/1.0" };

/** The extract's first sentence, without bracketed asides; long ones are cut at a word. */
export function firstSentence(extract: string): string | null {
  // Wikipedia's extract already drops some asides and leaves "Kyoto City , is": close that gap too.
  const plain = extract.replace(/\s*\([^()]*\)/g, "").replace(/\s+/g, " ").replace(/\s+([,.;:])/g, "$1").trim();
  if (!plain) return null;
  // The first full stop followed by a capital (or the end) that isn't an abbreviation:
  // "St. John's is…" once came out as "St." (9 Dec 2026).
  let end = plain.length;
  const stop = /[.!?](?=\s+[A-Z"“]|$)/g;
  for (let m = stop.exec(plain); m; m = stop.exec(plain)) {
    if (/(?:^|\s)(?:St|Mt|Ft|Dr|Mr|Mrs|Ms|Jr|Sr|No|Co|Inc|[A-Z](?:\.[A-Z])*)\.$/.test(plain.slice(0, m.index + 1))) continue;
    end = m.index + 1;
    break;
  }
  let s = plain.slice(0, end).trim();
  if (s.length > 220) s = s.slice(0, 217).replace(/\s+\S*$/, "") + "…";
  return s;
}

interface WikiSummary { type?: string; extract?: string; coordinates?: { lat: number; lon: number } }

/** The description to keep, or null: a real article, near the place, with a first sentence. */
export function aboutFromSummary(s: WikiSummary | null | undefined, lat: number, lng: number): string | null {
  if (!s || s.type !== "standard" || !s.extract || !s.coordinates) return null;
  if (kmBetween(lat, lng, s.coordinates.lat, s.coordinates.lon) > ABOUT_MAX_KM) return null;
  return firstSentence(s.extract);
}

/** Wikipedia's best title match for the name, then its summary. Null when nothing fits. */
export async function fetchAbout(name: string, lat: number, lng: number): Promise<string | null> {
  try {
    const q = name.replace(/\s*\/\s*/g, " ");
    const hit = await fetch(`https://en.wikipedia.org/w/rest.php/v1/search/title?q=${encodeURIComponent(q)}&limit=3`, { headers: UA });
    if (!hit.ok) return null;
    const pages = ((await hit.json()) as { pages?: { key: string }[] }).pages ?? [];
    for (const p of pages) {
      const res = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(p.key)}`, { headers: UA });
      if (!res.ok) continue;
      const about = aboutFromSummary((await res.json()) as WikiSummary, lat, lng);
      if (about) return about;
    }
    return null;
  } catch {
    return null;
  }
}
