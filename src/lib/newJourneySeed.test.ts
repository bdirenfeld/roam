import { describe, it, expect } from "vitest";
import { parseNewJourneySeed, buildNewJourneyHref, isShareReturn } from "./newJourneySeed";

describe("the Plan a journey deep link", () => {
  it("round-trips dates and a destination", () => {
    const href = buildNewJourneyHref({ start: "2027-05-01", end: "2027-05-04", destDisplay: "Kyoto", destLat: 35.01, destLng: 135.77 });
    expect(parseNewJourneySeed(new URLSearchParams(href.split("?")[1]))).toMatchObject({ start: "2027-05-01", end: "2027-05-04", destDisplay: "Kyoto", destLat: 35.01, destLng: 135.77 });
  });
  it("drops an end before its start but keeps the destination", () => {
    const s = parseNewJourneySeed(new URLSearchParams("start=2027-05-04&end=2027-05-01&destName=Kyoto&destLat=35&destLng=135"));
    expect(s?.start).toBeUndefined();
    expect(s?.destDisplay).toBe("Kyoto");
  });
  it("carries a share's way back (30 Nov 2026), and nothing that isn't the share screen", () => {
    const href = buildNewJourneyHref({ destDisplay: "Kyoto", destLat: 35, destLng: 135, then: "/share?choose=g1" });
    expect(parseNewJourneySeed(new URLSearchParams(href.split("?")[1]))?.then).toBe("/share?choose=g1");
    expect(isShareReturn("https://evil.example/share?x")).toBe(false);
    expect(isShareReturn("//evil.example")).toBe(false);
    expect(parseNewJourneySeed(new URLSearchParams("then=https://evil.example"))?.then).toBeUndefined();
  });
});
