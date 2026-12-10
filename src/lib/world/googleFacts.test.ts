import { describe, expect, it } from "vitest";
import { googleReviewCount, googleSummary, googleTypeLabel, reviewCountLabel } from "./googleFacts";

// The Google types stored on his wishlist places (live DB, 9 Dec 2026).
const BRAN = { types: ["establishment", "museum", "point_of_interest", "tourist_attraction"], user_ratings_total: 115351,
  editorial_summary: { overview: "Dramatic, 14th-century castle, former royal residence & alleged legend of Count Dracula inspiration." } };
const ASHFORD = { types: ["establishment", "lodging", "point_of_interest"], user_ratings_total: 4262 };
const HOH = { types: ["establishment", "park", "point_of_interest", "tourist_attraction", "travel_agency"] };
const SAMUI = { types: ["establishment", "natural_feature"] };
const BUDAPEST = { types: ["locality", "political"] };
const TOKYO = { types: ["administrative_area_level_1", "political"] };
const VIETNAM = { types: ["country", "political"] };

describe("googleTypeLabel", () => {
  it("names each of his wishlist places by Google's kind, most specific first", () => {
    expect([BRAN, ASHFORD, HOH, SAMUI, BUDAPEST, TOKYO, VIETNAM].map(googleTypeLabel))
      .toEqual(["Museum", "Hotel", "Park", "Nature", "City", "Region", "Country"]);
  });
  it("has nothing to say without types", () => {
    expect(googleTypeLabel(null)).toBeNull();
    expect(googleTypeLabel({ types: ["establishment", "point_of_interest"] })).toBeNull();
    expect(googleTypeLabel({ types: "museum" })).toBeNull();
  });
});

describe("googleSummary / googleReviewCount", () => {
  it("reads Google's description and the review count", () => {
    expect(googleSummary(BRAN)).toMatch(/^Dramatic, 14th-century castle/);
    expect(googleReviewCount(BRAN)).toBe(115351);
  });
  it("a city has neither", () => {
    expect(googleSummary(BUDAPEST)).toBeNull();
    expect(googleReviewCount(BUDAPEST)).toBeNull();
    expect(googleSummary({ editorial_summary: { overview: "  " } })).toBeNull();
    expect(googleReviewCount({ user_ratings_total: 0 })).toBeNull();
  });
});

describe("reviewCountLabel", () => {
  it("shortens like a map app does", () => {
    expect(reviewCountLabel(115351)).toBe("115k");
    expect(reviewCountLabel(4262)).toBe("4.3k");
    expect(reviewCountLabel(1000)).toBe("1k");
    expect(reviewCountLabel(812)).toBe("812");
  });
});
