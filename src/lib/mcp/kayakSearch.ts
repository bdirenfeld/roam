/**
 * The connector's search_hotels and search_cars (1 Dec 2026, Brennan: after flights worked in Muse,
 * "it can't do hotel and cars"): KAYAK searches for a trip, cut to the few that make sense, each with
 * KAYAK's link to the seller. Search only — nothing is booked or paid here; the traveller books through
 * book.url and the AI then adds it with add_stay / add_car_rental. Same switch, key and host as
 * search_flights (lib/mcp/flightSearch); the reading of KAYAK's answers is in lib/kayak.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { FlightSearchError, kayak, kayakClient, code, passengers, wait, type Kayak, type Trip } from "./flightSearch";
import { hotelRooms, hotelOptions, pickHotels, cheapestRate, type KayakHotelList, type KayakHotelDetail } from "@/lib/kayak/hotels";
import { carStart, carOptions, pickCars, underCapacity, type KayakCars, type CarOption } from "@/lib/kayak/cars";

type Env = Record<string, string | undefined>;
type Args = Record<string, unknown>;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const nightsBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
const testNote = (k: Kayak) => (k.sandbox ? "TEST DATA: KAYAK sandbox, prices and places are made up — don't show them to the traveller as real. " : "");
function day(a: Args, n: string, dflt: string): string {
  const v = a[n];
  if (v == null) return dflt;
  if (typeof v !== "string" || !ISO.test(v)) throw new FlightSearchError(`${n} must be YYYY-MM-DD`);
  return v;
}
async function party(db: SupabaseClient, t: Trip, a: Args) {
  const { data } = await db.from("trips").select("party_ages").eq("id", t.id).maybeSingle();
  const pax = passengers(t.party_size, (data as { party_ages?: number[] | null } | null)?.party_ages ?? null, { adults: a.adults, child_ages: a.child_ages });
  return { adults: pax.filter((p) => p.age == null).length, kids: pax.filter((p) => p.age != null).map((p) => p.age as number) };
}

export async function searchHotels(db: SupabaseClient, t: Trip, a: Args, env: Env = process.env, client: { ip?: string | null } = {}, pollMs = 1500) {
  const k = kayakClient(env, client.ip);
  const checkIn = day(a, "check_in_date", t.start_date), checkOut = day(a, "check_out_date", t.end_date);
  const nights = nightsBetween(checkIn, checkOut);
  if (nights < 1) throw new FlightSearchError("check_out_date must be after check_in_date");
  const near = typeof a.near === "string" && a.near.trim() ? a.near.trim() : null;
  // Where: a neighbourhood or town the AI names, else the trip's own map point, else its name.
  let destination: string | null = null;
  if (near || t.destination_lat == null || t.destination_lng == null) {
    const term = near ?? (t.destination ?? "").split(",")[0].trim();
    if (term) {
      const ac = await kayak<{ results?: { entityKey?: string }[] }>(k, `/api/affiliate/autocomplete/v1/hotels?searchTerm=${encodeURIComponent(term)}`).catch(() => null);
      destination = ac?.results?.find((r) => r.entityKey)?.entityKey ?? null;
    }
  }
  if (!destination && t.destination_lat != null && t.destination_lng != null) destination = `klatlon:${t.destination_lat},${t.destination_lng}`;
  if (!destination) throw new FlightSearchError(`Couldn't place ${near ?? t.destination ?? "the trip"} for a hotel search: give near (a town or neighbourhood).`);
  const who = await party(db, t, a);
  // KAYAK finds next to nothing for five in one room (sandbox, 1 Dec 2026): unless told, four to a room.
  const rooms = hotelRooms(who.adults, who.kids, Number.isInteger(a.rooms) ? (a.rooms as number) : Math.ceil((who.adults + who.kids.length) / 4));
  const minStars = Number.isInteger(a.min_stars) ? Math.min(5, Math.max(1, a.min_stars as number)) : undefined;
  const q = `/api/3.0/hotels?destination=${encodeURIComponent(destination)}&checkin=${checkIn}&checkout=${checkOut}&rooms=${encodeURIComponent(rooms)}&pageSize=100&responseOptions=images`
    + (minStars ? `&starRating=${Array.from({ length: 6 - minStars }, (_, i) => minStars + i).join("|")}` : "") + (env.KAYAK_CURRENCY ? `&currencyCode=${env.KAYAK_CURRENCY}` : "");
  let list = await kayak<KayakHotelList>(k, q);
  const until = Date.now() + 25_000;
  while (!list.isComplete && Date.now() < until) { await wait(pollMs); list = await kayak<KayakHotelList>(k, q); }
  const all = hotelOptions(list);
  const picks = pickHotels(all, { minStars, max: Number.isInteger(a.max_results) ? (a.max_results as number) : 5 });
  // The whole-stay price and the booking link: one call per hotel shown, side by side.
  const rates = await Promise.all(picks.map(async (h) => {
    const dq = `/api/3.0/hotel?hotel=${encodeURIComponent(h.key)}&checkin=${checkIn}&checkout=${checkOut}&rooms=${encodeURIComponent(rooms)}` + (env.KAYAK_CURRENCY ? `&currencyCode=${env.KAYAK_CURRENCY}` : "");
    try {
      let d = await kayak<KayakHotelDetail>(k, dq);
      const stop = Date.now() + 12_000;
      while (!d.isComplete && Date.now() < stop) { await wait(Math.min(pollMs, 1000)); d = await kayak<KayakHotelDetail>(k, dq); }
      return { rate: cheapestRate(d), currency: d.currencyCode ?? list.currencyCode ?? "USD" };
    } catch { return { rate: null, currency: list.currencyCode ?? "USD" }; }
  }));
  return {
    search: { near: near ?? t.destination, check_in_date: checkIn, check_out_date: checkOut, nights, guests: { adults: who.adults, ...(who.kids.length ? { children: who.kids } : {}) }, rooms: rooms.split("|").length, ...(minStars ? { min_stars: minStars } : {}) },
    hotels_seen: all.length,
    options: picks.map((h, i) => {
      const r = rates[i].rate, cur = rates[i].currency;
      const total = r ? Math.round(r.total) : Math.round(h.nightly * nights);
      return {
        why: h.why.join(", "), name: h.name, stars: h.stars, guest_rating: h.rating != null ? `${h.rating}/10 (${h.reviews} reviews)` : null, address: h.address, photo: h.photo,
        price: { total, per_night: Math.round(total / nights), currency: cur, covers: `${nights} night${nights > 1 ? "s" : ""}, everyone`, ...(r ? {} : { from: true }) },
        room: r?.room ?? null, free_cancellation: r?.freeCancellation ?? null, pay_later: r?.payLater ?? null,
        book: { url: r?.url ?? null, seller: r?.seller ?? null },
        add_stay: { query: [h.name, h.address].filter(Boolean).join(", "), check_in_date: checkIn, check_out_date: checkOut, cost: total, cost_per: "party", currency: cur },
      };
    }),
    note: testNote(k) + (picks.length
      ? "Prices from KAYAK for the whole stay and everyone in it. Nothing is booked: the traveller books the one they choose through its book.url (the price there can differ a little), then add it to the trip with add_stay."
      : "No hotels came back. Try other dates, fewer stars, or near another town."),
  };
}

export async function searchCars(db: SupabaseClient, userId: string, t: Trip, a: Args, env: Env = process.env, client: { ip?: string | null } = {}, pollMs = 1500) {
  const k = kayakClient(env, client.ip);
  const { data: me } = await db.from("users").select("home_airport").eq("id", userId).maybeSingle();
  const home = code((me as { home_airport?: string } | null)?.home_airport);
  // Where: an airport code or a place the AI names, else where the trip's flights land, else its name.
  let pickup: { type: "airport" | "city"; value: string } | null = null;
  const asked = typeof a.pickup === "string" ? a.pickup.trim() : "";
  if (code(asked)) pickup = { type: "airport", value: code(asked)! };
  if (!pickup && !asked) {
    const { data } = await db.from("cards").select("details").eq("trip_id", t.id).not("archived", "is", true);
    for (const r of (data ?? []) as { details: Record<string, unknown> | null }[]) {
      const c = code(r.details?.arriving_at);
      if (c && c !== home) { pickup = { type: "airport", value: c }; break; }
    }
  }
  if (!pickup) {
    const term = asked || (t.destination ?? "").split(",")[0].trim();
    if (term) {
      const ac = await kayak<{ results?: { iataCode?: string; cityId?: number | string; primaryPlaceType?: string }[] }>(k, `/api/affiliate/autocomplete/v1/cars?searchTerm=${encodeURIComponent(term)}`).catch(() => null);
      const hit = ac?.results?.[0];
      if (hit?.primaryPlaceType === "airport" && code(hit.iataCode)) pickup = { type: "airport", value: code(hit.iataCode)! };
      else if (hit?.cityId != null) pickup = { type: "city", value: String(hit.cityId) };
    }
  }
  if (!pickup) throw new FlightSearchError(`Couldn't tell where to pick the car up: give pickup (an airport code like PSA, or a town).`);
  const pickupDate = day(a, "pickup_date", t.start_date), dropoffDate = day(a, "dropoff_date", t.end_date);
  if (dropoffDate < pickupDate) throw new FlightSearchError("dropoff_date is before pickup_date");
  const pickupTime = typeof a.pickup_time === "string" ? a.pickup_time : "12:00", dropoffTime = typeof a.dropoff_time === "string" ? a.dropoff_time : "10:00";
  const who = await party(db, t, a);
  const seats = Number.isInteger(a.min_seats) ? (a.min_seats as number) : Math.min(9, who.adults + who.kids.length);
  const resultParameters = { priceMode: "total", pageSize: 200, ...(env.KAYAK_CURRENCY ? { currency: env.KAYAK_CURRENCY } : {}) };
  const POLL = "/i/api/affiliate/search/car/v1/poll";
  let res = await kayak<KayakCars>(k, POLL, { ...carStart({ pickup, pickupDate, pickupTime, dropoffDate, dropoffTime }), resultParameters });
  const searchId = res.searchId, cluster = res.cluster;
  const until = Date.now() + 30_000;
  while (res.status !== "complete" && searchId && Date.now() < until) {
    await wait(pollMs);
    res = await kayak<KayakCars>(k, `${POLL}?cluster=${encodeURIComponent(cluster ?? "")}`, { searchId, resultParameters });
  }
  const all = carOptions(res);
  const picks = pickCars(all, { seats, automaticOnly: a.automatic_only === true, max: Number.isInteger(a.max_results) ? (a.max_results as number) : 5 });
  // Nothing seats everyone: say so, and show the biggest smaller cars apart, flagged, never ranked.
  const short = picks.length ? [] : underCapacity(all, { seats, automaticOnly: a.automatic_only === true });
  const days = res.days || Math.max(1, nightsBetween(pickupDate, dropoffDate));
  const carOut = (c: CarOption) => ({
    why: c.why.join(", "), car: c.car, type: c.type, seats: c.seats, bags: c.bags, transmission: c.automatic == null ? null : c.automatic ? "automatic" : "manual",
    agency: c.agency, pickup_at: c.pickupAt, in_terminal: c.inTerminal, free_cancellation: c.freeCancellation, pay_at_pickup: c.payAtPickup, unlimited_km: c.unlimitedKm,
    price: { total: Math.round(c.price), per_day: Math.round(c.price / days), currency: c.currency, covers: `${days} day${days > 1 ? "s" : ""}` },
    book: { url: c.bookingUrl, seller: c.seller },
  });
  const biggest = Math.max(0, ...all.map((c) => c.seats ?? 0));
  return {
    search: { pickup: pickup.type === "airport" ? pickup.value : asked || t.destination, pickup_date: pickupDate, pickup_time: pickupTime, dropoff_date: dropoffDate, dropoff_time: dropoffTime, seats_needed: seats, ...(a.automatic_only === true ? { automatic_only: true } : {}) },
    cars_seen: all.length,
    options: picks.map((c) => ({
      ...carOut(c),
      add_car_rental: { query: [c.agency, c.pickupAt].filter(Boolean).join(", ") || `${pickup.value} car rental`, pickup_date: pickupDate, pickup_time: pickupTime, dropoff_date: dropoffDate, car_class: [c.type, c.car].filter(Boolean).join(": "), cost: Math.round(c.price), cost_per: "party", currency: c.currency },
    })),
    ...(short.length ? { under_capacity: short.map((c) => ({ ...carOut(c), under_capacity: true, seats_short: seats - (c.seats ?? 0) })) } : {}),
    note: testNote(k) + (picks.length
      ? `Every option seats at least ${seats}. Prices from KAYAK for the whole rental. Nothing is booked: the traveller books the one they choose through its book.url, then add it to the trip with add_car_rental. Pick-up time defaults to noon: if the trip has a flight landing, search again with pickup_time an hour after it lands.`
      : !all.length
        ? "No cars came back. Try other dates or another pick-up place."
        : `No cars found that seat ${seats}: KAYAK returned ${all.length} car${all.length > 1 ? "s" : ""}${biggest ? `, the biggest seating ${biggest}` : ""}. Tell the traveller that plainly. `
          + (short.length ? "The cars under under_capacity do NOT fit the party; never present one as a recommendation. " : "")
          + "Ways forward: two cars, an airport pick-up (airports carry most minivans), other dates, or a seat count the traveller confirms."),
  };
}
