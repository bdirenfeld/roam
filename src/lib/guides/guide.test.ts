import { describe, it, expect } from "vitest";
import { extractGuideJson, normalizeGuide, guideCount, guideCountLabel, guideItemAt, guideSummary, guideAddCall, shortDate } from "./guide";

// The shape Claude returned for Dad's Silver Spirit booklet, cut down to two ports.
const CRUISE = {
  title: "Silversea tour booklet",
  good: [{ t: "Book on my.silversea.com until 48 hours before sailing", s: "First come, first served." }],
  places: [
    { name: "Willemstad, Curaçao", date: "2027-01-10", hours: "8:00 AM to 10:00 PM", near: "Willemstad, Curaçao", groups: [
      { label: "Highlight experiences", kind: "tour", items: [{ name: "Willemstad Trolley Train", sub: "1½ hr", detail: "UNESCO old town by trolley." }, { name: "Made in Curacao", sub: "2 hr" }] },
      { label: "Signature experiences", kind: "tour", items: [{ name: "Beach Club Escape", sub: "5 hr" }] },
    ] },
    { name: "Day at sea", date: "2027-01-12", groups: [] },
  ],
};

describe("extractGuideJson", () => {
  it("reads bare, fenced and prose-wrapped JSON", () => {
    expect(extractGuideJson('{"title":"A"}')).toEqual({ title: "A" });
    expect(extractGuideJson('```json\n{"title":"B"}\n```')).toEqual({ title: "B" });
    expect(extractGuideJson('Here it is: {"title":"C"} done')).toEqual({ title: "C" });
  });
  it("gives null for no object", () => {
    expect(extractGuideJson("sorry")).toBeNull();
    expect(extractGuideJson("[1,2]")).toBeNull();
  });
});

describe("normalizeGuide", () => {
  it("keeps a cruise booklet's ports, dates and tours, and drops an empty sea day", () => {
    const { title, content } = normalizeGuide(CRUISE);
    expect(title).toBe("Silversea tour booklet");
    expect(content.places).toHaveLength(1);
    expect(content.places[0]).toMatchObject({ name: "Willemstad, Curaçao", date: "2027-01-10", hours: "8:00 AM to 10:00 PM" });
    expect(content.places[0].groups.map((g) => g.items.length)).toEqual([2, 1]);
    expect(content.places[0].groups[0].items[0].detail).toBe("UNESCO old town by trolley.");
    expect(guideCountLabel(content)).toBe("3 tours");
  });

  it("reads a rental's mixed groups as tips, and an unknown kind as a place", () => {
    const { content } = normalizeGuide({ places: [{ name: "Villa", groups: [
      { label: "At the house", kind: "service", items: [{ name: "Massage", sub: "€90 an hour" }] },
      { label: "Eat", kind: "restaurant", items: [{ name: "Trattoria" }, { name: "  " }] },
    ] }] });
    expect(content.places[0].date).toBeNull();
    expect(content.places[0].groups.map((g) => g.kind)).toEqual(["service", "place"]);
    expect(guideCount(content)).toBe(2);
    expect(guideCountLabel(content)).toBe("2 tips");
  });

  it("caps a runaway answer at 400 items and 6 notes", () => {
    const items = Array.from({ length: 500 }, (_, i) => ({ name: `Tour ${i}` }));
    const { content } = normalizeGuide({ good: Array.from({ length: 9 }, (_, i) => ({ t: `n${i}` })), places: [{ name: "P", groups: [{ label: "T", kind: "tour", items }] }] });
    expect(guideCount(content)).toBe(400);
    expect(content.good).toHaveLength(6);
  });

  it("rejects a date that is not YYYY-MM-DD and survives junk", () => {
    expect(normalizeGuide({ places: [{ name: "P", date: "10 Jan", groups: [{ kind: "tour", items: [{ name: "X" }] }] }] }).content.places[0].date).toBeNull();
    expect(normalizeGuide(null).content).toEqual({ good: [], places: [] });
    expect(normalizeGuide({ places: "nope", good: 3 } as unknown as Record<string, unknown>).content).toEqual({ good: [], places: [] });
  });
});

describe("guideItemAt and guideSummary", () => {
  const { content } = normalizeGuide(CRUISE);
  it("finds an item by its address, or null", () => {
    expect(guideItemAt(content, 0, 1, 0)?.item.name).toBe("Beach Club Escape");
    expect(guideItemAt(content, 0, 5, 0)).toBeNull();
  });
  it("gives the AI one short line per tip, marking ones already on the trip", () => {
    content.places[0].groups[0].items[0].card_id = "c1";
    const sum = guideSummary(content);
    expect(sum.good[0]).toBe("Book on my.silversea.com until 48 hours before sailing (First come, first served.)");
    expect(sum.places[0].tips[0]).toBe("tour: Willemstad Trolley Train · 1½ hr · already on the trip");
    expect(sum.places[0].tips).toHaveLength(3);
  });
});

describe("guideAddCall", () => {
  const { content } = normalizeGuide({ places: [
    { name: "Willemstad, Curaçao", date: "2027-01-10", near: "Willemstad, Curaçao", groups: [{ label: "Highlight", kind: "tour", items: [{ name: "Trolley Train", sub: "1½ hr", detail: "Old town by trolley." }] }] },
    { name: "Villa", near: "Lucca, Italy", groups: [
      { label: "Eat", kind: "place", items: [{ name: "Trattoria da Leo", sub: "Closed Mondays" }] },
      { label: "At the house", kind: "service", items: [{ name: "Massage", sub: "€90 an hour" }] },
    ] },
  ] });
  const at = (p: number, g: number) => [content.places[p], content.places[p].groups[g], content.places[p].groups[g].items[0]] as const;

  it("puts a tour on its port's day as a tour card", () => {
    expect(guideAddCall("t1", "Silversea tour booklet", ...at(0, 0))).toEqual({ tool: "add_tour", args: { trip_id: "t1", title: "Trolley Train", date: "2027-01-10", near: "Willemstad, Curaçao", description: "1½ hr. Old town by trolley.", notes: "From Silversea tour booklet" } });
  });
  it("searches a restaurant near the guide's town and saves it to the map", () => {
    expect(guideAddCall("t1", "Villa house guide", ...at(1, 0))).toEqual({ tool: "add_places", args: { trip_id: "t1", places: [{ query: "Trattoria da Leo Lucca, Italy", notes: "Closed Mondays (from Villa house guide)" }] } });
  });
  it("puts a host's service on the day picked, as a note the person asked for", () => {
    expect(guideAddCall("t1", "Villa house guide", ...at(1, 1), "2027-04-19")).toEqual({ tool: "add_note", args: { trip_id: "t1", title: "Massage", text: "€90 an hour (from Villa house guide)", date: "2027-04-19", user_asked: true } });
  });
  it("writes a short date the way the app does", () => {
    expect(shortDate("2027-01-10")).toBe("Sun 10 Jan");
  });
});

describe("a guide row with no content (an old or half-written row)", () => {
  it("counts nothing and summarises nothing, without throwing", () => {
    const none = undefined as unknown as Parameters<typeof guideCount>[0];
    expect(guideCount(none)).toBe(0);
    expect(guideCountLabel(none)).toBe("0 tips");
    expect(guideSummary(none)).toEqual({ good: [], places: [] });
  });
});
