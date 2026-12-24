import { describe, it, expect } from "vitest";
import { linkFor } from "./link";

const h = (over = {}) => ({ placeId: "g1", name: "Piazza Napoleone", title: null as string | null, source: null as { name: string; url: string } | null, website: null as string | null, ...over });

describe("every event goes somewhere", () => {
  it("its tickets, or the page that named it", () => {
    expect(linkFor(h({ placeId: "tm:1", title: "Mannarino", source: { name: "Ticketmaster", url: "https://t.com/1" } }), null)).toEqual({ label: "Tickets", url: "https://t.com/1" });
    expect(linkFor(h({ title: "Lucca Summer Festival", source: { name: "www.luccasummerfestival.com", url: "https://l.com" } }), null)?.label).toBe("luccasummerfestival.com");
  });
  it("or a search for it, for this trip's year", () => {
    expect(linkFor(h({ title: "Lucca Summer Festival", source: { name: "x", url: "" } }), "2027-08-24")).toEqual({ label: "Look it up", url: "https://www.google.com/search?q=Lucca%20Summer%20Festival%20Piazza%20Napoleone%202027" });
  });
  it("a place has its own site, or none", () => {
    expect(linkFor(h({ website: "https://a.it" }), null)).toEqual({ label: "Website", url: "https://a.it" });
    expect(linkFor(h(), null)).toBeNull();
  });
});
