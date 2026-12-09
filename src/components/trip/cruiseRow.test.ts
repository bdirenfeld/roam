import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

// 6 Oct 2026: the cruise switch sits right after the word and says yes or no on
// its own. 9 Dec 2026: it lives only on the new-journey form now; Settings dropped it.
describe("cruise row", () => {
  it("the new-journey form has the switch, with no yes/no words beside it", () => {
    const src = readFileSync(join(process.cwd(), "src/components/trip/NewJourneyForm.tsx"), "utf8");
    expect(src).not.toContain('"Yes, on a ship"');
    expect(src).toContain('aria-label="Cruise"');
  });
  it("Settings has no cruise switch", () => {
    const src = readFileSync(join(process.cwd(), "src/components/trip/TripSettingsClient.tsx"), "utf8");
    expect(src).not.toContain('aria-label="Cruise"');
  });
});
