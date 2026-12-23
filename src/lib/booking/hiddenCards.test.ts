import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Two people on one flight become one card and the spare is archived. Bookings still read it (22 Dec 2026,
// Chris Voss Training): each flight showed twice, and a tap went to the hidden card and did nothing.
describe("an archived card is never a booking", () => {
  for (const f of ["src/components/plan/ToBookSection.tsx", "src/lib/booking/load.ts", "src/hooks/useEveOfDepartureToast.ts", "src/lib/trips/loadJourneys.ts"]) {
    it(f, () => {
      const reads = readFileSync(f, "utf8").split('from("cards")').slice(1);
      expect(reads.length).toBeGreaterThan(0);
      for (const r of reads) expect(r.slice(0, 420)).toMatch(/not\("archived", "is", true\)/);
    });
  }
});
