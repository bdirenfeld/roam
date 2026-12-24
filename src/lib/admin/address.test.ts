import { describe, it, expect } from "vitest";
import { placeFrom } from "./address";

const is = (a: string, city: string, region: string, country: string) => expect({ a, ...placeFrom(a) }).toEqual({ a, city, region, country });

describe("an address as someone typed it", () => {
  it("in Canada", () => {
    is("1 Main St, Toronto, ON M4B 1B3, Canada", "Toronto", "Ontario", "canada");
    is("1 Main St, North York, ON", "North York", "Ontario", "canada");
    is("1 Main St, Ottawa ON K1A 0B1", "Ottawa", "Ontario", "canada");
    is("1 Main St, Toronto, ON, CA", "Toronto", "Ontario", "canada");
    is("12 rue Principale, Montréal, Quebec, Canada", "Montréal", "Quebec", "canada");
    is("Unit 4, 1 Main St, Vancouver, British Columbia V6B 2A7", "Vancouver", "British Columbia", "canada");
    is("1 Main St, Halifax, Canada", "Halifax", "", "canada");
    is("1 Main St, Toronto", "Toronto", "", "canada");
    is("1 Main St, Ottawa ON, CA", "Ottawa", "Ontario", "canada");
  });
  it("in the United States, where CA is California", () => {
    is("1 Market St, San Francisco, CA 94105", "San Francisco", "California", "united states");
    is("1 Market St, San Francisco, CA", "San Francisco", "California", "united states");
    is("1 Fifth Ave, New York, NY 10001, USA", "New York", "New York", "united states");
  });
  it("elsewhere", () => {
    is("1 High St, London, United Kingdom", "London", "", "united kingdom");
    is("1 Orchard Rd, Singapore", "", "", "singapore");
  });
  it("stays blank when it can't tell, and never calls a street a city", () => {
    for (const a of ["", " , ", "1 Main St", "Main Street", "somewhere on the left"]) is(a, "", "", "");
    expect(placeFrom("1 Main St, Canada").city).toBe("");
    expect(placeFrom("Main Street, Canada").city).toBe("");
  });
});
