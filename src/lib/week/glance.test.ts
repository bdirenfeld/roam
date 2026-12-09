import { describe, it, expect } from "vitest";
import data from "./fixtures/glance.json";
import type { Card, Day } from "@/types/database";
import { cardTimes } from "@/lib/cardTime";
import { brief, glanceDays, glanceHours, glanceWindow, stackStops, GLANCE_DAYS, type GlanceDay } from "./glance";

// Tuscany and Dad's Silversea cruise as they are in the live database on 8 Dec 2026 (notes stripped).
type T = { title: string; end_date: string; days: Day[]; cards: Card[] };
const trips = data.trips as unknown as T[];
const tuscany = trips.find((t) => t.title.startsWith("Tuscany"))!;
const cruise = trips.find((t) => t.title.startsWith("Silversea"))!;
const g = (t: T) => glanceDays(t.days, t.cards, t.end_date);
const on = (list: GlanceDay[], date: string) => list.find((d) => d.day.date === date)!;

describe("the sideways week on Tuscany (8 Dec 2026, mock E)", () => {
  const week = g(tuscany);

  it("a drive is a dotted line, never a block, and short hops say nothing", () => {
    const thu = on(week, "2027-08-26");
    expect(thu.stops.map((s) => s.name)).not.toContain("Lucca");
    expect(thu.legs).toHaveLength(4);
    expect(thu.legs.find((l) => l.start === 8 * 60 + 45)!.label).toBeNull(); // villa → Lucca, 10 min
  });

  it("every drive back to the villa says so, even a ten-minute one", () => {
    const thu = on(week, "2027-08-26");
    expect(thu.legs.find((l) => l.start === 20 * 60 + 45)!.label).toBe("→ Villa Zambaldi");
    expect(on(week, "2027-08-29").legs.find((l) => l.start === 20 * 60)!.label).toBe("→ Villa Zambaldi · 2h 15m");
  });

  it("a long drive or train says where to and how long", () => {
    expect(on(week, "2027-08-29").legs[0].label).toBe("→ Montepulciano · 2h 15m");
    const sat = on(week, "2027-08-28");
    expect(sat.legs.map((l) => l.icon)).toEqual(["leg_drive", "leg_train", "leg_train", "leg_drive"]);
    expect(sat.legs[2].label).toBe("→ Lucca · 1h 20m");
  });

  it("a stop inside a longer one sits over it instead of being pushed hours late", () => {
    const sun = on(week, "2027-08-29");
    expect(sun.stops.find((s) => s.name.startsWith("La Schiaccia"))!.inset).toBe(true);
    const cinque = on(week, "2027-09-01");
    expect(cinque.stops.find((s) => s.name === "Il Pirata delle 5 Terre")!.inset).toBe(true);
    expect(cinque.stops.find((s) => s.name === "Vernazza")!.inset).toBe(false);
  });

  it("the flights are grey bands, not blocks, and the villa reads as check in and check out", () => {
    expect(on(week, "2027-08-24").air[0].label).toBe("7pm → PSA");
    expect(on(week, "2027-08-25").stops.map((s) => s.name)).toContain("Check in · Villa Zambaldi");
    expect(on(week, "2027-09-05").stops.map((s) => s.name)).toContain("Check out · Villa Zambaldi");
    expect(week.flatMap((d) => d.stops).some((s) => s.card.place?.sub_type === "flight_arrival" && !s.card.details)).toBe(false);
  });

  it("each day is named as the rest of the app names it", () => {
    expect(on(week, "2027-08-24").subtitle).toBe("Travel day");
    expect(week.every((d) => d.subtitleKind === "name")).toBe(true);
  });
});

describe("the sideways week on the cruise (mock F)", () => {
  const week = g(cruise);

  it("the port names its day and is not a block", () => {
    const tue = on(week, "2027-01-05");
    expect(tue).toMatchObject({ subtitle: "Castries", subtitleKind: "port" });
    expect(tue.stops.map((s) => s.name)).toEqual(["St Lucia Highlights", "Castries Market"]);
  });

  it("time on the ship is blue, labelled with when it sails; a sea day says At sea", () => {
    // As the computer week says it: "On board" on the blue, opening the port the ship left; "Docked in".
    const fdf = on(week, "2027-01-06");
    expect(fdf.ship.map((x) => x.label)).toEqual(["On board", "On board"]);
    expect(fdf.ship.every((x) => x.card)).toBe(true);
    expect(fdf.docks.map((d) => d.label)).toEqual(["Docked in Fort-de-France · 8am"]);
    expect(on(week, "2027-01-10").ship.at(-1)!.label).toBe("On board");
    expect(on(week, "2027-01-08")).toMatchObject({ subtitle: "At sea", subtitleKind: "sea", stops: [] });
  });

  it("the flight down is a band from takeoff, and boarding starts the blue", () => {
    const mon = on(week, "2027-01-04");
    expect(mon.air[0]).toMatchObject({ start: 8 * 60 + 15, label: "8:15am → BGI" });
    expect(mon.ship[0].start).toBe(18 * 60 + 30);
  });
});

describe("geometry", () => {
  it("every stop gets a readable line, a long name two when there is room, and nothing overlaps", () => {
    for (const t of [tuscany, cruise]) {
      const week = g(t);
      const { from } = glanceHours(week);
      for (const d of week) {
        const placed = stackStops(d.stops, 24, from).filter((p) => !p.stop.inset);
        placed.forEach((p, i) => {
          expect(p.height).toBeGreaterThanOrEqual(14);
          const next = placed[i + 1];
          const room = next ? (next.stop.start / 60 - from) * 24 - p.top - 1 : Infinity;
          if (p.stop.name.length > 15 && room >= 26) expect(p.height).toBeGreaterThanOrEqual(26);
          if (i) expect(p.top).toBeGreaterThan(placed[i - 1].top + placed[i - 1].height);
        });
      }
    }
  });

  it("a pushed-down stop drifts minutes, not hours", () => {
    for (const t of [tuscany, cruise]) {
      const week = g(t);
      const { from } = glanceHours(week);
      for (const d of week) {
        for (const p of stackStops(d.stops, 24, from).filter((q) => !q.stop.inset)) {
          const trueTop = (p.stop.start / 60 - from) * 24;
          expect(p.top - trueTop).toBeLessThan(12); // under half an hour at 24 px an hour
        }
      }
    }
  });

  it("a stop inside a longer one nests below its name, readable and inside the longer block", () => {
    const week = g(tuscany);
    const { from } = glanceHours(week);
    const cinque = week.find((d) => d.stops.some((s) => s.name === "Vernazza"))!;
    const placed = stackStops(cinque.stops, 30, from, { line: 13, charsPerLine: 22 });
    const vern = placed.find((p) => p.stop.name === "Vernazza")!;
    const kids = placed.filter((p) => p.stop.inset && p.stop.start >= vern.stop.start && p.stop.start < vern.stop.end);
    expect(kids.map((k) => k.stop.name)).toEqual(["Il Pirata delle 5 Terre", "Castello di Vernazza"]);
    expect(vern.kids).toBe(true);
    expect(vern.showTime).toBe(false);
    kids.forEach((k, i) => {
      expect(k.top).toBeGreaterThanOrEqual(vern.top + 15); // below Vernazza's own line
      expect(k.top + k.height).toBeLessThanOrEqual(vern.top + vern.height); // inside its block
      if (i) expect(k.top).toBeGreaterThan(kids[i - 1].top + kids[i - 1].height); // never on each other
    });
    // Every stop in the flow still clears the one before, the grown Vernazza included.
    const flow = placed.filter((p) => !p.stop.inset);
    flow.forEach((p, i) => { if (i) expect(p.top).toBeGreaterThan(flow[i - 1].top + flow[i - 1].height); });
  });

  it("the grid covers 8 am to 10 pm, stretched for an earlier start or a later finish", () => {
    expect(glanceHours(g(tuscany))).toEqual({ from: 8, to: 23 }); // home from the Bravio at 10:15 pm
    expect(glanceHours(g(cruise))).toEqual({ from: 7, to: 22 }); // disembark at 7 am
    expect(glanceHours([])).toEqual({ from: 8, to: 22 });
  });
});

const cardTimesStart = (c: Parameters<typeof cardTimes>[0]) => cardTimes(c).start;

describe("the all-day row", () => {
  it("names where you sleep, the port or the sea, then the untimed cards", () => {
    const tus = g(tuscany);
    const villaNight = tus.find((d) => d.day.date === "2027-08-31")!;
    expect(villaNight.allDay[0]).toMatchObject({ kind: "stay", label: "Villa Zambaldi" });
    expect(villaNight.allDay[0].card).not.toBeNull(); // a tap opens the stay
    const ship = g(cruise);
    const castries = ship.find((d) => d.allDay.some((a) => a.kind === "port" && a.label === "Castries"));
    expect(castries).toBeTruthy();
    expect(ship.some((d) => d.allDay[0]?.kind === "sea")).toBe(true);
    for (const d of [...tus, ...ship]) {
      for (const a of d.allDay.filter((x) => x.kind === "untimed")) expect(a.card && !cardTimesStart(a.card)).toBe(true);
    }
  });
});

describe("brief", () => {
  it("drops a bracketed aside, never the whole name", () => {
    expect(brief("Cantina De' Pucci (Restaurant & Wine Window)")).toBe("Cantina De' Pucci");
    expect(brief("Florence (Santa Maria Novella)")).toBe("Florence");
    expect(brief("(Untitled)")).toBe("(Untitled)");
  });
});

describe("glanceWindow", () => {
  const days = Array.from({ length: 13 }, (_, i) => ({ id: `d${i}`, date: `2027-08-${String(24 + i).padStart(2, "0")}` }));
  it("shows the week that holds the day you are on, and pages by a week", () => {
    expect(glanceWindow(days, "d3")).toMatchObject({ page: 0, pages: 2 });
    expect(glanceWindow(days, "d3").days).toHaveLength(GLANCE_DAYS);
    expect(glanceWindow(days, "d9").days.map((d) => d.id)).toEqual(["d7", "d8", "d9", "d10", "d11", "d12"]);
    expect(glanceWindow(days, "d3", 1).page).toBe(1);
    expect(glanceWindow(days, "d3", 5).page).toBe(1); // never past the last week
    expect(glanceWindow(days, "missing").page).toBe(0);
  });
});
