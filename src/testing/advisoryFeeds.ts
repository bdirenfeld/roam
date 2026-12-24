/** Both feeds as they really arrive (read 24 Dec 2026), with made-up countries to fill them out. For tests only. */
import { CA_WORDS, US_WORDS } from "@/lib/alerts/feeds";
import { US_CODES, codeOf, countryName } from "@/lib/alerts/countries";

type Some = Record<string, { level: number; regional?: boolean; type?: string; summary?: string }>;
const ALL = Array.from(new Set(Object.values(US_CODES)));

export function canada(set: Some = {}) {
  const data: Record<string, unknown> = {};
  for (const code of ALL) {
    const { level, regional = false, type = "Editorial change" } = set[code] ?? { level: 1 };
    data[code] = { "country-iso": code, "advisory-state": level - 1, "has-regional-advisory": +regional, "recent-updates-type": type,
      eng: { name: countryName(code), "url-slug": countryName(code).toLowerCase().replace(/[^a-z]+/g, "-"), "advisory-text": `${CA_WORDS[level]}${regional ? " (with regional advisories)" : ""}` } };
  }
  return { metadata: { "http-status-code": "200" }, data };
}
export function us(set: Some = {}) {
  return Object.entries(US_CODES).map(([code, iso]) => {
    const { level, summary = "" } = set[iso] ?? { level: 1 };
    return { Title: `${countryName(iso)} - Level ${level}: ${US_WORDS[level]}`, Link: `https://travel.state.gov/x/destination.${codeOf(countryName(iso))}.html`, Category: [code], Summary: summary };
  });
}
