/** City, province or state, and country out of an address as someone typed it (24 Dec 2026). What it can't tell stays blank. */
import { homeCountryName } from "@/lib/budget/currency";

const list = (s: string) => new Map(s.split("|").map((x) => { const at = x.indexOf(":"); return [x.slice(0, at), x.slice(at + 1)] as const; }));
const CA = list("AB:Alberta|BC:British Columbia|MB:Manitoba|NB:New Brunswick|NL:Newfoundland and Labrador|NS:Nova Scotia|NT:Northwest Territories|NU:Nunavut|ON:Ontario|PE:Prince Edward Island|QC:Quebec|SK:Saskatchewan|YT:Yukon");
const US = list("AL:Alabama|AK:Alaska|AZ:Arizona|AR:Arkansas|CA:California|CO:Colorado|CT:Connecticut|DE:Delaware|DC:Washington, D.C.|FL:Florida|GA:Georgia|HI:Hawaii|ID:Idaho|IL:Illinois|IN:Indiana|IA:Iowa|KS:Kansas|KY:Kentucky|LA:Louisiana|ME:Maine|MD:Maryland|MA:Massachusetts|MI:Michigan|MN:Minnesota|MS:Mississippi|MO:Missouri|MT:Montana|NE:Nebraska|NV:Nevada|NH:New Hampshire|NJ:New Jersey|NM:New Mexico|NY:New York|NC:North Carolina|ND:North Dakota|OH:Ohio|OK:Oklahoma|OR:Oregon|PA:Pennsylvania|RI:Rhode Island|SC:South Carolina|SD:South Dakota|TN:Tennessee|TX:Texas|UT:Utah|VT:Vermont|VA:Virginia|WA:Washington|WV:West Virginia|WI:Wisconsin|WY:Wyoming");
const POSTAL = /\b[A-Z]\d[A-Z]\s*\d[A-Z]\d\b/i, ZIP = /\b\d{5}(-\d{4})?$/;

function regionOf(part: string, land: string): { name: string; land: string } | null {
  const p = part.replace(/\./g, "").trim();
  for (const [where, all] of [["canada", CA], ["united states", US]] as const) {
    if (land && land !== where) continue;
    // A code only in capitals: "on" and "in" are words.
    const hit = all.get(p) ?? Array.from(all.values()).find((v) => v.toLowerCase() === p.toLowerCase());
    if (hit) return { name: hit, land: where };
  }
  return null;
}

export function placeFrom(address: string): { city: string; region: string; country: string } {
  const none = { city: "", region: "", country: "" };
  const zip = ZIP.test(address.replace(/,?\s*(usa|united states|us)\.?$/i, "").trim());
  let parts = address.split(/[,\n]/).map((s) => s.replace(POSTAL, "").trim()).filter(Boolean);
  if (!parts.length) return none;
  let country = "", region = "";
  const end = parts[parts.length - 1], named = /^[A-Za-z .]+$/.test(end) ? homeCountryName(end) : null;
  // "San Francisco, CA" is California; "Toronto, ON, CA" is Canada.
  const afterProvince = parts.length > 1 && !!regionOf(parts[parts.length - 2].replace(/^.*\s(?=[A-Z]{2}$)/, ""), "canada");
  if (named && (end === "CA" ? afterProvince : !regionOf(end, ""))) {
    country = named;
    // "1 Main St, Toronto": the city gave the country away and is still the city.
    if (!/toronto|gta|montr|vancouver/i.test(end)) parts = parts.slice(0, -1);
  }
  const known = !country || country === "canada" || country === "united states";
  if (known && parts.length) {
    const last = parts[parts.length - 1].replace(ZIP, "").trim(), whole = regionOf(last, country);
    // "Ottawa ON": the province with no comma before it.
    const tail = /^(.*\S)\s+([A-Z]{2})$/.exec(last), split = !whole && tail ? regionOf(tail[2], country) : null;
    const hit = parts.length > 1 || country || split ? whole ?? split : null;
    if (hit) { region = hit.name; country = country || hit.land; parts = split && !whole ? [...parts.slice(0, -1), tail![1]] : parts.slice(0, -1); }
    else if (!country && zip) country = "united states";
  }
  // The street isn't a city: only a part with no number in it, and only once something after it was understood.
  const at = country || region ? parts[parts.length - 1] ?? "" : "";
  return { city: at && !/\d/.test(at) && !(parts.length === 1 && /\b(st|street|ave|avenue|rd|road|dr|drive|cres|blvd|lane|ln|grove|court|crt|way)\.?$/i.test(at)) ? at : "", region, country };
}
