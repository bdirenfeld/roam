/**
 * The connector's search_tours (2 Dec 2026, Brennan: after flights, hotels and cars, "do as much as you
 * can" on tours): Viator tours and activities for a trip, cut to the few that make sense, each with
 * Viator's link (Roam's affiliate link, 8% commission) where the traveller books it. Search only:
 * nothing is booked or paid here; the AI then puts the chosen one on the trip with add_tour.
 *
 * Off unless VIATOR_API_KEY is set (Brennan's production key, Basic Access, partners.viator.com →
 * Tools → API Access). VIATOR_API_HOST may point at the sandbox; VIATOR_CURRENCY defaults to CAD.
 * Viator's terms: its content is only for sending people to Viator through the affiliate link, and must
 * not be put where search engines index it, so it stays in the connector's answers.
 * The reading of Viator's answers is in lib/viator/tours.
 */
import { FlightSearchError, type Trip } from "./flightSearch";
import { destinationQuery, toursQuery, tourOptions, pickTours, type ViatorSearch } from "@/lib/viator/tours";

type Env = Record<string, string | undefined>;
type Args = Record<string, unknown>;
export const VIATOR_PRODUCTION = "https://api.viator.com/partner";
const ISO = /^\d{4}-\d{2}-\d{2}$/;

export function tourSearchOn(env: Env = process.env): boolean {
  return !!env.VIATOR_API_KEY?.trim();
}

async function viator(env: Env, body: unknown): Promise<ViatorSearch> {
  const key = env.VIATOR_API_KEY?.trim();
  if (!key) throw new FlightSearchError("Tour search isn't configured on the server.");
  const host = (env.VIATOR_API_HOST?.trim() || VIATOR_PRODUCTION).replace(/\/$/, "");
  const r = await fetch(`${host}/search/freetext`, {
    method: "POST", cache: "no-store",
    headers: { "exp-api-key": key, accept: "application/json;version=2.0", "accept-language": "en-US", "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => null) as (ViatorSearch & { message?: string; code?: string }) | null;
  if (!r.ok || !j) throw new FlightSearchError(`Viator didn't answer (${j?.message ?? j?.code ?? `HTTP ${r.status}`}).`);
  return j;
}

function day(a: Args, n: string, dflt: string): string {
  const v = a[n];
  if (v == null) return dflt;
  if (typeof v !== "string" || !ISO.test(v)) throw new FlightSearchError(`${n} must be YYYY-MM-DD`);
  return v;
}

export async function searchTours(t: Trip, a: Args, env: Env = process.env) {
  const what = typeof a.query === "string" && a.query.trim() ? a.query.trim() : null;
  const near = typeof a.near === "string" && a.near.trim() ? a.near.trim() : null;
  const place = near ?? (t.destination ?? "").split(",")[0].trim();
  if (!place) throw new FlightSearchError("Couldn't tell where to look for tours: give near (a town or city).");
  const from = day(a, "from_date", t.start_date), to = day(a, "to_date", t.end_date);
  if (to < from) throw new FlightSearchError("to_date is before from_date");
  const currency = (env.VIATOR_CURRENCY?.trim() || "CAD").toUpperCase();
  const maxHours = typeof a.max_hours === "number" && a.max_hours > 0 ? a.max_hours : null;

  // Where: Viator's own destination for the place, so "boat" means boats there, not anywhere.
  const dest = (await viator(env, destinationQuery(place))).destinations?.results?.find((d) => d.id != null) ?? null;
  const res = await viator(env, toursQuery({
    term: what ?? place, destinationId: dest?.id != null ? String(dest.id) : null, from, to, currency,
    ...(maxHours ? { maxMinutes: Math.round(maxHours * 60) } : {}),
  }));
  const all = tourOptions(res);
  const picks = pickTours(all, { max: Number.isInteger(a.max_results) ? (a.max_results as number) : 5, privateOnly: a.private_only === true });
  const people = Math.max(1, t.party_size ?? 1);
  return {
    search: { ...(what ? { query: what } : {}), near: dest?.name ?? place, from_date: from, to_date: to, ...(maxHours ? { max_hours: maxHours } : {}), ...(a.private_only === true ? { private_only: true } : {}) },
    tours_seen: res.products?.totalCount ?? all.length,
    options: picks.map((p) => ({
      why: p.why.join(", "), title: p.title, about: p.summary, length: p.length,
      guest_rating: p.rating != null ? `${p.rating.toFixed(1)}/5 (${p.reviews} reviews)` : null,
      price: { from_per_person: Math.round(p.price), ...(p.wasPrice ? { was: Math.round(p.wasPrice) } : {}), currency: p.currency, party_estimate: Math.round(p.price * people), covers: `from-price per adult; estimate for ${people}` },
      free_cancellation: p.freeCancellation, likely_to_sell_out: p.likelyToSellOut, private: p.privateTour, instant_confirmation: p.instant, photo: p.photo,
      book: { url: p.url, seller: "Viator" },
      // add_tour, not add_places (5 Dec 2026): Google rarely has an excursion by name, so the AI made notes.
      add_tour: { title: p.title, near: dest?.name ?? place, book_url: p.url, ...(p.photo ? { photo: p.photo } : {}), cost: Math.round(p.price), cost_per: "person", currency: p.currency, notes: `Viator ${p.code}${p.length ? ` · ${p.length}` : ""}` },
    })),
    note: picks.length
      ? "From-prices from Viator, per adult (children are often less; the exact price shows on Viator for the date chosen). Nothing is booked: the traveller books the one they choose through its book.url — keep that link as it is, it's Roam's — then put it on its day with add_tour (each option carries its add_tour settings; add date and times)."
      : `No tours came back${what ? ` for "${what}"` : ""}. Try other words, other dates, or near another town.`,
  };
}
