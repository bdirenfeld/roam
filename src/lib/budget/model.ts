/**
 * Journey estimate — the costing model behind the Estimate screen.
 *
 * Nine lines, deliberately. The screen exists to let you assess a journey at a
 * glance and adjust the numbers, not to account for it — so every row is the
 * same shape, unit cost × count, and both are editable. Nothing is derived and
 * locked: the party size and the nights are seeded from the journey but can be
 * typed over, because changing them here is faster than navigating to Settings
 * to find out what they are.
 *
 * Two groups: the costs every journey carries, and the ones only some do.
 * Rows with a tick keep their numbers when unticked and simply drop out.
 *
 * 13 Oct 2026 (Brennan): Car hire moved into Standard, keeping its tick.
 * Restaurants and Groceries sit under one Food row. Gifts and Tourist tax were
 * taken out ("contingency would cover that"); Additional is Dog boarding plus
 * lines you name yourself. A saved Gifts figure becomes one of those lines
 * (migrateAssumptions), so no journey's total moved.
 *
 * Everything is in home currency. Excursions is seeded from the costed cards —
 * converted once, on the server, at the journey's stored rate — and is then an
 * ordinary editable number like every other line. That is the whole of the FX
 * story on this screen: one conversion, out of sight, on a figure you can
 * overwrite.
 *
 * Points are a single deduction rather than a per-line toggle. Card points are
 * fungible cash — they can cover part of a fare, all of it, or the villa — so a
 * tick on one row would force a false choice.
 */

import type { BookedHome } from "./booked";
import { homeSymbol } from "./currency";

export type Confidence = "quoted" | "estimated" | "placeholder";

/** The shape written onto `cards.details.budget` by the trip-planning skill. */
export interface CardBudget {
  amount: number;
  currency?: string;
  per?: "party" | "person";
  operator?: string;
  basis?: string;
  confidence?: Confidence;
}

/** A cost you named yourself under Additional: one figure, no × count. */
export interface CustomLine {
  id: string;
  label: string;
  amount: number;
}

export interface Assumptions {
  // Counts, seeded from the journey but editable here.
  people: number;
  nights: number;
  days: number;

  // Standard
  flightPerPerson: number;
  nightlyRate: number;
  groceriesPerDay: number;
  perMealOut: number;
  mealsOut: number;
  /** Seeded from the costed cards, then yours to overwrite. */
  excursionsTotal: number;
  /**
   * A cruise's fare per person for the sailing (27 Sep 2026). Its own number,
   * not the hotel rate read differently: switching the journey to a cruise
   * turned a $480-a-night villa rate into a $480 fare.
   */
  cruiseFarePerPerson: number;

  /** Standard, with a tick. */
  carEnabled: boolean;
  carDayRate: number;

  // Additional
  dogEnabled: boolean;
  dogNightlyRate: number;
  dogNights: number;
  /** Lines you added and named. Absent on budgets saved before 13 Oct 2026. */
  customLines?: CustomLine[];

  contingencyPct: number;
  /** Dollars covered by card points, deducted from the total. */
  pointsCredit: number;

  // Splitting the journey between two households (Brennan, 19 Sep 2026: his
  // parents join Tuscany and he cannot tell what they cost versus his five).
  // Off until someone is travelling with you: `guestPeople` above zero is the
  // switch, so there is no separate tick to forget.
  /** Travellers in the second household. `people` stays the whole party. */
  guestPeople: number;
  /**
   * What the guests cover of the lines one household cannot split by head —
   * the villa, the car. Per-person lines ignore this and divide by headcount;
   * the dog and the gifts are never theirs. A third by default because that is
   * the shape of the conversation, not a rule.
   */
  guestSharePct: number;
  /** The exchange rate was typed by hand (kept), not taken from the market (refreshed daily). */
  fxTyped?: boolean;
  /** The nights were typed on the Budget page; otherwise they follow the stays (lib/budget/stayNights, 12 Dec 2026). */
  nightsTyped?: boolean;
  /** Prices typed as 0: not needed, so a suggestion leaves them alone (22 Dec 2026). The car and the dog say it with their own switches. */
  notNeeded?: PriceKey[];
}

/** The unit prices a suggestion can fill, and a cruise's fare. */
export type PriceKey = "flightPerPerson" | "nightlyRate" | "groceriesPerDay" | "perMealOut" | "carDayRate" | "dogNightlyRate" | "cruiseFarePerPerson";

const SWITCH: Partial<Record<PriceKey, "carEnabled" | "dogEnabled">> = { carDayRate: "carEnabled", dogNightlyRate: "dogEnabled" };

/**
 * A price typed on the Budget page. There are no ticks (22 Dec 2026, Brennan: "do we need check boxes if
 * the cost is zero?"): typing 0 takes the line off, typing a price brings it back. `typed` false puts an
 * old figure back without saying anything about whether it is needed.
 */
export function withPrice(a: Assumptions, key: PriceKey, v: number, typed = true): Assumptions {
  const next = { ...a, [key]: v };
  const sw = SWITCH[key];
  if (sw) return v > 0 ? { ...next, [sw]: true } : typed ? { ...next, [sw]: false } : next;
  const others = (a.notNeeded ?? []).filter((k) => k !== key);
  const list = v === 0 && typed ? [...others, key] : others;
  return list.length || a.notNeeded ? { ...next, notNeeded: list } : next;
}

/** Prices still blank: not priced, and not said to be unneeded. */
export function blankPrices(a: Assumptions): PriceKey[] {
  const keys: PriceKey[] = ["flightPerPerson", "nightlyRate", "groceriesPerDay", "perMealOut", "carDayRate", "dogNightlyRate"];
  return keys.filter((k) => a[k] === 0 && !(a.notNeeded ?? []).includes(k) && (!SWITCH[k] || a[SWITCH[k]!]));
}

export interface EstimateLine {
  key: string;
  label: string;
  group: "standard" | "additional";
  amount: number;
  unit: number;
  unitKey: keyof Assumptions;
  count: number;
  countKey: keyof Assumptions;
  /** Word after the count box — "people", "nights", "days". */
  countLabel: string;
  enabled: boolean;
  enabledKey?: keyof Assumptions;
  /** Shown folded under one parent row ("food": Restaurants, Groceries). */
  parent?: "food";
  /** A line you named yourself (Assumptions.customLines). */
  customId?: string;
  /** A flat sum: one editable figure, no × count. */
  lump?: boolean;
  /** Where a lump figure came from, shown where the count would be. */
  hint?: string;
  /**
   * How this line divides when two households travel together.
   * `person` — everyone pays for themselves, so it splits by headcount.
   * `shared` — one bill for the whole party; the guests' share is a percentage.
   * `ours`   — never the guests' (the dog, the gifts you are buying).
   */
  share: ShareBasis;
  /**
   * Real money in this line (6 Oct 2026, lib/budget/booked): the part of
   * `amount` that was paid. Equal to `amount` when the line is all booked;
   * less for stays partly booked (the open nights are still estimated).
   */
  booked?: number;
  /** "Booked", or "Booked · 4 of 6 nights". */
  bookedNote?: string;
}

export type ShareBasis = "person" | "shared" | "ours";

/** What each household owes. */
export interface Split {
  /** Travellers in each household. */
  usPeople: number;
  guestPeople: number;
  us: number;
  guests: number;
}

export interface Estimate {
  lines: EstimateLine[];
  subtotal: number;
  contingency: number;
  pointsCredit: number;
  total: number;
  perPerson: number;
  perDay: number;
  uncostedExcursions: number;
  rolledExcursionCount: number;
  /** Present only while someone is travelling with you. */
  split?: Split;
  /** Real money in the total (flights, stays, car paid); 0 when none. */
  booked: number;
  /** The rest of the total: still an estimate. */
  estimated: number;
}

const money = (n: number) => Math.round(n);

export function defaultAssumptions(
  partySize: number,
  nights: number,
  /** The journey is at home (within ~80 km): no car hire, no boarding for the dog. */
  home = false,
  /** A city with a metro: car hire starts off (Tokyo carried $1,430 of it before). */
  metro = false,
  /**
   * What this person chose on their last journey's budget (27 Sep 2026). Dog
   * boarding was on for everyone — Brennan's family, a tester with no dog,
   * eight friends in Nashville. Nothing to go on means off.
   */
  habits: { dog?: boolean } = {},
): Assumptions {
  return {
    // Counts are true — they come from the journey. Prices are left unset:
    // a seeded price looks researched, anchors whatever you type next, and
    // months later reads as fact. The counts alone give each row its shape.
    people: partySize,
    nights,
    days: nights,

    flightPerPerson: 0,
    nightlyRate: 0,
    groceriesPerDay: 0,
    perMealOut: 0,
    // Every other night out; a third was low for how this family travels.
    mealsOut: Math.max(2, Math.round(nights / 2)),
    excursionsTotal: 0,
    cruiseFarePerPerson: 0,

    // Smart rather than arbitrary: a multi-night journey almost always needs a
    // car and leaves the dog behind.
    carEnabled: !home && !metro && nights >= 2,
    carDayRate: 0,
    dogEnabled: !home && nights >= 1 && habits.dog === true,
    dogNightlyRate: 0,
    dogNights: nights + 1,
    customLines: [],

    contingencyPct: 10,
    pointsCredit: 0,

    // Nobody else is coming until you say so, and then a third of the villa is
    // the opening position rather than an answer.
    guestPeople: 0,
    guestSharePct: 33,
  };
}

/**
 * Budgets saved before 13 Oct 2026 carry Gifts and Tourist tax fields. A Gifts
 * line that was on and priced becomes a line of your own called "Gifts" with
 * the same figure (rate × days), so the total does not move; Tourist tax was
 * off on every saved budget and simply goes. Safe to run twice.
 */
export function migrateAssumptions(a: Assumptions): Assumptions {
  const legacy = a as Assumptions & {
    extrasEnabled?: boolean; extrasPerDay?: number;
    touristTaxEnabled?: boolean; touristTaxPerNight?: number;
  };
  const { extrasEnabled, extrasPerDay, touristTaxEnabled, touristTaxPerNight, ...rest } = legacy;
  void touristTaxEnabled; void touristTaxPerNight;
  const lines = [...(rest.customLines ?? [])];
  const gifts = extrasEnabled ? money((extrasPerDay ?? 0) * Math.max(rest.days, 0)) : 0;
  if (gifts > 0 && !lines.some((l) => l.id === "gifts")) {
    lines.unshift({ id: "gifts", label: "Gifts", amount: gifts });
  }
  return { ...rest, customLines: lines };
}

/**
 * Card budgets carry their own currency; this is the one place FX applies.
 * `home` is the person's own currency (lib/budget/currency homeCurrencyFor):
 * a budget already in it needs no rate. The name says CAD for history.
 */
export function cardBudgetToCad(
  b: CardBudget,
  partySize: number,
  fxToCad: number,
  home = "CAD",
): number {
  const base = b.per === "person" ? b.amount * partySize : b.amount;
  const rate = !b.currency || b.currency === home ? 1 : fxToCad;
  return base * rate;
}

/**
 * Divide a computed journey between the two households.
 *
 * Per-person lines go by headcount, shared lines by the guests' percentage,
 * and "ours" lines never move. Contingency is a proportion of the whole, so
 * each household carries it in the ratio of its own subtotal. Points are not
 * apportioned at all — they are yours, and they come off your side.
 *
 * `us + guests` equals the total exactly, which is the only property worth
 * guaranteeing here: two figures that do not add up to the number above them
 * are worse than no split at all.
 */
export function splitTotals(
  lines: EstimateLine[],
  a: Assumptions,
  contingency: number,
  pointsCredit: number,
): Split {
  const guestPeople = Math.max(0, Math.min(a.guestPeople, Math.max(a.people, 0)));
  const usPeople = Math.max(a.people, 0) - guestPeople;
  const headcount = usPeople + guestPeople;
  // Nobody travelling with you owes nothing, whatever the percentage says —
  // otherwise a leftover 33% keeps charging a household that isn't coming.
  const guestPct = guestPeople === 0
    ? 0
    : Math.max(0, Math.min(a.guestSharePct, 100)) / 100;

  let guestBase = 0;
  let base = 0;
  for (const l of lines) {
    if (!l.enabled) continue;
    base += l.amount;
    if (l.share === "person") {
      // No headcount means nobody to divide between; the line stays ours.
      guestBase += headcount > 0 ? (l.amount * guestPeople) / headcount : 0;
    } else if (l.share === "shared") {
      guestBase += l.amount * guestPct;
    }
  }

  // Contingency is a proportion of the whole, so both households carry it in
  // the ratio of their own subtotal. Points are NOT — they are yours, earned on
  // your card, and spreading them across both households quietly hands your
  // guests a discount you paid for. They come off your side first (Brennan,
  // 19 Sep 2026: $1,810 of his points had landed on his parents' total).
  const guestContingency = base > 0 ? (contingency * guestBase) / base : 0;
  const guestGross = guestBase + guestContingency;
  const usGross = base + contingency - guestGross;

  // Only if the credit is bigger than your entire share does the remainder
  // reach theirs — otherwise a large redemption would take you below zero.
  const usCredit = Math.min(Math.max(pointsCredit, 0), Math.max(usGross, 0));
  const guestCredit = Math.max(pointsCredit, 0) - usCredit;

  const total = money(base + contingency - pointsCredit);
  const guests = money(guestGross - guestCredit);

  return { usPeople, guestPeople, guests, us: total - guests };
}

/**
 * Real amounts over the estimate (6 Oct 2026). Flights and the car become what
 * was paid; accommodation becomes what was paid plus the nightly rate for the
 * nights still open (the journey's nights less the paid ones). A booked car is
 * counted even if the line was switched off. A cruise's fare line is left alone.
 */
export function withBooked(lines: EstimateLine[], a: Assumptions, booked: BookedHome | undefined): EstimateLine[] {
  if (!booked) return lines;
  return lines.map((l) => {
    if (l.key === "flights" && booked.flights != null) {
      return { ...l, amount: booked.flights, booked: booked.flights, bookedNote: "Booked" };
    }
    if (l.key === "car" && booked.car != null) {
      return { ...l, amount: booked.car, enabled: true, booked: booked.car, bookedNote: "Booked" };
    }
    if (l.key === "accommodation" && l.unitKey === "nightlyRate" && booked.accommodation) {
      const { paid, nightsPaid, nights } = booked.accommodation;
      const open = Math.max(0, nights - nightsPaid);
      return {
        ...l,
        amount: money(paid + a.nightlyRate * open),
        count: open,
        booked: paid,
        bookedNote: open === 0 ? "Booked" : `Booked · ${nightsPaid} of ${nights} nights`,
      };
    }
    return l;
  });
}

/**
 * A cruise's budget (27 Sep 2026): the ship is the hotel and most of the
 * meals, and the port taxes are in the fare. Accommodation becomes the fare
 * per person; groceries and car hire go. The hotel rate is left
 * alone, so switching back to a land journey gets it back.
 */
export function cruiseLines(lines: EstimateLine[], a: Assumptions): EstimateLine[] {
  const people = Math.max(a.people, 0);
  return lines
    .filter((l) => l.key !== "groceries" && l.key !== "car")
    .map((l) => l.key !== "accommodation" ? l : {
      ...l, label: "Cruise fare", share: "person", amount: money(a.cruiseFarePerPerson * people),
      unit: a.cruiseFarePerPerson, unitKey: "cruiseFarePerPerson",
      count: a.people, countKey: "people", countLabel: "people",
    });
}

export function compute(
  a: Assumptions,
  opts: { uncostedExcursions: number; rolledExcursionCount: number; cruise?: boolean; booked?: BookedHome },
): Estimate {
  // Counts multiply as typed — 0 travellers means $0 of flights (Brennan,
  // Sep 2026: "when you put flights to zero it still drives a cost"). The
  // clamp to 1 lives only under the per-person and per-day divisions.
  const people = Math.max(a.people, 0);
  const days = Math.max(a.days, 0);

  const base: EstimateLine[] = [
    {
      key: "flights",
      share: "person",
      label: "Flights",
      group: "standard",
      amount: money(a.flightPerPerson * people),
      unit: a.flightPerPerson,
      unitKey: "flightPerPerson",
      count: a.people,
      countKey: "people",
      countLabel: "people",
      enabled: true,
    },
    {
      key: "accommodation",
      share: "shared",
      label: "Accommodation",
      group: "standard",
      amount: money(a.nightlyRate * a.nights),
      unit: a.nightlyRate,
      unitKey: "nightlyRate",
      count: a.nights,
      countKey: "nights",
      countLabel: "nights",
      enabled: true,
    },
    {
      key: "car",
      share: "shared",
      label: "Car hire",
      group: "standard",
      amount: money(a.carEnabled ? a.carDayRate * days : 0),
      unit: a.carDayRate,
      unitKey: "carDayRate",
      count: a.days,
      countKey: "days",
      countLabel: "days",
      enabled: a.carEnabled,
      enabledKey: "carEnabled",
    },
    {
      key: "restaurants",
      share: "person",
      label: "Restaurants",
      group: "standard",
      parent: "food",
      amount: money(a.perMealOut * a.mealsOut),
      unit: a.perMealOut,
      unitKey: "perMealOut",
      count: a.mealsOut,
      countKey: "mealsOut",
      countLabel: "meals",
      enabled: true,
    },
    {
      key: "groceries",
      share: "person",
      label: "Groceries",
      group: "standard",
      parent: "food",
      amount: money(a.groceriesPerDay * days),
      unit: a.groceriesPerDay,
      unitKey: "groceriesPerDay",
      count: a.days,
      countKey: "days",
      countLabel: "days",
      enabled: true,
    },
    {
      key: "excursions",
      share: "person",
      label: "Excursions",
      group: "standard",
      amount: money(a.excursionsTotal),
      unit: a.excursionsTotal,
      unitKey: "excursionsTotal",
      count: 0,
      countKey: "excursionsTotal",
      countLabel: "",
      enabled: true,
      lump: true,
      // "4 of 9 without a cost" — one figure a reader can act on. The old
      // "from 5 cards · 4 uncosted" clipped and read as five cards in total.
      hint: opts.rolledExcursionCount + opts.uncostedExcursions > 0
        ? (opts.uncostedExcursions
            ? `${opts.uncostedExcursions} of ${opts.rolledExcursionCount + opts.uncostedExcursions} without a cost`
            : `all ${opts.rolledExcursionCount} priced`)
        : undefined,
    },
    {
      key: "dog",
      share: "ours",
      label: "Dog boarding",
      group: "additional",
      amount: money(a.dogEnabled ? a.dogNightlyRate * a.dogNights : 0),
      unit: a.dogNightlyRate,
      unitKey: "dogNightlyRate",
      count: a.dogNights,
      countKey: "dogNights",
      countLabel: "nights",
      enabled: a.dogEnabled,
      enabledKey: "dogEnabled",
    },
    // Lines you named yourself: one figure each, shared like the villa.
    ...(a.customLines ?? []).map((c): EstimateLine => ({
      key: `custom-${c.id}`,
      customId: c.id,
      share: "shared",
      label: c.label,
      group: "additional",
      amount: money(c.amount),
      unit: c.amount,
      unitKey: "customLines",
      count: 0,
      countKey: "customLines",
      countLabel: "",
      enabled: true,
      lump: true,
    })),
  ];
  const lines = withBooked(opts.cruise ? cruiseLines(base, a) : base, a, opts.booked);

  const subtotal = lines.reduce((s, l) => s + (l.enabled ? l.amount : 0), 0);
  const bookedSum = lines.reduce((s, l) => s + (l.enabled && l.booked != null ? l.booked : 0), 0);
  // A plain share of the whole trip, paid or not (Brennan, 23 Dec 2026: "it's just a buffer, right?").
  const contingency = money((subtotal * a.contingencyPct) / 100);
  // Points can't take the journey below zero, however good the redemption.
  const pointsCredit = Math.min(Math.max(a.pointsCredit, 0), subtotal + contingency);
  const total = subtotal + contingency - pointsCredit;

  return {
    lines,
    subtotal,
    contingency,
    pointsCredit,
    total,
    perPerson: money(total / Math.max(people, 1)),
    perDay: money(total / Math.max(days, 1)),
    uncostedExcursions: opts.uncostedExcursions,
    rolledExcursionCount: opts.rolledExcursionCount,
    // Absent unless someone is actually travelling with you, so the footer
    // stays a single number on every other journey.
    split: a.guestPeople > 0
      ? splitTotals(lines, a, contingency, pointsCredit)
      : undefined,
    booked: bookedSum,
    estimated: Math.max(0, total - bookedSum),
  };
}

/* ------------------------------------------------------------------ *
 * Suggestion
 *
 * Structure comes from the journey — distance, party size, nights, season.
 * The rates are priors: reasonable mid-market figures, not quotes. Each one
 * returns the basis it was derived from so the screen can answer "how did you
 * get that" months later.
 * ------------------------------------------------------------------ */

export interface Suggestion {
  values: Partial<Assumptions>;
  basis: Record<string, string>;
}

/** The origin when the person's Profile says nothing (lib/budget/homeOrigin). */
export const HOME = { lat: 43.6532, lng: -79.3832 }; // Toronto

export function greatCircleKm(
  aLat: number,
  aLng: number,
  bLat: number,
  bLng: number,
): number {
  const r = Math.PI / 180;
  return Math.round(
    Math.acos(
      Math.min(
        1,
        Math.sin(aLat * r) * Math.sin(bLat * r) +
          Math.cos(aLat * r) * Math.cos(bLat * r) * Math.cos((bLng - aLng) * r),
      ),
    ) * 6371,
  );
}

const near = (n: number, to: number) => Math.round(n / to) * to;

export function suggest(
  a: Assumptions,
  ctx: {
    distanceKm: number;
    peak: boolean;
    cruise?: boolean;
    /**
     * The priors below are Canadian-dollar figures. A person whose money is
     * elsewhere gets them in their own (7 Oct 2026): `home` is their currency,
     * `cadToHome` how many of it one Canadian dollar buys, `from` the city
     * the distance was measured from. Left out: CAD from Toronto, as before.
     */
    home?: string;
    cadToHome?: number;
    from?: string;
  },
): Suggestion {
  const people = Math.max(a.people, 1);
  const km = ctx.distanceKm;
  const k = ctx.cadToHome && ctx.cadToHome > 0 ? ctx.cadToHome : 1;
  const sym = homeSymbol(ctx.home ?? "CAD");
  // A prior in the person's money, rounded the way the CAD figure was.
  const hm = (cad: number, to: number) => near(cad * k, to);
  // A unit price quoted in a basis sentence: "$22", "£12".
  const each = (cad: number) => `${sym}${Math.round(cad * k)}`;

  const band =
    km < 800 ? 240 : km < 2500 ? 480 : km < 6000 ? 880 : km < 10000 ? 1050 : 1500;
  const bandName =
    km < 800 ? "short-haul" : km < 2500 ? "medium-haul" : km < 6000 ? "long-haul" : km < 10000 ? "long-haul" : "ultra-long-haul";
  // At home there is no fare. Toronto & the GTA came out with $1,400 of
  // flights before this (Brennan, Sep 2026).
  const home = km < 80;
  const fare = home ? 0 : hm(band * (ctx.peak ? 1.15 : 1), 10);
  const bedrooms = Math.max(1, Math.ceil(people / 2));
  const vehicles = people > 5 ? 2 : 1;

  // A cruise fare is quoted per person for the sailing; a mid-market
  // balcony cabin runs about $190 a person a night.
  const cruiseFare = hm(190 * Math.max(a.nights, 1), 10);
  return {
    values: {
      flightPerPerson: fare,
      nightlyRate: hm(150 + bedrooms * 110, 10),
      ...(ctx.cruise ? { cruiseFarePerPerson: cruiseFare } : {}),
      groceriesPerDay: hm(22 * people, 10),
      perMealOut: hm(57 * people, 10),
      carDayRate: hm(vehicles * 105, 10),
      dogNightlyRate: hm(75, 5),
    },
    basis: {
      flights: home ? "at home · no flights" : `${km.toLocaleString("en-CA")} km from ${ctx.from ?? "Toronto"} · ${bandName}${ctx.peak ? " · +15% peak season" : ""}`,
      accommodation: ctx.cruise ? `${each(190)} per person per night × ${a.nights} nights, balcony cabin` : `${people} people needs ${bedrooms} bedrooms`,
      groceries: `${each(22)} per person per day × ${people}`,
      restaurants: `${each(57)} a head × ${people}`,
      car: `${vehicles} ${vehicles === 1 ? "vehicle" : "vehicles"} · includes fuel and tolls`,
      dog: `boarding rate · ${a.dogNights} nights`,
    },
  };
}
