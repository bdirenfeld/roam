import { describe, it, expect } from "vitest";
import { dayFlow, dropTown, travelHeading } from "./dayFlow";

// Tuscany Sat 28 Aug 2027 as the live rows hold it (12 Nov 2026).
type C = { id: string; start_time: string | null; end_time: string | null; leg?: boolean; dest?: string };
const SAT28: C[] = [
  { id: "drive", start_time: "08:00:00", end_time: "08:10:00", leg: true, dest: "Lucca station" },
  { id: "train", start_time: "08:25:00", end_time: "09:25:00", leg: true, dest: "Florence (Santa Maria Novella)" },
  { id: "david", start_time: "10:00:00", end_time: "11:15:00" },
  { id: "duomo", start_time: "11:30:00", end_time: "12:45:00" },
  { id: "pucci", start_time: "12:50:00", end_time: "13:05:00" },
  { id: "pino", start_time: "13:20:00", end_time: "14:05:00" },
  { id: "vivoli", start_time: "14:10:00", end_time: "14:40:00" },
  { id: "trainHome", start_time: "15:00:00", end_time: "16:20:00", leg: true, dest: "Lucca" },
  { id: "driveHome", start_time: "16:25:00", end_time: "16:40:00", leg: true, dest: "Villa Zambaldi" },
  { id: "dinner", start_time: "18:00:00", end_time: "19:00:00" },
];
const flow = (cards: C[]) => dayFlow(cards, (c) => !!c.leg, (c) => c.dest ?? "", ["Villa Zambaldi"]);
const shape = (cards: C[]) => flow(cards).map((i) => i.kind === "travel" ? `${i.leave ? "LEAVE " : ""}${i.ids.join("+")}→${i.dest}` : i.kind === "heading" ? `# ${i.text}` : i.card.id);

describe("dayFlow", () => {
  it("Sat 28: leave, In Florence, back, Back at the villa", () => {
    expect(shape(SAT28)).toEqual([
      "LEAVE drive+train→Florence",
      "# In Florence",
      "david", "duomo", "pucci", "pino", "vivoli",
      "trainHome+driveHome→Villa",
      "# Back at the villa",
      "dinner",
    ]);
  });

  it("a day with no travel is just its cards", () => {
    const quiet = SAT28.filter((c) => !c.leg);
    expect(shape(quiet)).toEqual(quiet.map((c) => c.id));
  });

  it("a drive after breakfast is not 'Leave'; nothing after the last leg means no heading", () => {
    const day: C[] = [
      { id: "coffee", start_time: "08:00:00", end_time: "08:30:00" },
      { id: "drive", start_time: "09:40:00", end_time: "10:40:00", leg: true, dest: "My Tuscan Kitchen" },
      { id: "class", start_time: "10:45:00", end_time: "13:15:00" },
      { id: "home", start_time: "13:30:00", end_time: "14:30:00", leg: true, dest: "Villa Zambaldi" },
    ];
    expect(shape(day)).toEqual(["coffee", "drive→My Tuscan Kitchen", "# In My Tuscan Kitchen", "class", "home→Villa"]);
  });

  it("the run's times span the whole run", () => {
    const t = flow(SAT28)[0];
    expect(t.kind === "travel" && [t.startMin, t.endMin]).toEqual([480, 565]);
  });
});

describe("dropTown", () => {
  it("drops the last part only when there is more than one", () => {
    expect(dropTown("Via Ricasoli, 58/60, Firenze")).toBe("Via Ricasoli, 58/60");
    expect(dropTown("Firenze")).toBe("Firenze");
    expect(dropTown(null)).toBeNull();
  });
});

describe("the phone day uses it", () => {
  it("CardTimeline draws travel lines and headings from dayFlow, and a joined line opens the one travel card", async () => {
    const { readFileSync } = await import("node:fs");
    const t = readFileSync("src/components/day/CardTimeline.tsx", "utf8");
    expect(t).toContain("dayFlow(");
    expect(t).toContain('data-travel-line="1"');
    expect(t).toContain("onRunTap");
    const m = readFileSync("src/components/day/DayMap.tsx", "utf8");
    expect(m).toMatch(/!isTravelLeg\(c\)/);
  });
});

describe("the trip map shows no travel", () => {
  it("FullMapClient's place check leaves travel legs out (no pin, so no line); the popup X always closes", async () => {
    const { readFileSync } = await import("node:fs");
    const f = readFileSync("src/components/map/FullMapClient.tsx", "utf8");
    // The check itself moved to lib/map/journeyFrame (21 Dec 2026); the map uses it.
    expect(f).toContain("import { isRealPlace } from \"@/lib/map/journeyFrame\"");
    expect(readFileSync("src/lib/map/journeyFrame.ts", "utf8")).toMatch(/function isRealPlace[\s\S]{0,400}!isTravelLeg\(card\)/);
    const p = readFileSync("src/components/map/MapPinPopup.tsx", "utf8");
    expect(p).not.toContain("setPhotosOpen(false) : onClose()");
  });
});

describe("day map: stations, no lines; list numbers match pins", () => {
  it("DayMap draws small station markers and no dashed legs; numbers skip travel legs; rows show them", async () => {
    const { readFileSync } = await import("node:fs");
    const m = readFileSync("src/components/day/DayMap.tsx", "utf8");
    expect(m).toContain("data-station-pin");
    expect(m).not.toContain("drawLegs(map");
    expect(readFileSync("src/components/day/DayViewClient.tsx", "utf8")).toContain("mappableCards.filter((c) => !isTravelLeg(c))");
    expect(readFileSync("src/components/cards/CardSurface.tsx", "utf8")).toContain("data-pin-number");
  });
});

describe("dayFlow: a cruise's port of call (Don's Iceland, Wed 21 Jul 2027)", () => {
  type P = { id: string; start_time: string | null; end_time: string | null; title: string; port?: boolean };
  const portOpt = { is: (c: P) => !!c.port, name: (c: P) => c.title };
  const noLeg = () => false;
  const day: P[] = [
    { id: "port", start_time: "07:00:00", end_time: "18:00:00", title: "Grundarfjörður", port: true },
    { id: "walk", start_time: "09:00:00", end_time: "11:00:00", title: "Kirkjufell walk" },
    { id: "lunch", start_time: "12:30:00", end_time: null, title: "Bjargarsteinn" },
    { id: "show", start_time: "20:00:00", end_time: null, title: "Show on board" },
  ];

  it("docks, the stops ashore under 'In Grundarfjörður', all aboard, then the evening on the ship", () => {
    const f = dayFlow(day, noLeg, (c) => c.title, [], portOpt);
    expect(f.map((i) => i.kind === "card" ? i.card.id : i.kind === "heading" ? `h:${i.text}` : i.kind === "port" ? i.phase : "travel")).toEqual(
      ["arrive", "h:In Grundarfjörður", "walk", "lunch", "aboard", "show"],
    );
    const arrive = f[0] as Extract<typeof f[number], { kind: "port" }>;
    expect(arrive.hoursAshore).toBe(11);
    expect(arrive.min).toBe(7 * 60);
    expect((f[4] as { min: number }).min).toBe(18 * 60);
  });

  it("all aboard closes the day when nothing comes after it", () => {
    const f = dayFlow(day.slice(0, 3), noLeg, (c) => c.title, [], portOpt);
    expect(f[f.length - 1]).toMatchObject({ kind: "port", phase: "aboard" });
  });

  it("a port with no end time has no all aboard and no hours", () => {
    const f = dayFlow([{ ...day[0], end_time: null }, day[1]], noLeg, (c) => c.title, [], portOpt);
    expect(f.map((i) => i.kind)).toEqual(["port", "heading", "card"]);
    expect((f[0] as { hoursAshore: number | null }).hoursAshore).toBeNull();
  });

  it("without the port option nothing changes (every other journey)", () => {
    const f = dayFlow(day, noLeg, (c) => c.title, []);
    expect(f.every((i) => i.kind === "card")).toBe(true);
  });
});

describe("dayFlow: a night in port (17 Nov 2026)", () => {
  type P = { id: string; start_time: string | null; end_time: string | null; title: string; port?: boolean; night?: boolean };
  const isa: P = { id: "isa", start_time: "08:00:00", end_time: "18:00:00", title: "Ísafjörður", port: true, night: true };
  const opt = (carry: P[] = []) => ({ is: (c: P) => !!c.port, name: (c: P) => c.title, overnight: (c: P) => !!c.night, carry });

  it("the arrival day docks and counts 34 hours ashore, with no all aboard that evening", () => {
    const f = dayFlow([isa, { id: "dinner", start_time: "19:00:00", end_time: null, title: "Dinner in town" }], () => false, (c) => c.title, [], opt());
    expect(f.map((i) => i.kind === "port" ? i.phase : i.kind === "card" ? i.card.id : i.kind)).toEqual(["arrive", "heading", "dinner"]);
    expect((f[0] as { hoursAshore: number }).hoursAshore).toBe(34);
  });

  it("the next day closes the stay with all aboard at 6pm, among that day's plans", () => {
    const f = dayFlow([{ id: "kayak", start_time: "09:00:00", end_time: "12:00:00", title: "Fjord kayak" }, { id: "show", start_time: "20:00:00", end_time: null, title: "Show" }], () => false, (c) => c.title, [], opt([isa]));
    expect(f.map((i) => i.kind === "port" ? `${i.phase}:${i.name}` : i.kind === "card" ? i.card.id : i.kind)).toEqual(["kayak", "aboard:Ísafjörður", "show"]);
  });
});

describe("ride headings: Leave for, Back to, or To (29 Nov 2026)", () => {
  const rides = (cards: C[]) => flow(cards).flatMap((i) => (i.kind === "travel" ? [{ dest: i.dest, leave: i.leave, back: i.back }] : []));
  it("rides to new places in the middle of a day read 'To', not 'Back to' (the sample's Saturday)", () => {
    const sat: C[] = [
      { id: "leons", start_time: "08:00:00", end_time: "08:30:00", dest: "Leon's Bagels" },
      { id: "toMuseum", start_time: "08:55:00", end_time: "09:20:00", leg: true, dest: "Museum of Natural History" },
      { id: "museum", start_time: "09:30:00", end_time: "12:30:00", dest: "Museum of Natural History" },
      { id: "toMilk", start_time: "13:30:00", end_time: "13:50:00", leg: true, dest: "Milk Bar" },
      { id: "milk", start_time: "14:00:00", end_time: "16:30:00", dest: "Milk Bar" },
    ];
    expect(rides(sat)).toEqual([
      { dest: "Museum of Natural History", leave: false, back: false },
      { dest: "Milk Bar", leave: false, back: false },
    ]);
  });
  it("going back to where you're staying, or somewhere already been today, still reads 'Back to'", () => {
    expect(rides(SAT28)).toEqual([
      { dest: "Florence", leave: true, back: false },
      { dest: "Villa", leave: false, back: true },
    ]);
    const loop: C[] = [
      { id: "duomo", start_time: "09:00:00", end_time: "10:00:00", dest: "Duomo" },
      { id: "toUffizi", start_time: "10:10:00", end_time: "10:20:00", leg: true, dest: "Uffizi" },
      { id: "uffizi", start_time: "10:30:00", end_time: "12:00:00", dest: "Uffizi" },
      { id: "toDuomo", start_time: "12:10:00", end_time: "12:20:00", leg: true, dest: "Duomo" },
    ];
    expect(rides(loop).map((r) => r.back)).toEqual([false, true]);
  });
  it("the words", () => {
    expect(travelHeading(true, false, "Florence")).toBe("Leave for Florence");
    expect(travelHeading(false, true, "Villa")).toBe("Back to Villa");
    expect(travelHeading(false, false, "Milk Bar")).toBe("To Milk Bar");
  });
});

describe("a ride back to where an earlier ride started reads 'Back to' (Japan, 29 Nov 2026)", () => {
  type L = C & { from?: string };
  it("Kyoto Station → Universal Studios, then Universal Studios → Kyoto Station", () => {
    const day: L[] = [
      { id: "out", start_time: "08:00:00", end_time: "08:30:00", leg: true, dest: "Universal Studios Japan", from: "Kyoto Station" },
      { id: "usj", start_time: "09:00:00", end_time: "18:00:00", dest: "Universal Studios Japan" },
      { id: "home", start_time: "18:30:00", end_time: "19:00:00", leg: true, dest: "Kyoto Station", from: "Universal Studios Japan" },
    ];
    const f = dayFlow(day, (c) => !!c.leg, (c) => c.dest ?? "", [], undefined, (c) => c.from);
    expect(f.flatMap((i) => (i.kind === "travel" ? [travelHeading(i.leave, i.back, i.dest)] : []))).toEqual(["Leave for Universal Studios Japan", "Back to Kyoto"]);
  });
});
