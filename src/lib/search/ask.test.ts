import { describe, it, expect } from "vitest";
import { readAsk } from "./ask";

const dates = Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(2027, 7, 24 + i)).toISOString().slice(0, 10)); // Tue 24 Aug - Sat 4 Sep
const villa = { title: "Villa Zambaldi", lat: 43.84, lng: 10.45 };
const ctx = { dates, today: "2026-12-23", spots: [villa, { title: "Osteria", lat: 0, lng: 0 }], stay: villa };
const ask = (q: string, over = {}) => readAsk(q, { ...ctx, ...over });

describe("what a typed search means", () => {
  it("keeps the thing, checks the fact, measures from their own place", () => {
    const a = ask("Pizza with outdoor tables near Villa Zambaldi");
    expect(a.facts).toEqual(["outdoorSeating"]);
    expect(a.near).toEqual(villa);
    expect(a.text).toBe("Pizza with outdoor tables");
  });
  it("knows the hotel by what people call it", () => {
    expect(ask("supermarket near the villa")).toMatchObject({ text: "supermarket", near: villa });
    expect(ask("bakery close to our hotel").near).toEqual(villa);
    expect(ask("pharmacy near me")).toMatchObject({ text: "pharmacy", nearMe: true, near: null });
  });
  it("leaves a town in the words, for Google", () => {
    expect(ask("gelato in Florence")).toMatchObject({ text: "gelato in Florence", near: null, date: null });
  });
  it("reads a day of this trip, however it is written", () => {
    for (const q of ["dinner on Tue 31 Aug", "dinner 31 August", "dinner Aug 31st"]) expect(ask(q)).toMatchObject({ text: "dinner", date: "2027-08-31", hour: 19.5, strict: false });
    expect(ask("museum on Friday").date).toBe("2027-08-27");
    expect(ask("museum on Friday", { today: "2027-08-28" }).date).toBe("2027-09-03");
    expect(ask("dinner tonight", { today: "2027-08-25" })).toMatchObject({ date: "2027-08-25", text: "dinner" });
    expect(ask("dinner 12 December").date).toBeNull();
  });
  it("reads an hour asked for, and holds places to it", () => {
    expect(ask("kids' menu after 11 PM")).toMatchObject({ facts: ["menuForChildren"], hour: 23.25, strict: true });
    expect(ask("bar open late").hour).toBe(23);
    expect(ask("dinner at 8").hour).toBe(20);
    expect(ask("breakfast at 8").hour).toBe(8);
    expect(ask("lunch").strict).toBe(false);
  });
  it("does not mistake words for something else", () => {
    expect(ask("beer garden").facts).toEqual(["outdoorSeating"]);
    expect(ask("outdoor activities for kids").facts).toEqual(["goodForChildren"]);
    expect(ask("outdoor pool").facts).toEqual([]);
    expect(ask("Sunflower field").date).toBeNull();
    expect(ask("Monaco").date).toBeNull();
    expect(ask("sat nav shop").date).toBeNull();
    expect(ask("the wedding cake shop").date).toBeNull();
    expect(ask("tonight").text).toBe("tonight");
  });
  it("tonight, months ahead, is an evening and not this evening at home", () => {
    expect(ask("dinner tonight")).toMatchObject({ date: null, hour: 19.5 });
    expect(ask("tomorrow lunch").date).toBeNull();
  });
  it("a kids' menu is somewhere to eat, even when nobody says so", () => {
    expect(ask("kids' menu after 11 PM").text).toBe("restaurant kids' menu");
    expect(ask("vegetarian pizza").text).toBe("vegetarian pizza");
  });
  it("turns a wish for ideas into words Google can answer", () => {
    expect(ask("something fun tonight").text).toBe("things to do at night");
    expect(ask("cool things for me to do in Pisa").text).toBe("things to do in Pisa");
    expect(ask("cool things for me to do on my Tuscany trip").text).toBe("things to do");
    expect(ask("best things to do with kids").text).toBe("things to do with kids");
    expect(ask("best pizza place").text).toBe("best pizza place");
  });
  it("heard the rain (a parent in Tuscany, 23 Dec 2026)", () => {
    expect(ask("what can we do tomorrow if it rains", { today: "2027-08-25" })).toMatchObject({ text: "indoor activities and museums", date: "2027-08-26" });
    expect(ask("rainy day with the kids").text).toBe("indoor activities and museums for kids");
    expect(ask("rain jacket shop").text).toBe("rain jacket shop");
  });
  it("knows their place by part of its name, and nobody's when several share it", () => {
    const louvre = { title: "Louvre Museum", lat: 48.86, lng: 2.33 };
    expect(ask("coffee near the Louvre", { spots: [louvre, villa] }).near).toEqual(louvre);
    expect(ask("coffee near the Louvre on Friday", { spots: [louvre] }).near).toEqual(louvre);
    expect(ask("bar near Piazza", { spots: [{ title: "Piazza Uno", lat: 1, lng: 1 }, { title: "Piazza Due", lat: 2, lng: 2 }] }).near).toBeNull();
    expect(ask("parking near the museum", { spots: [louvre] }).near).toBeNull();
  });
  it("open now is open at this hour, when they are there", () => {
    expect(ask("supermarket open now", { today: "2027-08-25", hourNow: 21.5 })).toMatchObject({ text: "supermarket", hour: 21.5, strict: true, date: "2027-08-25" });
    expect(ask("supermarket open now", { hourNow: 21.5 })).toMatchObject({ hour: null, strict: false, date: null });
  });
  it("leaves plain things to do to what travellers say", () => {
    expect(ask("things to do").ideas).toBe(true);
    expect(ask("cool things for me to do on my Tuscany trip").ideas).toBe(true);
    for (const q of ["things to do in Pisa", "something fun tonight", "pizza", "things to do near the villa"]) expect(ask(q).ideas).toBe(false);
  });
  it("asks for what is on, not for venues", () => {
    for (const q of ["concert tickets", "festivals", "what's on", "events this weekend"]) expect(ask(q).events).toBe(true);
    for (const q of ["concerts in Florence", "pizza", "eventually"]) expect(ask(q).events).toBe(false);
  });
  it("knows a question about the trip's hotel from a search for hotels", () => {
    for (const q of ["find me a hotel that makes the most sense given my trip", "where should we stay", "best villa for our itinerary", "hotel for us"]) expect(ask(q).stay).toBe("trip");
    expect(ask("hotel with a pool near Lucca").stay).toBe("list");
    expect(ask("supermarket near the villa").stay).toBeNull();
    expect(ask("restaurant for us").stay).toBeNull();
  });
});
