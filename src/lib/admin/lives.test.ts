import { describe, it, expect } from "vitest";
import { ATTRS, addressOf, attrChoices, attrOf, attrsMatch, countryLabel, livesFrom, livesLine } from "./lives";

const TORONTO = { name: "Toronto", region: "Ontario", country: "Canada", lat: 43.7, lng: -79.4 };

describe("where someone lives", () => {
  it("reads the city, and one spelling of a country", () => {
    expect(livesFrom({ home_city: TORONTO, home_country: "CA", passport_country: "canada" })).toEqual({ address: "", city: "Toronto", region: "Ontario", country: "Canada", passport: "Canada" });
    expect(new Set(["CA", "canada", "Canada", "Toronto, Canada"].map(countryLabel))).toEqual(new Set(["Canada"]));
    expect([countryLabel(" Narnia "), countryLabel(null)]).toEqual(["Narnia", ""]);
  });
  it("is blank, not wrong, when there is nothing or it's broken", () => {
    expect(livesFrom({})).toEqual({ address: "", city: "", region: "", country: "", passport: "" });
    expect(livesFrom({ home_city: { name: 4 }, home_country: "Canada" }).country).toBe("Canada");
    expect([livesLine(undefined), livesLine(livesFrom({}))]).toEqual(["", ""]);
  });
  it("reads as one line without repeats", () => {
    expect(livesLine(livesFrom({ home_city: TORONTO }))).toBe("Toronto, Ontario, Canada");
    expect(livesLine({ address: "", city: "Singapore", region: "", country: "Singapore", passport: "" })).toBe("Singapore");
  });
  it("shows the address they gave, and reads the country from it", () => {
    const l = livesFrom({ home_address: " 1 Main St, Ottawa, ON, Canada " });
    expect([addressOf(l), l.city, l.region, l.country]).toEqual(["1 Main St, Ottawa, ON, Canada", "Ottawa", "Ontario", "Canada"]);
    expect(livesFrom({ home_city: TORONTO, home_address: "1 Main St, Ottawa, ON, Canada" }).city).toBe("Toronto");
    expect([addressOf(livesFrom({ home_city: TORONTO })), addressOf(undefined), livesFrom({ home_address: "1 Main St" }).country]).toEqual(["Toronto, Ontario, Canada", "", ""]);
  });
  it("filters by each, and tells two Londons apart", () => {
    const uk = { address: "", city: "London", region: "England", country: "United Kingdom", passport: "Canada" }, on = { address: "", city: "London", region: "Ontario", country: "Canada", passport: "" };
    expect(attrChoices([uk, on, undefined], "City")).toEqual(["London, England", "London, Ontario"]);
    expect(attrsMatch(uk, { City: "London, England", Passport: "Canada" })).toBe(true);
    expect(attrsMatch(on, { Passport: "Canada" })).toBe(false);
    expect([attrsMatch(undefined, {}), attrsMatch(undefined, { Country: "Canada" })]).toEqual([true, false]);
    for (const a of ATTRS) for (const v of attrChoices([uk, on], a)) expect([uk, on].some((l) => attrOf(l, a) === v)).toBe(true);
  });
});
