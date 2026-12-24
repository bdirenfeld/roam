import { describe, it, expect } from "vitest";
import { US_CODES, codeOf, countryName } from "./countries";

describe("one code per country", () => {
  it("reads the names people, Google and both governments use", () => {
    const say = { Italy: "IT", "Türkiye": "TR", Turkey: "TR", USA: "US", "United Kingdom": "GB", "The Bahamas": "BS", "Côte d’Ivoire": "CI", "Hong Kong": "HK", "Czech Republic": "CZ", "St. Lucia": "LC", "Trinidad & Tobago": "TT", "Democratic Republic of the Congo": "CD", Burma: "MM", "The West Bank": "PS" };
    for (const [name, code] of Object.entries(say)) expect([name, codeOf(name)]).toEqual([name, code]);
    for (const no of ["Tuscany", "Hawaii", "", null]) expect(codeOf(no)).toBeNull();
  });
  it("the State Department's codes are not the usual ones", () => {
    expect([US_CODES.AU, US_CODES.AS, US_CODES.JA, US_CODES.GM, US_CODES.SP, US_CODES.CH, US_CODES.SR]).toEqual(["AT", "AU", "JP", "DE", "ES", "CN", "CH"]);
    for (const c of Object.values(US_CODES)) expect(countryName(c)).not.toBe(c);
  });
  it("reads as a sentence", () => { expect([countryName("NL"), countryName("NL", true), countryName("IT", true), countryName("PT-20")]).toEqual(["Netherlands", "the Netherlands", "Italy", "PT-20"]); });
});
