import { describe, it, expect } from "vitest";
import type { DayWithCards } from "@/types/database";
import { tripPicture, shortName, pictureRange, pictureLayout, PICTURE_H } from "./tripPicture";
import journeys from "./fixtures/tripPictureJourneys.json";

// Brennan's nine journeys as the live database held them on 6 Dec 2026:
// [date, theme, [[start, end, sub_type, type, place title, details], …]].
type RawCard = [string | null, string | null, string | null, string | null, string | null, Record<string, unknown> | null];
type RawDay = [string, string | null, RawCard[]];
type RawTrip = { title: string; start: string; end: string; days: RawDay[] };

const build = (t: RawTrip): DayWithCards[] =>
  t.days.map(([date, theme, cards], di) => ({
    id: `d${di}`, trip_id: "t", date, day_number: di + 1, day_name: null, narrative_position: null, theme, created_at: "",
    cards: cards.map(([start, end, sub, type, title, details], ci) => ({
      id: `c${di}-${ci}`, day_id: `d${di}`, trip_id: "t", list_id: null,
      start_time: start ? start + ":00" : null, end_time: end ? end + ":00" : null,
      position: ci, status: "in_itinerary", source_url: null, details: details ?? {},
      ai_generated: false, confirmed: true, created_at: "",
      place_id: title ? `p-${title}` : null,
      place: title ? { id: `p-${title}`, title, type, sub_type: sub } : null,
    })),
  })) as unknown as DayWithCards[];

const all = journeys as unknown as RawTrip[];
const pic = (title: string) => {
  const t = all.find((j) => j.title.startsWith(title))!;
  return tripPicture({ title: t.title, start_date: t.start, end_date: t.end }, build(t));
};
const line = (r: { weekday: string; day: number; name: string; flight: string | null; stay: string | null; marker: string }) =>
  `${r.weekday} ${r.day} | ${r.marker} | ${r.name}${r.flight ? ` | ✈ ${r.flight}` : ""}${r.stay ? ` | 🛏 ${r.stay}` : ""}`;

describe("the picture of every journey", () => {
  it("Tuscany: his day names, the two flights, the villa on the day you arrive", () => {
    const p = pic("Tuscany");
    expect(p.range).toBe("24 Aug – 5 Sep 2027");
    expect(p.rows.map(line)).toEqual([
      "Tue 24 | plane | Travel day | ✈ 7:00 PM",
      "Wed 25 | dot | Arrival | 🛏 Villa Zambaldi",
      "Thu 26 | dot | Lucca",
      "Fri 27 | dot | My Tuscan Kitchen",
      "Sat 28 | dot | Florence (David)",
      "Sun 29 | dot | Bravio delle Botti",
      "Mon 30 | dot | Free Day",
      "Tue 31 | dot | Bodhi's Birthday",
      "Wed 1 | dot | Cinque Terre",
      "Thu 2 | dot | Truffle Hunt",
      "Fri 3 | dot | Florence - Davinci Museum",
      "Sat 4 | dot | San Gimignano - last day",
      "Sun 5 | plane | Departure | ✈ 1:45 PM",
    ]);
  });

  it("Japan: the drive and train to the airport are not the flight; train on the two move days", () => {
    const p = pic("Japan");
    expect(p.density).toBe("tight");
    expect(p.rows[0]).toMatchObject({ flight: "1:00 PM", marker: "plane" });
    expect(p.rows[14]).toMatchObject({ flight: "4:50 PM", marker: "plane" });
    expect(p.rows.filter((r) => r.marker === "train").map((r) => r.date)).toEqual(["2028-04-08", "2028-04-10"]);
    // Arriving by train on the first night is not a move between bases.
    expect(p.rows[1]).toMatchObject({ marker: "dot", stay: "MIMARU TOKYO UENO EAST" });
    expect(p.rows.filter((r) => r.stay).map((r) => r.stay)).toEqual(["MIMARU TOKYO UENO EAST", "Hidatei Hanaougi", "MIMARU Kyoto Shinmachi Sanjo"]);
    expect(p.rows[11].name).toBe("Fushimi Inari and Kiyomizu");
  });

  it("the cruise: the ship is the stay, and the empty day with no name is a day at sea", () => {
    const p = pic("Silversea");
    expect(p.titleLines).toBe(2);
    expect(p.rows[0]).toMatchObject({ name: "Board Silver Spirit", flight: "8:15 AM", stay: "Silver Spirit", marker: "plane" });
    expect(p.rows[4]).toMatchObject({ name: "Day at sea", marker: "empty" });
    expect(p.rows[8]).toMatchObject({ name: "Day at sea", marker: "empty" });
    expect(p.rows[11]).toMatchObject({ flight: "4:05 PM", marker: "plane" });
  });

  it("names nothing it was not given: an empty day off a ship stays blank", () => {
    const t = all.find((j) => j.title === "New York")!;
    const days = build(t);
    days[1] = { ...days[1], cards: [] };
    const p = tripPicture({ title: t.title, start_date: t.start, end_date: t.end }, days);
    expect(p.rows[1]).toMatchObject({ name: "", marker: "empty", flight: null, stay: null });
  });

  it("a day of notes takes the first note's words (Costa Rica, 9 Mar)", () => {
    expect(pic("Costa Rica").rows[5].name).toBe("Sloth tour");
  });

  it("every journey: one row per day, a name that fits, one screen up to 15 days", () => {
    for (const t of all) {
      const p = tripPicture({ title: t.title, start_date: t.start, end_date: t.end }, build(t));
      expect(p.rows, t.title).toHaveLength(t.days.length);
      expect(p.height, t.title).toBe(PICTURE_H);
      for (const r of p.rows) {
        expect(r.name.length, `${t.title} ${r.date}: ${r.name}`).toBeLessThanOrEqual(30);
        expect(r.name, `${t.title} ${r.date}`).not.toMatch(/\b(and|the|then)…$/);
      }
      // A journey with flights opens and closes on a plane.
      if (p.rows.some((r) => r.flight)) expect(p.rows[p.rows.length - 1].marker, t.title).toBe("plane");
    }
  });

  it("prints every journey, to be read the way he would read it", () => {
    const out = all.map((t) => {
      const p = tripPicture({ title: t.title, start_date: t.start, end_date: t.end }, build(t));
      return [`${p.title} · ${p.range} · ${p.density} · row ${p.rowH}`, ...p.rows.map(line)].join("\n");
    }).join("\n\n");
    if (process.env.PICTURE_PRINT) console.log(out);
    expect(out).toContain("Tuscany");
  });
});

describe("shortName", () => {
  it("leaves a name that fits alone", () => {
    expect(shortName("Lucca", 28)).toBe("Lucca");
    expect(shortName("Florence - Davinci Museum", 28)).toBe("Florence - Davinci Museum");
  });
  it("keeps the place and drops the colour", () => {
    expect(shortName("Cinque Terre — villages by train and the beach", 28)).toBe("Cinque Terre");
    expect(shortName("Board Silver Spirit — Bridgetown", 28)).toBe("Board Silver Spirit");
    expect(shortName("Free Day - Pisa in the morning", 28)).toBe("Free Day");
  });
  it("keeps the day over the city it is in", () => {
    expect(shortName("Kyoto: Fushimi Inari and Kiyomizu", 28)).toBe("Fushimi Inari and Kiyomizu");
  });
  it("cuts on a whole word and never ends on a connector", () => {
    expect(shortName("Vatican + Sistine Chapel + St. Peter's", 28)).toBe("Vatican + Sistine Chapel…");
    expect(shortName("Park morning, then the Block Party", 28)).toBe("Park morning…");
  });
});

describe("pictureRange", () => {
  it("writes the dates once", () => {
    expect(pictureRange("2027-08-24", "2027-09-05")).toBe("24 Aug – 5 Sep 2027");
    expect(pictureRange("2028-04-01", "2028-04-15")).toBe("1 – 15 Apr 2028");
    expect(pictureRange("2027-12-28", "2028-01-03")).toBe("28 Dec 2027 – 3 Jan 2028");
    expect(pictureRange("2026-09-04", "2026-09-04")).toBe("4 Sep 2026");
  });
});

describe("pictureLayout", () => {
  it("rows flex between 40 and 64, and a long trip grows the picture", () => {
    expect(pictureLayout(4)).toMatchObject({ rowH: 64, density: "big", height: 812 });
    expect(pictureLayout(13)).toMatchObject({ rowH: 48, density: "normal", height: 812 });
    expect(pictureLayout(15)).toMatchObject({ rowH: 41, density: "tight", height: 812 });
    expect(pictureLayout(21).rowH).toBe(40);
    expect(pictureLayout(21).height).toBeGreaterThan(812);
    // A two-line name takes its room from the rows: the picture stays one screen.
    expect(pictureLayout(12, 2)).toMatchObject({ rowH: 49, height: 812 });
  });
});
