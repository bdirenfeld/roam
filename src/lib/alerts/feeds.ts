/**
 * The two governments' travel advisories, read and checked (24 Dec 2026). Both are free and need no key.
 * Canada: Open Government Licence – Canada. An answer that is short, or says something these rules don't know,
 * is no answer at all: the caller then changes nothing.
 */
import { US_CODES, codeOf } from "./countries";

export type Source = "ca" | "us";
export interface Advisory {
  source: Source; country: string; level: number;
  /** Part of the country is singled out: 0 no; Canada 1 for yes; the US the level it gives there. */
  regional: number;
  /** Canada says its last change raised a regional advisory. */
  raising: boolean;
  link: string;
}

export const FEEDS: Record<Source, string> = {
  ca: "https://www.international.gc.ca/opendata/data/v2/countries",
  us: "https://cadataapi.state.gov/api/TravelAdvisories",
};
/** Canada lists 230 places and the US 218 (Dec 2026). Fewer than this is a broken answer. */
export const FEWEST: Record<Source, number> = { ca: 200, us: 190 };
/** More than one entry in twenty that can't be read: the feed has changed shape. */
const MOST_BAD = 0.05;

export const CA_WORDS = ["", "Exercise normal security precautions", "Exercise a high degree of caution", "Avoid non-essential travel", "Avoid all travel"];
export const US_WORDS = ["", "Exercise Normal Precautions", "Exercise Increased Caution", "Reconsider Travel", "Do Not Travel"];
/** The level in the government's own words. */
export const levelWords = (source: Source, level: number): string => (source === "ca" ? CA_WORDS[level] : `Level ${level}: ${US_WORDS[level]}`);

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : null);
const enough = (source: Source, good: Map<string, Advisory>, bad: number, all: number) => (good.size >= FEWEST[source] && bad <= all * MOST_BAD ? good : null);

export function parseCanada(json: unknown): Map<string, Advisory> | null {
  const data = obj(obj(json)?.data);
  if (!data) return null;
  const out = new Map<string, Advisory>(), rows = Object.entries(data);
  let bad = 0;
  for (const [code, v] of rows) {
    const x = obj(v), eng = obj(x?.eng), state = x?.["advisory-state"], flag = x?.["has-regional-advisory"];
    const text = typeof eng?.["advisory-text"] === "string" ? eng["advisory-text"].trim() : "", slug = eng?.["url-slug"];
    // The number and the words have to agree, or the numbers have been moved.
    const level = typeof state === "number" ? state + 1 : 0, regional = flag === 1;
    if (!/^[A-Z]{2}(-\d+)?$/.test(code) || x?.["country-iso"] !== code || !CA_WORDS[level] || (flag !== 0 && flag !== 1)
      || text.toLowerCase() !== `${CA_WORDS[level]}${regional ? " (with regional advisories)" : ""}`.toLowerCase()
      || typeof slug !== "string" || !/^[a-z0-9-]+$/.test(slug)) { bad++; continue; }
    out.set(code, { source: "ca", country: code, level, regional: +regional, raising: regional && /regional advisory (increased|raised|added)/i.test(String(x?.["recent-updates-type"] ?? "")), link: `https://travel.gc.ca/destinations/${slug}` });
  }
  return enough("ca", out, bad, rows.length);
}

/** "Do not travel to: Chiapas" in a country that is otherwise lower. 0 when no area is above the country's own level. */
function areaLevel(summary: string, level: number): number {
  const s = summary.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
  const top = /do not travel\s+to\b/i.test(s) ? 4 : /reconsider travel\s+to\b/i.test(s) ? 3 : 0;
  return top > level ? top : 0;
}

export function parseUS(json: unknown): Map<string, Advisory> | null {
  if (!Array.isArray(json)) return null;
  const out = new Map<string, Advisory>();
  let bad = 0;
  for (const v of json) {
    const x = obj(v), title = typeof x?.Title === "string" ? x.Title.trim() : "", m = /^(.+?)\s*(?:Travel Advisory\s*)?- Level ([1-4]): (.+)$/.exec(title);
    const link = x?.Link, level = m ? Number(m[2]) : 0;
    if (!m || m[3].trim().toLowerCase() !== US_WORDS[level].toLowerCase() || typeof x?.Summary !== "string" || typeof link !== "string" || !link.startsWith("https://travel.state.gov/")) { bad++; continue; }
    // The name first: one code covers Israel, Gaza and the West Bank.
    const code = codeOf(m[1]) ?? US_CODES[String((x.Category as unknown[] | undefined)?.[0] ?? "").trim()];
    // "French West Indies" is no one country.
    if (!code) continue;
    const had = out.get(code), a: Advisory = { source: "us", country: code, level, regional: areaLevel(x.Summary, level), raising: false, link };
    // Two entries for one country: the current page, then the more careful.
    const page = (l: string) => +l.includes("/destination.");
    if (!had || page(link) > page(had.link) || (page(link) === page(had.link) && level > had.level)) out.set(code, a);
  }
  return enough("us", out, bad, json.length);
}

/** Today's advisories, or null when the feed is down, short or not what it was. */
export async function readFeed(source: Source, get: typeof fetch = fetch): Promise<Map<string, Advisory> | null> {
  try {
    const r = await get(FEEDS[source], { cache: "no-store", signal: AbortSignal.timeout(20_000), headers: { accept: "application/json" } });
    if (!r.ok) return null;
    const j: unknown = await r.json();
    return source === "ca" ? parseCanada(j) : parseUS(j);
  } catch { return null; }
}
