import { describe, it, expect } from "vitest";
import { nearbyJourney, nearbyJourneys, datesLabel, rankJourneys, journeyDistanceKm, NEARBY_KM } from "./journeys";
import type { ShareJourney } from "./journeys";

// Coordinates from the live database (26 Sep 2026): each journey's
// destination point plus a real pin on it.
const tuscany: ShareJourney = {
  id: "tus", title: "Tuscany", archived: false,
  points: [[43.5671, 10.9807], [43.7688, 11.2474] /* BABAE */, [43.7699, 11.2601] /* Vivoli */],
};
const palmSprings: ShareJourney = {
  id: "ps", title: "Palm Springs", archived: true, points: [[33.8303, -116.5453]],
};
const santaBarbara: ShareJourney = {
  id: "sb", title: "Santa Barbara Anniversary 2026", archived: true, points: [[34.4208, -119.6982]],
};
const puglia: ShareJourney = {
  id: "pu", title: "Italy 2027", archived: false, points: [[40.7928, 17.1012]],
};
const empty: ShareJourney = { id: "e", title: "No places yet", archived: false, points: [] };
const all = [palmSprings, santaBarbara, tuscany, puglia, empty];

describe("nearbyJourney", () => {
  it("files a Florence bar on Tuscany", () => {
    expect(nearbyJourney(all, 43.7688, 11.2475)?.id).toBe("tus");
  });

  it("reaches Elba through the journey's pins, not just its destination point", () => {
    // Portoferraio is ~107 km from the destination point but the rule is the
    // closest approach, so a pin on the coast would bring it closer still.
    expect(nearbyJourney(all, 42.8133, 10.3144)?.id).toBe("tus");
  });

  it("counts an archived journey when it is the only one close", () => {
    expect(nearbyJourney(all, 34.4285, -119.6628)?.id).toBe("sb"); // Montecito
  });

  it("prefers a live journey over an archived one when both are close", () => {
    const heldTuscany = { ...tuscany, id: "held", archived: true };
    expect(nearbyJourney([heldTuscany, tuscany], 43.77, 11.25)?.id).toBe("tus");
  });

  it("asks rather than guesses when nothing is within range", () => {
    expect(nearbyJourney(all, 36.3932, 25.4615)).toBeNull(); // Santorini
  });

  it("never picks a journey with no points", () => {
    expect(journeyDistanceKm(empty, 43.77, 11.25)).toBe(Number.POSITIVE_INFINITY);
    expect(nearbyJourney([empty], 43.77, 11.25)).toBeNull();
  });
});

describe("rankJourneys", () => {
  it("lists live journeys nearest first, archived after", () => {
    const order = rankJourneys(all, 36.3932, 25.4615).map((r) => r.journey.id);
    expect(order).toEqual(["pu", "tus", "e", "ps", "sb"]);
  });

  it("keeps the radius a real distance", () => {
    expect(NEARBY_KM).toBeGreaterThan(50);
    const km = rankJourneys([tuscany], 43.7688, 11.2474)[0]!.km;
    expect(km).toBeLessThan(1);
  });
});

describe("nearby journeys and their dates (30 Nov 2026)", () => {
  const j = (id: string, points: [number, number][]): ShareJourney => ({ id, title: id, archived: false, points });
  it("only journeys within reach, closest first", () => {
    const list = [j("far", [[48.85, 2.35]]), j("kyoto-b", [[35.0, 135.77]]), j("kyoto-a", [[34.97, 135.77]])];
    expect(nearbyJourneys(list, 34.9671, 135.7727).map((x) => x.id)).toEqual(["kyoto-a", "kyoto-b"]);
  });
  it("reads a trip's dates the short way", () => {
    expect(datesLabel("2028-04-01", "2028-04-15")).toBe("Apr 1–15, 2028");
    expect(datesLabel("2027-08-24", "2027-09-05")).toBe("Aug 24 – Sep 5, 2027");
    expect(datesLabel("2027-12-28", "2028-01-03")).toBe("Dec 28, 2027 – Jan 3, 2028");
    expect(datesLabel("2027-05-02", "2027-05-02")).toBe("May 2, 2027");
    expect(datesLabel(null, null)).toBe("");
  });
});
