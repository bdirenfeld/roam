import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import { planKids } from "./draftRows";
import { createDays } from "./startHere";

// Phoenix, 20 Dec 2026: the day screen offered "Plan it for me" on a family's
// rest day (asked with kids false); the sheet asked with the real party and
// said every day was planned. Every caller now asks with planKids.
function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return walk(p);
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [p] : [];
  });
}

describe("every screen asks createDays the same way", () => {
  it("each createDays call passes planKids or the sheet's kids, never a literal", () => {
    const bad: string[] = [];
    for (const f of walk(path.resolve(__dirname, "../.."))) {
      const src = fs.readFileSync(f, "utf8");
      src.split("\n").forEach((line, i) => {
        if (!line.includes("createDays(") || /function createDays/.test(line)) return;
        if (!/planKids\(|, kids(, openEnd)?\)/.test(line)) bad.push(`${path.relative(process.cwd(), f)}:${i + 1}: ${line.trim()}`);
      });
    }
    expect(bad, "ask createDays with planKids(trip), as the sheet does").toEqual([]);
  });

  it("a party of five with no ages paces like a family", () => {
    expect(planKids({ party_ages: null, party_size: 5, start_date: "2027-04-08" })).toBe(true);
    expect(planKids({ party_ages: [40, 38], party_size: 2, start_date: "2027-04-08" })).toBe(false);
    expect(planKids({ party_ages: [72, 70], party_size: 2, start_date: "2027-04-08" })).toBe(true);
  });

  it("Phoenix: after four busy days the family rest day is not offered", () => {
    const days = Array.from({ length: 8 }, (_, i) => ({ id: `d${i + 1}`, date: `2027-04-${String(8 + i).padStart(2, "0")}`, day_number: i + 1 }));
    const card = (day: string, n: number) => ({ id: `${day}-${n}`, day_id: day, status: "in_itinerary", place: { type: "activity" } });
    const cards = ["d2", "d3", "d4", "d5"].flatMap((d) => [card(d, 1), card(d, 2)]) as never[];
    expect(createDays(days, cards, true)).not.toContain("d6");
  });
});
