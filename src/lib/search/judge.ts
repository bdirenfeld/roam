/**
 * Whether each place answers the question, in a line (23 Dec 2026). The green
 * words are what fits; the grey ones what does not, or what nobody has said.
 * A place shut at the hour asked for never leads.
 */
import type { Fact, Hit, Period } from "./hits";
import { FACT_LABEL, weekdayOf, type Ask } from "./ask";

const WEEK = 7 * 24 * 60;
const SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function clock(min: number): string {
  const m = ((min % 1440) + 1440) % 1440, h = Math.floor(m / 60), mm = m % 60;
  if (m === 0) return "midnight";
  return `${h % 12 === 0 ? 12 : h % 12}${mm ? ":" + String(mm).padStart(2, "0") : ""} ${h < 12 ? "AM" : "PM"}`;
}

/** "10:30 PM" when it is open then, "all day" for one that never shuts, false when shut, null when Google has no hours. */
export function openTill(periods: Period[] | null, weekday: number, hour: number | null): string | false | null {
  if (!periods?.length) return null;
  if (periods.some((p) => !p.close)) return "all day";
  const spans = periods.map((p) => {
    const a = p.open.day * 1440 + p.open.hour * 60 + p.open.minute;
    let b = p.close!.day * 1440 + p.close!.hour * 60 + p.close!.minute;
    if (b <= a) b += WEEK;
    return { a, b };
  });
  if (hour === null) {
    // Any time that day: until it last shuts.
    const mine = spans.filter((s) => Math.floor(s.a / 1440) === weekday);
    return mine.length ? clock(Math.max(...mine.map((s) => s.b))) : false;
  }
  const t = weekday * 1440 + Math.round(hour * 60);
  const s = spans.find((x) => (t >= x.a && t < x.b) || (t + WEEK >= x.a && t + WEEK < x.b));
  return s ? clock(s.b) : false;
}

/** The grey line: "★ 4.4 · $$ · 4.8 km from the villa". */
export const greyLine = (h: Hit, away: string): string => [h.rating != null ? `★ ${h.rating.toFixed(1)}` : null, h.price ? "$".repeat(h.price) : null, away].filter(Boolean).join(" · ");

export interface Row { hit: Hit; why: string; miss: string; sub: string }

const FOODISH = /restaurant|cafe|bar|bakery|pizzeria|coffee|food|ice_cream|dessert/;
/** A place people rate badly waits: each half star under 3.8 is about two places down the list. */
const poor = (h: Hit) => (h.rating !== null && h.rating < 3.8 && (h.reviews ?? 0) >= 5 ? (3.8 - h.rating) * 4 : 0);
/** Never what a traveller is looking for unless they ask for it by name. */
const ODD = /^(pet_store|corporate_office|real_estate_agency|insurance_agency|gas_station|school|primary_school|secondary_school|university|car_dealer|car_repair|storage|funeral_home|consultant|manufacturer|wholesaler|warehouse_store|apartment_complex|housing_complex|child_care_agency|preschool|toy_store|home_goods_store|furniture_store|building_materials_store)$/;
const oddFor = (h: Hit, q: string) => !!h.primary && ODD.test(h.primary) && !h.primary.split("_").some((w) => w.length > 2 && w !== "store" && new RegExp(`\\b${w}`, "i").test(q));

export function judge(hits: Hit[], ask: Ask, opts: { kids: boolean; day: string; away: (h: Hit) => string; q: string; limit?: number; far?: (h: Hit) => number }): { head: string | null; rows: Row[] } {
  const weekday = weekdayOf(ask.date ?? opts.day);
  const checkHours = ask.date !== null || ask.strict;
  const wants = ask.facts.length + (ask.strict ? 1 : 0);
  // Asked for a kids' menu, a park is no answer.
  const eating = ask.facts.some((f) => f === "menuForChildren" || f === "servesVegetarianFood" || f === "reservable");
  const kept = hits.filter((h) => !oddFor(h, opts.q) && (!eating || FOODISH.test(`${h.primary ?? ""} ${h.types.join(" ")}`)));
  // A kids' menu matters when most of what came back is somewhere to eat, not for the café in a list of supermarkets.
  const meals = opts.kids && hits.filter((h) => FOODISH.test(`${h.primary ?? ""} ${h.types.join(" ")}`)).length * 2 > hits.length && !/market|grocer|shop/i.test(opts.q);
  const judged = (kept.length ? kept : hits).map((h, i) => {
    const yes: string[] = [], no: string[] = [];
    let met = 0;
    const say = (f: Fact) => { yes.push(FACT_LABEL[f]); met++; };
    for (const f of ask.facts) {
      if (h.facts[f]) say(f);
      // A children's menu is the plainest way to be good for children.
      else if (f === "goodForChildren" && h.facts.menuForChildren) { yes.push(FACT_LABEL.menuForChildren); met++; }
      else no.push(h.facts[f] === false ? `no ${FACT_LABEL[f].toLowerCase()}` : `${FACT_LABEL[f].toLowerCase()} not listed`);
    }
    const food = FOODISH.test([h.primary ?? "", ...h.types].join(" "));
    let bonus = 0;
    if (meals && food && !ask.facts.includes("menuForChildren") && !ask.facts.includes("goodForChildren")) {
      if (h.facts.menuForChildren) { yes.push(FACT_LABEL.menuForChildren); bonus = 4; }
      else if (h.facts.goodForChildren) { yes.push(FACT_LABEL.goodForChildren); bonus = 2; }
    }
    let shut = false;
    if (checkHours) {
      const till = openTill(h.periods, weekday, ask.hour);
      const day = ask.date ? `${SHORT[weekday]} ` : "";
      if (till === false) { shut = true; no.push(ask.strict && !ask.date ? "closed by then" : `closed ${ask.hour !== null && ask.strict ? "then" : SHORT[weekday]}`); }
      else if (till === null) no.push("hours not listed");
      else { yes.push(till === "all day" ? "open all day" : `${yes.length ? "" : `Open ${day}`}till ${till}`); if (ask.strict) met++; }
    }
    if (!yes.length && h.why) yes.push(h.why);
    if (!yes.length && h.kind) yes.push(h.kind);
    const sub = greyLine(h, opts.away(h));
    const up = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
    const miss = no.join(" · ");
    return { hit: h, why: up(yes.join(" · ")), miss: yes.length ? miss : up(miss), sub, met, shut, order: i - bonus + (opts.far?.(h) ?? 0) + poor(h) };
  });
  const open = judged.filter((r) => !r.shut);
  // A day was named: a shut place only shows when too little else does.
  const pool = !ask.strict && open.length >= 3 ? open : judged;
  pool.sort((a, b) => Number(a.shut && !ask.strict) - Number(b.shut && !ask.strict) || b.met - a.met || a.order - b.order);
  const rows = pool.slice(0, opts.limit ?? 8).map(({ hit, why, miss, sub }) => ({ hit, why, miss, sub }));
  const exact = pool.some((r) => r.met >= wants);
  return { head: wants > 0 && rows.length > 0 && !exact ? "Nothing fits all of it. These come closest:" : null, rows };
}
