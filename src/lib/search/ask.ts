/**
 * What a typed search means (23 Dec 2026). "Pizza with outdoor tables near
 * Villa Zambaldi on Tuesday" is a thing (pizza), a fact to check (outdoor
 * tables), a place to measure from and a day to be open. Google gets the
 * words; Roam checks the rest itself and says so on each row.
 */
import type { Fact } from "./hits";

export interface Spot { title: string; lat: number; lng: number }
export interface Ask {
  /** What goes to Google, without the parts Roam answers itself. */
  text: string;
  facts: Fact[];
  /** The day it should be open, YYYY-MM-DD. */
  date: string | null;
  /** The hour it should be open: 19, or 23.25 for "past 11". */
  hour: number | null;
  /** The hour was asked for in words ("after 11 PM"), so a place shut then does not answer. */
  strict: boolean;
  /** One of the journey's own places to search round. */
  near: Spot | null;
  nearMe: boolean;
  /** Somewhere to sleep: "hotel with a pool" lists them, "the best hotel for our trip" is Where to stay's own question. */
  stay: "list" | "trip" | null;
  /** What is on while they are there: Find's events, with tickets, not a list of venues. */
  events: boolean;
  /** "Things to do", with no place, night or rain to it: what travellers recommend answers better than a text search. */
  ideas: boolean;
  /** "Day trips", with no place named: somewhere worth the drive (lib/search/where). */
  dayTrip: boolean;
}

const FACT_WORDS: [Fact, RegExp][] = [
  ["outdoorSeating", /\b(outdoor|outside|al ?fresco|terrace|patio|garden) ?(tables?|seating|dining|seats?)?\b(?! ?(activit|playground|pool|market))/i],
  ["menuForChildren", /\b(kids?|children|child)(['’]s|s['’]|['’])? menus?\b/i],
  ["goodForChildren", /\b(kid|child|family)[- ]?friendly\b|\bfor (the )?(kids|children|families)\b|\bwith (the )?(kids|children)\b|\bgood for (kids|children)\b/i],
  ["servesVegetarianFood", /\b(vegetarian|veggie)\b/i],
  ["allowsDogs", /\bdogs?[- ]?(friendly|allowed|welcome)\b|\bwith (the |my |our )?dog\b/i],
  ["takeout", /\btake ?-?(away|out)\b/i],
  ["delivery", /\bdeliver(y|s)?\b/i],
  ["reservable", /\b(takes?|with|accepts?) (reservations?|bookings?)\b/i],
  ["liveMusic", /\blive music\b/i],
  ["goodForGroups", /\b(big |large )?groups?\b/i],
  ["servesCocktails", /\bcocktails?\b/i],
  ["wheelchair", /\b(wheelchair|step[- ]free|accessible)\b/i],
  ["parking", /\bwith parking\b/i],
  ["cheap", /\b(cheap|inexpensive|budget)\b/i],
  ["restroom", /\bwith (a )?(toilets?|washrooms?|restrooms?|bathrooms?)\b/i],
];

export const FACT_LABEL: Record<Fact, string> = {
  outdoorSeating: "Outdoor tables", menuForChildren: "Kids’ menu", goodForChildren: "Good for kids", servesVegetarianFood: "Vegetarian dishes",
  allowsDogs: "Dogs welcome", takeout: "Takeaway", delivery: "Delivers", reservable: "Takes bookings", liveMusic: "Live music",
  goodForGroups: "Good for groups", servesCocktails: "Cocktails", servesBreakfast: "Breakfast", servesBrunch: "Brunch", restroom: "Toilets",
  wheelchair: "Step-free entrance", parking: "Parking", cheap: "Inexpensive",
};

const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH = "(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*";
const MEALS: [RegExp, number][] = [[/\bbreakfast\b/i, 8.5], [/\bbrunch\b/i, 11], [/\blunch\b/i, 12.75], [/\b(aperitivo|happy hour)\b/i, 18], [/\bdinner\b/i, 19.5]];

const STAY = /\b(hotels?|hostels?|villas?|airbnbs?|resorts?|b&bs?|guest ?houses?|farm ?stays?|agriturismos?|ryokans?|accommodations?|(places?|where|somewhere) to (stay|sleep)|where (should|do|can) (we|i) (stay|sleep)|holiday (homes?|rentals?)|apartments?)\b/i;
const FOR_TRIP = /\b(where (should|do|can) (we|i) (stay|sleep)|where to (stay|sleep)|(my|our|this|the) (trip|itinerary|journey|plans?|holiday|vacation)|makes? (the )?(most )?sense|for (us|me|our family|the family))\b/i;
/** Facts only somewhere to eat has. */
const EATING: Fact[] = ["menuForChildren", "servesVegetarianFood", "reservable", "takeout", "delivery"];
const EATERY = /restaurant|pizz|cafe|café|coffee|\bbar\b|\bbars\b|pub|food|trattoria|osteria|sushi|ramen|burger|brunch|breakfast|lunch|dinner|eat|gelat|bakery|steak|seafood|pasta|tapas|hotel/i;
/** Words that ask for ideas. Google matches them as names and finds nothing. */
const EVENTS = /\b(events?|festivals?|concerts?|gigs?|what['’]?s (on|happening|going on))\b/i;
const RAIN = /\b(rain(s|y|ing)?|indoors?|bad weather)\b/i;
const VAGUE = /\b((some|any)(thing|where)|(cool|fun|best|good|nice|great) (things?|stuff|places?)( to (do|see|go|visit))?|what (should|can|could|do) (we|i)( do| see)?|things? to (do|see)|must[- ]sees?|(top|main|best) (sights|attractions)|not (to )?miss|bored|fun for (the |our )?(kids|children|family))\b/i;
/** Hungry or thirsty, said as people say it. Google takes the sentence for a name. */
const HUNGRY = /\b((where|what) (should|can|could|do|shall) (we|i) eat|(where|somewhere|anywhere|a place|places) to eat|(i['’]?m|we['’]?re|i am|we are) (hungry|starving)|date night)\b/i;
const THIRSTY = /\b((somewhere|anywhere|where|a place|places)( to go)? (for|to (get|have|grab)) (a |some )?drinks?)\b/i;
/** Only a time and nothing else: "this evening". */
const ONLY_WHEN = /^(tonight|today|tomorrow|(this|tomorrow) (morning|afternoon|evening|weekend))$/i;

const plusDay = (d: string, n: number) => new Date(Date.parse(d + "T12:00:00Z") + n * 86_400_000).toISOString().slice(0, 10);
export const weekdayOf = (d: string) => new Date(d + "T12:00:00Z").getUTCDay();
const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’‘]/g, "'").toLowerCase();

/** One of their places named by part: "near the Louvre" for Louvre Museum. A word many of them share is nobody's. */
function partOf(low: string, spots: Spot[]): Spot | null {
  const w = low.match(/\b(?:near|by|around|close to|next to) (?:the |our )?([^,.!?]+?)(?= (?:on|for|with|tonight|tomorrow|today|after|before|at)\b|\s*$)/)?.[1]?.trim();
  if (!w || w.length < 4 || /^(hotel|villa|apartment|house|flat|airbnb|station|beach|airport|center|centre|museum|park|church|here|me)$/.test(w)) return null;
  const hit = spots.filter((s) => new RegExp(`(^|\\W)${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\W|$)`).test(plain(s.title)));
  return new Set(hit.map((s) => s.title)).size === 1 ? hit[0] : null;
}

export function readAsk(q: string, ctx: { dates: string[]; today: string; spots: Spot[]; stay: Spot | null; hourNow?: number }): Ask {
  let text = ` ${q.trim().replace(/\s+/g, " ")} `;
  const cut = (re: RegExp) => { const m = text.match(re); if (m) text = text.replace(re, " "); return m; };
  const { dates, today } = ctx;

  // Where: their own place by name, the stay by any of its names, or where they stand.
  let near: Spot | null = null, nearMe = false;
  const low = plain(text);
  const own = ctx.spots.filter((s) => s.title.trim().length >= 4).sort((a, b) => b.title.length - a.title.length)
    .find((s) => new RegExp(`\\b(near|by|around|close to|next to|from)\\s+(the\\s+)?${plain(s.title).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=[\\s,.!?])`).test(low));
  if (own) {
    near = own;
    const at = low.indexOf(plain(own.title));
    // Accents can change a string's length when taken off; then the words stay in, which does no harm.
    if (low.length === text.length) text = (text.slice(0, at) + " " + text.slice(at + own.title.length)).replace(/\b(near|by|around|close to|next to|from)\s+(the\s+)?(?=\s|$)/i, " ");
  } else if ((near = partOf(low, ctx.spots)) !== null) {
    // "Near the Louvre" is their Louvre Museum. The words stay in: Google knows the name too.
  } else if (ctx.stay && cut(/\b(near|by|around|close to|next to|walking distance (of|from|to))\s+(the |our |my )?(hotel|villa|apartment|flat|airbnb|house|place we'?re staying|where we'?re staying)\b/i)) near = ctx.stay;
  else if (cut(/\b(near|around|close to) (me|us|here)\b|\bnearby\b/i)) nearMe = true;

  // When.
  let date: string | null = null, hour: number | null = null, strict = false;
  // "Tonight" months ahead means an evening, not this evening at home.
  const there = dates.includes(today) ? today : null;
  // "After dinner" is later than dinner, and is not a search for one.
  const later = /\bafter (dinner|supper)\b/i.test(text), midday = /\bafter lunch\b/i.test(text);
  if (later || midday) { cut(/\bafter (dinner|supper|lunch)\b/i); hour = later ? 21.5 : 14.5; }
  const part = cut(/\b(?:this |tomorrow )(morning|afternoon|evening)\b/i);
  if (part) {
    date = /tomorrow/i.test(part[0]) ? dates.find((d) => d === plusDay(today, 1)) ?? null : there;
    hour = { morning: 10, afternoon: 14.5, evening: 19.5 }[part[1].toLowerCase()] ?? null;
  } else if (!EVENTS.test(q) && cut(/\bthis weekend\b/i)) {
    // Today if it is the weekend already, else the Saturday coming. Events keep the whole stretch.
    date = there && [0, 6].includes(weekdayOf(today)) ? today : there ? dates.find((d) => d > today && weekdayOf(d) === 6) ?? null : null;
  } else if (cut(/\btonight\b/i)) { date = there; hour ??= 19.5; }
  else if (cut(/\b(right now|open now|now)\b/i)) { date = there; if (there && ctx.hourNow !== undefined) { hour = ctx.hourNow; strict = true; } }
  else if (cut(/\btoday\b/i)) date = there;
  else if (cut(/\btomorrow\b/i)) date = dates.find((d) => d === plusDay(today, 1)) ?? null;
  const pick = (day: number, mon: string) => {
    const md = `-${String(MONTHS.indexOf(mon.slice(0, 3).toLowerCase()) + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    return dates.find((d) => d.endsWith(md)) ?? null;
  };
  const dm = cut(new RegExp(`\\b(?:on )?(?:(?:sun|mon|tue|wed|thu|fri|sat)[a-z]* )?(\\d{1,2})(?:st|nd|rd|th)? ${MONTH}\\b`, "i"));
  if (dm) date = pick(Number(dm[1]), dm[2]);
  else {
    const md = cut(new RegExp(`\\b(?:on )?(?:(?:sun|mon|tue|wed|thu|fri|sat)[a-z]*,? )?${MONTH} (\\d{1,2})(?:st|nd|rd|th)?\\b`, "i"));
    if (md) date = pick(Number(md[2]), md[1]);
    else if (!date) {
      const wd = cut(/\b(?:on |this |next )?(sunday|monday|tuesday|wednesday|thursday|friday|saturday|mon|tues?|wed|thurs?|fri)s?\b/i);
      if (wd) {
        const n = DAYS.findIndex((d) => d.startsWith(wd[1].toLowerCase().slice(0, 3)));
        date = dates.find((d) => d >= today && weekdayOf(d) === n) ?? dates.find((d) => weekdayOf(d) === n) ?? null;
      }
    }
  }
  const at = cut(/\b(?:open |still open )?(after|past|until|till|at|from|by)\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?(?=\s)/i);
  if (at) {
    let h = Number(at[2]);
    const half = (at[4] ?? "").toLowerCase();
    if (half.startsWith("p") && h < 12) h += 12;
    else if (half.startsWith("a") && h === 12) h = 24;
    else if (!half && h >= 5 && h <= 11 && !/breakfast|coffee|morning/i.test(q)) h += 12;
    hour = h + Number(at[3] ?? 0) / 60 + (/after|past/i.test(at[1]) ? 0.25 : /until|till/i.test(at[1]) ? -0.25 : 0);
    strict = true;
  } else if (cut(/\b(open )?late( at night| night)?\b/i)) { hour = 23; strict = true; }
  if (hour === null) hour = MEALS.find(([re]) => re.test(q))?.[1] ?? null;

  const facts = FACT_WORDS.filter(([, re]) => re.test(q)).map(([f]) => f);
  // "Kids' menu" already says it is for them.
  const kept = facts.includes("menuForChildren") ? facts.filter((f) => f !== "goodForChildren") : facts;
  text = text.replace(/\s+/g, " ").replace(/^[\s,]+|[\s,]+$/g, "").replace(/\s+(near|on|in|at|for|and|with|open)$/i, "").trim();
  text = text || q.trim();
  if (HUNGRY.test(text)) text = text.replace(HUNGRY, "restaurant").replace(/\s+/g, " ").trim();
  else if (THIRSTY.test(text)) text = text.replace(THIRSTY, "wine bar or cocktail bar").replace(/\s+/g, " ").trim();
  else if (ONLY_WHEN.test(q.trim())) text = "things to do";
  const stay = STAY.test(text) && !/\b(day ?trips?|things to do|from (the|our|my) (villa|hotel|house|apartment))\b/i.test(text) ? (FOR_TRIP.test(q) ? "trip" : "list") : null;
  if (!stay && kept.some((f) => EATING.includes(f)) && !EATERY.test(text)) text = `restaurant ${text}`;
  if (!stay && !EATERY.test(text) && (VAGUE.test(text) || /^(if )?(it )?rain(s|y|ing)?$/i.test(text) || (RAIN.test(text) && /\b(day|days|do)\b/i.test(text)))) {
    const town = text.match(/\bin [^,]+$/i)?.[0].replace(/\b(my|our|the) .*$/i, "").trim() ?? "";
    text = [RAIN.test(q) ? `indoor activities and museums${facts.includes("goodForChildren") ? " for kids" : ""}` : facts.includes("goodForChildren") ? "things to do with kids" : hour !== null && hour >= 18 ? "things to do at night" : "things to do", /^in \S/.test(town) ? town : ""].filter(Boolean).join(" ");
  }
  const ideas = !stay && (text === "things to do" || text === "things to do with kids") && date === null && near === null && !nearMe;
  // "Day trip to Siena" is Siena.
  const dayTrip = !stay && /\bday ?trips?\b/i.test(q) && !/\bday ?trips? (to|in|at) /i.test(q);
  return { text, facts: kept, date, hour, strict, near, nearMe, stay, events: !stay && EVENTS.test(q) && !/\bin [A-Z]/.test(q.trim()), ideas, dayTrip };
}
