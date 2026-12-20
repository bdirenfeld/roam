import { describe, it, expect } from "vitest";
import { tripCities, cityIndexOn, daysOfCity, isMoveDay, nearestCity, checkCities, cityNights, type TripCity, cityWeatherAnchors } from "./cities";

// Rome Jul 3–7, then Florence Jul 7–10 (the mock's journey).
const rome: TripCity = { name: "Rome", lat: 41.9, lng: 12.5, start: "2027-07-03", end: "2027-07-07" };
const florence: TripCity = { name: "Florence", lat: 43.77, lng: 11.25, start: "2027-07-07", end: "2027-07-10" };
const cities = [rome, florence];
const days = ["03", "04", "05", "06", "07", "08", "09", "10"].map((d, i) => ({ id: `d${i + 1}`, date: `2027-07-${d}` }));

describe("multi-city journeys", () => {
  it("one city is no list at all", () => {
    expect(tripCities({ cities: null })).toBeNull();
    expect(tripCities({ cities: [rome] })).toBeNull();
    expect(tripCities({})).toBeNull();
    expect(tripCities({ cities })).toHaveLength(2);
  });

  it("the move day belongs to the city you arrive in; the last city keeps its last day", () => {
    expect(cityIndexOn(cities, "2027-07-06")).toBe(0);
    expect(cityIndexOn(cities, "2027-07-07")).toBe(1);
    expect(cityIndexOn(cities, "2027-07-10")).toBe(1);
    expect(cityIndexOn(cities, "2027-07-11")).toBe(-1);
    expect(cityIndexOn(cities, "2027-07-02")).toBe(-1);
    expect(isMoveDay(cities, "2027-07-07")).toBe(true);
    expect(isMoveDay(cities, "2027-07-03")).toBe(false);
  });

  it("every day of the journey is in exactly one city", () => {
    const a = daysOfCity(days, cities, 0).map((d) => d.id);
    const b = daysOfCity(days, cities, 1).map((d) => d.id);
    expect(a).toEqual(["d1", "d2", "d3", "d4"]);
    expect(b).toEqual(["d5", "d6", "d7", "d8"]);
    expect(a.length + b.length).toBe(days.length);
  });

  it("a saved place goes to the city it is near", () => {
    expect(nearestCity(cities, { lat: 41.89, lng: 12.49 })).toBe(0); // Colosseum
    expect(nearestCity(cities, { lat: 43.77, lng: 11.26 })).toBe(1); // Duomo
  });

  it("cities must follow on: each starts the day the last ends", () => {
    expect(checkCities(cities)).toBe(cities);
    expect(checkCities([rome, { ...florence, start: "2027-07-08" }])).toBeNull();
    expect(checkCities([rome, { ...florence, end: "2027-07-07" }])).toBeNull();
    expect(checkCities([rome, { ...florence, name: "" }])).toBeNull();
    expect(checkCities([rome])).toBeNull();
    expect(cityNights(rome)).toBe(4);
  });
});

describe("cityBand", () => {
  it("each day carries its city's colour; the city's first day carries its name", async () => {
    const { cityBand } = await import("./cities");
    expect(cityBand(null, "2027-07-03")).toBeNull();
    const a = cityBand(cities, "2027-07-03")!;
    const b = cityBand(cities, "2027-07-04")!;
    const c = cityBand(cities, "2027-07-07")!;
    expect(a.label).toBe("Rome");
    expect(b.label).toBeNull();
    expect(b.color).toBe(a.color);
    expect(c.label).toBe("Florence");
    expect(c.color).not.toBe(a.color);
  });
});

describe("cityWeatherAnchors", () => {
  it("gives each day the city you are in, the move day the arriving city's", () => {
    const cities = [
      { name: "Rome", lat: 41.9, lng: 12.5, start: "2027-07-03", end: "2027-07-07" },
      { name: "Florence", lat: 43.77, lng: 11.25, start: "2027-07-07", end: "2027-07-10" },
    ];
    const a = cityWeatherAnchors(cities);
    expect(a.map((x) => x.date)).toEqual(["2027-07-03", "2027-07-04", "2027-07-05", "2027-07-06", "2027-07-07", "2027-07-08", "2027-07-09", "2027-07-10"]);
    expect(a.find((x) => x.date === "2027-07-06")!.lat).toBe(41.9);
    expect(a.find((x) => x.date === "2027-07-07")!.lat).toBe(43.77);
    expect(a.find((x) => x.date === "2027-07-10")!.lat).toBe(43.77);
  });
  it("is empty for one city", () => {
    expect(cityWeatherAnchors(null)).toEqual([]);
  });
});
