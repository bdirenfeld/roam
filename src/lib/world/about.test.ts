import { describe, it, expect } from "vitest";
import { aboutFromSummary, firstSentence } from "./about";

// Real Wikipedia summaries for places on his wishlist (9 Dec 2026), trimmed.
const BUDAPEST = {
  type: "standard",
  coordinates: { lat: 47.4925, lon: 19.05138889 },
  extract: "Budapest is the capital and largest city of Hungary. It is Hungary's primate city with 1.7 million inhabitants.",
};
const SAN_SEBASTIAN = {
  type: "standard",
  coordinates: { lat: 43.32138889, lon: -1.98555556 },
  extract: "San Sebastián or Donostia, officially known by the bilingual name Donostia / San Sebastián, is a city and municipality located in the Basque Autonomous Community in Spain. It lies on the coast.",
};

describe("firstSentence", () => {
  it("keeps only the first sentence", () => {
    expect(firstSentence(BUDAPEST.extract)).toBe("Budapest is the capital and largest city of Hungary.");
  });
  it("drops bracketed asides", () => {
    expect(firstSentence("Kyoto (Japanese: 京都) is a city in Japan. More.")).toBe("Kyoto is a city in Japan.");
  });
  it("does not stop at an abbreviation", () => {
    expect(firstSentence("Palm Springs is a desert resort city in Riverside County, Calif. in the U.S. state. Next.")).toBe(
      "Palm Springs is a desert resort city in Riverside County, Calif. in the U.S. state.",
    );
  });
  it("cuts a long sentence at a word", () => {
    const s = firstSentence(SAN_SEBASTIAN.extract)!;
    expect(s.length).toBeLessThanOrEqual(220);
    expect(s.startsWith("San Sebastián or Donostia")).toBe(true);
  });
});

describe("aboutFromSummary", () => {
  it("keeps a page near the place", () => {
    expect(aboutFromSummary(BUDAPEST, 47.4979, 19.0402)).toBe("Budapest is the capital and largest city of Hungary.");
  });
  it("refuses a namesake far away", () => {
    // A Budapest pin in Georgia, USA must not read Hungary's article.
    expect(aboutFromSummary(BUDAPEST, 34.0, -84.0)).toBeNull();
  });
  it("refuses a disambiguation page or one without coordinates", () => {
    expect(aboutFromSummary({ ...BUDAPEST, type: "disambiguation" }, 47.5, 19.04)).toBeNull();
    expect(aboutFromSummary({ type: "standard", extract: "X is a thing." }, 47.5, 19.04)).toBeNull();
  });
});

describe("firstSentence spacing", () => {
  it("leaves no space before a comma where an aside was", () => {
    // Wikipedia's own extract, as it arrives: the aside already gone, its space left behind.
    expect(firstSentence("Kyoto, officially Kyoto City , is the capital city of Kyoto Prefecture. More.")).toBe(
      "Kyoto, officially Kyoto City, is the capital city of Kyoto Prefecture.",
    );
  });
});

describe("firstSentence abbreviations", () => {
  it("reads past St. and U.S.", () => {
    expect(firstSentence("St. John's is the capital of Newfoundland. It is old.")).toBe("St. John's is the capital of Newfoundland.");
    expect(firstSentence("Scranton is a city in the U.S. State of Pennsylvania. More.")).toBe("Scranton is a city in the U.S. State of Pennsylvania.");
  });
});
