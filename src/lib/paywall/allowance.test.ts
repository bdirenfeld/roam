import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SAMPLE_TITLE } from "@/lib/sampleTrip/itinerary";
import {
  FREE_JOURNEYS, PLANS, PRICE_CURRENCY, PAYMENT_REQUIRED,
  canCreateJourney, countedJourneys, isPaymentRequired, unlimited, isPlan,
} from "./allowance";

const NOW = Date.parse("2026-11-30T12:00:00Z");
const trips = (n: number) => Array.from({ length: n }, (_, i) => ({ title: `Trip ${i}` }));

describe("the journey allowance (30 Nov 2026)", () => {
  it("is one free journey, then C$29.95 a journey or C$70 for a year", () => {
    expect(FREE_JOURNEYS).toBe(1);
    expect(PLANS.trip).toMatchObject({ cents: 2995, label: "$29.95" });
    expect(PLANS.year).toMatchObject({ cents: 7000, label: "$70" });
    expect(PRICE_CURRENCY).toBe("cad");
    expect(isPlan("trip") && isPlan("year") && !isPlan("lifetime")).toBe(true);
  });

  it("checkout charges in PRICE_CURRENCY, never a hard-coded currency, and records the plan", () => {
    const route = readFileSync(join(process.cwd(), "src/app/checkout/route.ts"), "utf8");
    expect(route).toContain("currency: PRICE_CURRENCY");
    expect(route).not.toMatch(/currency:\s*["']/);
    expect(route).toContain("metadata: { plan }");
  });

  it("lets a new traveller make their first journey, and asks before the second", () => {
    expect(canCreateJourney(null, [])).toBe(true);
    expect(canCreateJourney({}, trips(1), NOW)).toBe(false);
  });

  it("each journey bought allows one more", () => {
    expect(canCreateJourney({ trip_credits: 1 }, trips(1), NOW)).toBe(true);
    expect(canCreateJourney({ trip_credits: 1 }, trips(2), NOW)).toBe(false);
    expect(canCreateJourney({ trip_credits: 2 }, trips(2), NOW)).toBe(true);
  });

  it("a year pass allows any number until it ends; journeys made stay", () => {
    expect(canCreateJourney({ pass_until: "2027-11-30T12:00:00Z" }, trips(9), NOW)).toBe(true);
    expect(canCreateJourney({ pass_until: "2026-11-01T00:00:00Z" }, trips(9), NOW)).toBe(false);
    expect(unlimited({ pass_until: "2026-11-01T00:00:00Z" }, NOW)).toBe(false);
  });

  it("whoever bought the old C$5 unlock keeps unlimited", () => {
    expect(canCreateJourney({ has_paid: true }, trips(8), NOW)).toBe(true);
    expect(canCreateJourney(true, trips(8), NOW)).toBe(true);
  });

  it("never counts the sample journey", () => {
    expect(countedJourneys([{ title: SAMPLE_TITLE }, { title: "Rome" }])).toBe(1);
    expect(canCreateJourney({}, [{ title: SAMPLE_TITLE }], NOW)).toBe(true);
  });

  it("recognises the database trigger's error", () => {
    expect(isPaymentRequired({ message: `${PAYMENT_REQUIRED}: first journey is free` })).toBe(true);
    expect(isPaymentRequired({ message: "duplicate key value" })).toBe(false);
    expect(isPaymentRequired(null)).toBe(false);
  });
});

// The rule lives twice: here and in the trigger. This reads the migration so a
// change to one without the other goes red, naming the file to fix.
describe("the database trigger matches", () => {
  const file = "supabase/migrations/029_trip_and_year_pass.sql";
  const sql = readFileSync(join(process.cwd(), file), "utf8");
  it("raises the same marker", () => {
    expect(sql, file).toContain(PAYMENT_REQUIRED);
  });
  it("skips the same sample title", () => {
    expect(sql, file).toContain(`'${SAMPLE_TITLE}'`);
  });
  it("allows the same free journeys plus what was bought, and honours the year pass and the old unlock", () => {
    expect(sql, file).toMatch(new RegExp(`>=\\s*${FREE_JOURNEYS}\\s*\\+\\s*coalesce\\(u\\.credits`));
    expect(sql, file).toContain("u.pass_until > now()");
    expect(sql, file).toContain("u.has_paid");
    expect(sql, file).toContain("interval '1 year'");
  });
});
