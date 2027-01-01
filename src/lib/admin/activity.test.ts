import { describe, expect, it } from "vitest";
import { activityDays, detailItems, sittings, type RawActivity } from "./activity";

// Times are written for Toronto (the tests' clock): 21:12Z on 29 Dec is 4:12 pm.
const NOW = new Date("2026-12-29T22:00:00Z");
const base = (o: Partial<RawActivity> = {}): RawActivity => ({ changes: [], trips: { it: { title: "Italy 2027", owner: null }, ny: { title: "New York", owner: null }, li: { title: "Lisbon", owner: "Noah Rossi" } }, made: [], uploads: [], shares: [], buys: [], opens: [], joined: null, ...o });
const ch = (trip: string, at: string, action = "create", o: object = {}) => ({ trip, action, source: "app", at, status: "in_itinerary", d1: "d1", ...o });

describe("sittings", () => {
  it("changes within ten minutes on one trip are one sitting; a longer gap starts another", () => {
    const s = sittings([ch("it", "2026-12-29T21:12:00Z"), ch("it", "2026-12-29T21:20:00Z"), ch("it", "2026-12-29T21:30:00Z"), ch("it", "2026-12-29T21:41:00Z")]);
    expect(s.map((x) => x.added)).toEqual([3, 1]);
  });
  it("two trips worked on at once, and a person and their AI, are kept apart", () => {
    const s = sittings([ch("it", "2026-12-29T21:12:00Z"), ch("ny", "2026-12-29T21:13:00Z"), ch("it", "2026-12-29T21:14:00Z", "create", { source: "mcp" }), ch("it", "2026-12-29T21:15:00Z")]);
    expect(s.map((x) => [x.trip, x.ai, x.added])).toEqual([["it", false, 2], ["ny", false, 1], ["it", true, 1]]);
  });
  it("tells added, saved, moved, changed and removed apart", () => {
    const [s] = sittings([
      ch("it", "2026-12-29T21:00:00Z"), ch("it", "2026-12-29T21:01:00Z", "create", { status: "interested", d1: null }),
      ch("it", "2026-12-29T21:02:00Z", "update", { d0: "d1", d1: "d2" }), ch("it", "2026-12-29T21:03:00Z", "update", { d0: "d1", d1: "d1", t0: "09:00", t1: "10:00" }),
      ch("it", "2026-12-29T21:04:00Z", "update", { d0: "d1", d1: "d1" }), ch("it", "2026-12-29T21:05:00Z", "remove"), ch("it", "2026-12-29T21:06:00Z", "delete"),
    ]);
    expect(s).toMatchObject({ added: 1, saved: 1, moved: 2, changed: 1, removed: 2 });
  });
});

describe("activityDays", () => {
  it("a sitting reads as one line, with how long and what changed", () => {
    const d = activityDays(base({ changes: [ch("it", "2026-12-29T21:12:00Z"), ch("it", "2026-12-29T21:20:00Z"), ch("it", "2026-12-29T21:30:00Z", "remove")] }), NOW);
    expect(d).toEqual([{ key: "2026-12-29", label: "Today, Tue 29 Dec", seen: "", total: "18 min planning", lines: [{ time: "4:12 pm", text: "Planned Italy 2027 for 18 minutes", detail: "Added 2 stops, removed 1", minutes: 18, open: { trip: "it", from: "2026-12-29T21:12:00.000Z", to: "2026-12-29T21:30:00.000Z", ai: false } }] }]);
  });
  it("every line says how long; an AI's and a guest's lines say whose hand and whose trip", () => {
    const d = activityDays(base({ changes: [ch("ny", "2026-12-29T15:00:00Z"), ch("it", "2026-12-29T16:00:00Z", "create", { source: "mcp" }), ch("it", "2026-12-29T16:03:00Z", "create", { source: "mcp" }), ch("li", "2026-12-29T17:00:00Z", "update", { d0: "a", d1: "b" })] }), NOW);
    expect(d[0].lines.map((l) => [l.time, l.text, l.detail, l.minutes, !!l.ai])).toEqual([
      ["12:00 pm", "Changed Lisbon, Noah Rossi's trip", "Moved 1 in under a minute", 0, false],
      ["11:00 am", "Their AI changed Italy 2027", "Added 2 stops in 3 minutes", 3, true],
      ["10:00 am", "Planned New York for under a minute", "Added 1 stop", 0, false],
    ]);
    // An AI's time is not the person's: the day has no planning total from it.
    expect(d[0].total).toBe("");
  });
  it("days run newest first, on the reader's own clock, and a day they only opened Roam says so", () => {
    const d = activityDays(base({
      changes: [ch("it", "2026-12-28T03:30:00Z")], // 10:30 pm on the 27th in Toronto
      opens: [{ at: "2026-12-29T21:30:00Z" }, { at: "2026-12-28T16:02:00Z" }, { at: "2026-12-28T04:00:00Z" }],
      made: [{ trip: "it", at: "2025-12-17T00:30:00Z" }],
    }), NOW);
    expect(d.map((x) => [x.label, x.seen, x.lines.map((l) => l.text)])).toEqual([
      ["Today, Tue 29 Dec", "last seen 4:30 pm", ["Opened Roam, changed nothing"]],
      ["Mon 28 Dec", "last seen 11:02 am", ["Opened Roam, changed nothing"]],
      ["Sun 27 Dec", "last seen 11:00 pm", ["Planned Italy 2027 for under a minute"]],
      ["Tue 16 Dec 2025", "", ["Created Italy 2027"]],
    ]);
  });
  it("uploads, shares sent together, payments and signing up each get a line", () => {
    const d = activityDays(base({
      uploads: [{ trip: "it", kind: "hotel", at: "2026-12-29T14:00:00Z" }],
      shares: [{ trip: "ny", at: "2026-12-29T13:41:05Z" }, { trip: "ny", at: "2026-12-29T13:41:07Z" }],
      buys: [{ plan: "year", at: "2026-12-29T13:00:00Z" }],
      joined: { at: "2026-12-29T12:31:00Z", source: "Instagram" },
    }), NOW);
    expect(d[0].lines.map((l) => [l.time, l.text, l.detail])).toEqual([
      ["9:00 am", "Uploaded a booking to Italy 2027", "Hotel"],
      ["8:41 am", "Shared New York with 2 people", "By email"],
      ["8:00 am", "Bought a year pass", ""],
      ["7:31 am", "Signed up", "From Instagram"],
    ]);
  });
  it("a trip that no longer exists is not named, and nothing at all is no days", () => {
    expect(activityDays(base({ changes: [ch("gone", "2026-12-29T15:00:00Z")] }), NOW)[0].lines[0].text).toBe("Planned a trip that is gone for under a minute");
    expect(activityDays(base(), NOW)).toEqual([]);
  });
});

describe("visits (kept from 29 Dec 2026)", () => {
  const v = (from: string, to: string, screens: Record<string, number> = {}) => ({ from, to, screens });
  it("a visit where nothing changed is a line of its own, with what they looked at", () => {
    const d = activityDays(base({ visits: [v("2026-12-29T15:00:00Z", "2026-12-29T15:12:00Z", { map: 1, day: 4, budget: 2 })] }), NOW);
    expect(d[0].lines).toEqual([{ time: "10:00 am", text: "In Roam for 12 minutes", detail: "Looked at Day, Budget, Map", minutes: 12 }]);
    expect(d[0].total).toBe("12 min in Roam");
  });
  it("a visit with planning in it is told by its planning line, and the day's time is the whole visit", () => {
    const d = activityDays(base({ changes: [ch("it", "2026-12-29T15:05:00Z"), ch("it", "2026-12-29T15:09:00Z")], visits: [v("2026-12-29T15:00:00Z", "2026-12-29T15:30:00Z", { day: 1 }), v("2026-12-29T20:00:00Z", "2026-12-29T20:00:20Z")] }), NOW);
    expect(d[0].lines.map((l) => l.text)).toEqual(["In Roam for under a minute", "Planned Italy 2027 for 4 minutes"]);
    expect(d[0].total).toBe("30 min in Roam");
  });
});

describe("detailItems", () => {
  it("names each stop and what happened to it", () => {
    const r = (o: object) => ({ action: "update", status: "in_itinerary", d0: "a", d1: "a", t0: null, t1: null, name: "Pitons hike", ...o });
    expect(detailItems([
      r({ action: "create" }), r({ action: "create", status: "interested", d1: null, name: "Castries market" }), r({ t0: "09:00:00", t1: "13:00:00" }), r({ d1: "b", t1: "10:30:00" }),
      r({ d0: null, d1: "b" }), r({ d1: null }), r({ t0: "09:00:00" }), r({}), r({ action: "remove", name: "  " }),
    ])).toEqual([
      { what: "Added", name: "Pitons hike", note: "" }, { what: "Saved", name: "Castries market", note: "" }, { what: "Moved", name: "Pitons hike", note: "9:00 am → 1:00 pm" },
      { what: "Moved", name: "Pitons hike", note: "to another day, 10:30 am" }, { what: "Moved", name: "Pitons hike", note: "onto a day" }, { what: "Moved", name: "Pitons hike", note: "off its day" },
      { what: "Moved", name: "Pitons hike", note: "no time now" }, { what: "Changed", name: "Pitons hike", note: "" }, { what: "Removed", name: "A stop", note: "" },
    ]);
  });
});

describe("one trip's activity (1 Jan 2027)", () => {
  const who = (id: string, trip: string, at: string, action = "create", o: object = {}) => ({ ...ch(trip, at, action, o), who: id });
  const raw = base({ people: { a: "Ana", b: "Noah" }, changes: [who("a", "it", "2026-12-29T21:12:00Z"), who("a", "it", "2026-12-29T21:18:00Z"), who("b", "it", "2026-12-29T21:14:00Z", "update", { d0: "d1", d1: "d2" }), who("a", "it", "2026-12-29T14:40:00Z", "create", { source: "mcp" })], made: [{ trip: "it", at: "2026-12-28T15:00:00Z" }], shares: [{ trip: "it", at: "2026-12-28T15:05:00Z" }, { trip: "it", at: "2026-12-28T15:05:00Z" }], uploads: [{ trip: "it", kind: "hotel", at: "2026-12-28T15:09:00Z" }] });
  const days = activityDays(raw, NOW), lines = days.flatMap((d) => d.lines);

  it("two people at once are two lines, each saying who, and never the trip's name", () => {
    expect(lines.map((l) => l.text)).toEqual(["Noah planned for under a minute", "Ana planned for 6 minutes", "Ana's AI changed the plan", "Booking uploaded", "Shared with 2 people", "Trip created"]);
    expect(lines.every((l) => !l.text.includes("Italy"))).toBe(true);
  });
  it("a line opens to that person's own changes", () => {
    expect(lines[0].open?.who).toBe("b");
    expect(lines[1].open).toMatchObject({ who: "a", trip: "it", ai: false });
    expect(lines[2]).toMatchObject({ ai: true, open: { who: "a", ai: true } });
  });
  it("someone it has no name for is Someone, not a blank", () => {
    expect(activityDays(base({ people: {}, changes: [who("z", "it", "2026-12-29T21:12:00Z")] }), NOW)[0].lines[0].text).toBe("Someone planned for under a minute");
  });
});
