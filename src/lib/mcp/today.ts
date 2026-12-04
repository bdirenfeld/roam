/**
 * What the connector's get_today tool hands an AI (4 Dec 2026). Brennan: Muse, ChatGPT or Claude
 * should "just know that those things are coming to them (so it's easier for them to remind the
 * user)". Roam can't message anyone; the AI reads this each morning and the evening before and does
 * the reminding. So it is short and already decided: today's and tomorrow's plan in the day
 * screen's order (lib/agendaOrder, cardTimes), and `heads_up`, the few things worth saying out loud:
 * a stop closed or opening late, a flight, checking in or out, the last day, rain.
 *
 * Pure: the tool fetches, this decides. Same rules as the app, never a second copy.
 */
import { agendaOrder } from "@/lib/agendaOrder";
import { cardTimes } from "@/lib/cardTime";
import { cardTitle } from "@/lib/cardTitle";
import { getOpeningHoursConflict } from "@/lib/openingHours";
import { hoursClash } from "@/lib/places/hoursLine";
import { isTravelLeg, legDestTitle, legModeWord } from "@/lib/travel/leg";

export type TodayCard = {
  id: string;
  day_id: string | null;
  status: string;
  start_time: string | null;
  end_time: string | null;
  position: number | null;
  confirmed: boolean | null;
  details: Record<string, unknown> | null;
  place: { title: string | null; type: string | null; sub_type: string | null; address: string | null; hours?: unknown } | null;
};
export type TodayDay = { id: string; date: string; day_number: number; theme: string | null };
export type DayWeather = { high_c: number | null; low_c: number | null; rain_chance: number | null };

const hm = (t: string | null) => (t ? t.slice(0, 5) : null);
const det = (c: TodayCard) => c.details ?? {};
const s = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

/** A card worth telling someone about: on the day for real, and named. */
function counts(c: TodayCard): boolean {
  if (c.status === "interested" || c.status === "cut") return false;
  return !!c.place?.title?.trim() || !!s(det(c).title);
}

const isFlight = (c: TodayCard) => c.place?.sub_type === "flight_arrival" || c.place?.sub_type === "flight_departure";
const isStay = (c: TodayCard) => typeof det(c).check_out === "string";

function title(c: TodayCard): string {
  if (isTravelLeg(c as never)) {
    const mode = legModeWord(c.details), dest = legDestTitle(c as never);
    if (dest) return mode ? `${mode} to ${dest}` : `To ${dest}`;
  }
  return cardTitle(c);
}

function flightLine(c: TodayCard): string {
  const d = det(c);
  const route = [s(d.origin_airport), s(d.arriving_at)].filter(Boolean).join(" → ");
  const name = [s(d.airline), s(d.flight_number)].filter(Boolean).join(" ") || "Flight";
  const leaves = s(d.departure_time) ?? hm(c.start_time);
  return `${name}${route ? ` ${route}` : ""}${leaves ? `, departs ${leaves}` : ""}`;
}

/** Notes cut at a sentence, else a word, never mid-word (Muse: "Att…" lost the rest). */
export function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const sentence = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
  if (sentence > max * 0.5) return cut.slice(0, sentence + 1);
  const word = cut.lastIndexOf(" ");
  return (word > 0 ? cut.slice(0, word) : cut).replace(/[,;:]$/, "") + "…";
}

export function planFor(cards: TodayCard[]) {
  return cards.filter(counts).sort(agendaOrder).map((c) => {
    const d = det(c);
    return {
      card_id: c.id,
      time: hm(cardTimes(c).start),
      title: title(c),
      ...(c.place?.address ? { address: c.place.address } : {}),
      // Always said (4 Dec 2026, Muse's test): absent read as "unknown". false = not marked booked in Roam.
      booked: c.confirmed === true,
      ...(s(d.confirmation) ? { confirmation: s(d.confirmation) } : {}),
      ...(s(d.notes) ? { notes: clip(s(d.notes)!, 400) } : {}),
    };
  });
}

/**
 * The things to say out loud about one day. `when` is "today" or "tomorrow", so a line reads
 * the way the AI will say it. `stays` are every stay card on the trip (a check-out is on a later
 * day than the card).
 */
export function headsUpFor(when: "today" | "tomorrow", day: TodayDay, cards: TodayCard[], stays: TodayCard[], lastDate: string, weather: DayWeather | null): string[] {
  const out: string[] = [];
  const on = cards.filter(counts).sort(agendaOrder);

  for (const c of on.filter(isFlight)) out.push(`${flightLine(c)} ${when}.`);
  for (const c of stays) {
    if (det(c).check_out === day.date) out.push(`Check out of ${title(c)} ${when}.`);
  }
  for (const c of on.filter((x) => isStay(x) && x.day_id === day.id)) {
    const at = hm(cardTimes(c).start);
    out.push(`Check in to ${title(c)} ${when}${at ? ` from ${at}` : ""}.`);
  }
  for (const c of on) {
    if (!c.start_time || isFlight(c) || isStay(c)) continue;
    const sig = getOpeningHoursConflict(c.place?.hours, day.date, c.start_time, c.place?.sub_type ?? null, c.end_time);
    if (!sig) continue;
    const { lead, tail } = hoursClash(sig);
    // Google's hours, saved when the place was added, can be another season's (Parco di Pinocchio:
    // November's weekends-only hours read as "closed Tuesday" in August). Said as Google's, never as fact.
    out.push(`${title(c)} (${hm(c.start_time)}): Google's hours say ${lead}${tail}. Hours can change with the season; check before you go.`);
  }
  if (weather?.rain_chance != null && weather.rain_chance >= 60) out.push(`Rain likely ${when} (${weather.rain_chance}%).`);
  if (day.date === lastDate) out.push(`${when === "today" ? "Today" : "Tomorrow"} is the last day of the trip.`);
  return out;
}

export function dayOut(when: "today" | "tomorrow", day: TodayDay | null, cards: TodayCard[], stays: TodayCard[], lastDate: string, weather: DayWeather | null) {
  if (!day) return null;
  const mine = cards.filter((c) => c.day_id === day.id);
  return {
    date: day.date,
    day: day.day_number,
    ...(day.theme ? { title: day.theme } : {}),
    ...(weather ? { weather } : {}),
    plan: planFor(mine),
    heads_up: headsUpFor(when, day, mine, stays, lastDate, weather),
  };
}

/** The trip that is on today, else the next one to start. Dates are YYYY-MM-DD. */
export function pickTrip<T extends { start_date: string; end_date: string }>(trips: T[], today: string): { trip: T; underway: boolean } | null {
  const on = trips.filter((t) => t.start_date <= today && today <= t.end_date).sort((a, b) => b.start_date.localeCompare(a.start_date))[0];
  if (on) return { trip: on, underway: true };
  const next = trips.filter((t) => t.start_date > today).sort((a, b) => a.start_date.localeCompare(b.start_date))[0];
  return next ? { trip: next, underway: false } : null;
}

export function addDays(d: string, n: number): string {
  return new Date(Date.parse(d + "T00:00:00Z") + n * 86_400_000).toISOString().slice(0, 10);
}
