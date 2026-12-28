import { describe, it, expect } from "vitest";
import { readRecommendedBy, isRecommended, recommendedByLine, recommendedLink, sameSite, withRecommendedBy, syncRecommendedBy, shareRecommendedBy } from "./recommendedBy";

describe("recommendedBy", () => {
  it("reads a trimmed name", () => {
    expect(readRecommendedBy({ recommended_by: "  Gorav " })).toBe("Gorav");
  });
  it("treats blank, missing and non-string as no recommender", () => {
    for (const d of [null, undefined, "x", {}, { recommended_by: "" }, { recommended_by: "   " }, { recommended_by: 3 }]) {
      expect(readRecommendedBy(d)).toBeNull();
      expect(isRecommended(d)).toBe(false);
    }
  });
  it("isRecommended is true for a real name (the Recommended pill)", () => {
    expect(isRecommended({ recommended_by: "TikTok" })).toBe(true);
  });
  it("writes the one phrasing", () => {
    expect(recommendedByLine("Rita")).toBe("via Rita");
  });
});

// The links on his recommended cards, 16 Nov 2026: TikTok posts and Bourdain articles count; map picks do not.
describe("recommendedLink — back to what you saw", () => {
  it("a TikTok share link opens the post, named tiktok.com", () => {
    expect(recommendedLink("https://vt.tiktok.com/ZSabc123/")).toEqual({ url: "https://vt.tiktok.com/ZSabc123/", host: "tiktok.com" });
    expect(recommendedLink("https://www.tiktok.com/@x/video/1")?.host).toBe("tiktok.com");
  });
  it("an article counts", () => {
    expect(recommendedLink("https://eatlikebourdain.com/rome/")?.host).toBe("eatlikebourdain.com");
  });
  it("a Google Maps link is not what you saw", () => {
    expect(recommendedLink("https://maps.google.com/?cid=123")).toBeNull();
    expect(recommendedLink("https://www.google.com/maps/dir/?api=1&destination=x")).toBeNull();
    expect(recommendedLink("https://maps.app.goo.gl/abc")).toBeNull();
  });
  it("nothing, or not a web link, is nothing", () => {
    expect(recommendedLink(null)).toBeNull();
    expect(recommendedLink("javascript:alert(1)")).toBeNull();
    expect(recommendedLink("not a url")).toBeNull();
  });
});

describe("sameSite — the saved page and the website are one site (16 Nov 2026)", () => {
  it("My Tuscan Kitchen: the class page and the Google-listed site", () => {
    expect(sameSite("https://www.ariannandfriends.com/cooking-classes/?utm_source=googlemybusiness", "https://www.ariannandfriends.com/cooking-classes/pizza-dessert-cooking/")).toBe(true);
  });
  it("www. or not is the same site; different sites are not", () => {
    expect(sameSite("https://example.com/a", "https://www.example.com/b")).toBe(true);
    expect(sameSite("https://example.com", "https://vt.tiktok.com/x")).toBe(false);
  });
  it("missing or broken links are not the same site", () => {
    expect(sameSite(null, "https://a.com")).toBe(false);
    expect(sameSite("nope", "https://a.com")).toBe(false);
  });
});

describe("changing the name changes it on the place's other cards (28 Dec 2026)", () => {
  // A stand-in for the database: the cards table, and what was written to it.
  const fake = (rows: { id: string; trip_id: string; place_id: string; details: unknown }[]) => {
    const wrote: Record<string, unknown> = {};
    const db = {
      from: () => ({
        select: () => {
          const f: Record<string, string> = {};
          const q = { eq: (k: string, v: string) => { f[k] = v; return q; }, neq: (_k: string, v: string) => Promise.resolve({ data: rows.filter((r) => r.trip_id === f.trip_id && r.place_id === f.place_id && r.id !== v), error: null }) };
          return q;
        },
        update: (row: { details: Record<string, unknown> }) => ({ eq: (_k: string, id: string) => { wrote[id] = row.details; return Promise.resolve({ error: null }); } }),
      }),
    };
    return { db, wrote };
  };
  const rows = [
    { id: "saved", trip_id: "t", place_id: "ostuni", details: { recommended_by: "Visit", notes: "white town" } },
    { id: "day", trip_id: "t", place_id: "ostuni", details: { recommended_by: "Visit", plan: { day: "d1", start: null } } },
    { id: "other", trip_id: "t", place_id: "lecce", details: { recommended_by: "Visit" } },
    { id: "else", trip_id: "t2", place_id: "ostuni", details: { recommended_by: "Visit" } },
  ];

  it("sets and clears the name, and keeps everything else on the card", () => {
    expect(withRecommendedBy({ notes: "x" }, " Gorav ")).toEqual({ notes: "x", recommended_by: "Gorav" });
    expect(withRecommendedBy({ notes: "x", recommended_by: "Gorav" }, "  ")).toEqual({ notes: "x" });
    expect(withRecommendedBy(null, "Gorav")).toEqual({ recommended_by: "Gorav" });
  });

  it("cleared on the day's card: the saved card of the same place loses it too, and no other card is touched", async () => {
    const { db, wrote } = fake(rows);
    expect(await syncRecommendedBy(db, { id: "day", trip_id: "t", place_id: "ostuni" }, "")).toBe(1);
    expect(wrote).toEqual({ saved: { notes: "white town" } });
  });

  it("changed on the saved card: the day's card gets the new name and keeps its plan mark", async () => {
    const { db, wrote } = fake(rows);
    await syncRecommendedBy(db, { id: "saved", trip_id: "t", place_id: "ostuni" }, "Gorav");
    expect(wrote).toEqual({ day: { recommended_by: "Gorav", plan: { day: "d1", start: null } } });
  });

  it("writes nothing when the other card already says the same, or the card has no place", async () => {
    const a = fake(rows);
    expect(await syncRecommendedBy(a.db, { id: "day", trip_id: "t", place_id: "ostuni" }, "Visit")).toBe(0);
    expect(await syncRecommendedBy(a.db, { id: "x", trip_id: "t", place_id: null }, "Gorav")).toBe(0);
    expect(a.wrote).toEqual({});
  });
});

describe("the screen's copy follows the change (28 Dec 2026)", () => {
  const list = [
    { id: "saved", place_id: "ostuni", details: { recommended_by: "Visit", notes: "white town" } },
    { id: "day", place_id: "ostuni", details: { recommended_by: "Visit" } },
    { id: "other", place_id: "lecce", details: { recommended_by: "Visit" } },
  ];
  it("cleared on the day's card: the saved card of the same place loses it, others keep theirs", () => {
    const next = shareRecommendedBy(list, { id: "day", place_id: "ostuni", details: {} });
    expect(next.map((c) => c.details)).toEqual([{ notes: "white town" }, { recommended_by: "Visit" }, { recommended_by: "Visit" }]);
  });
  it("renamed: the other card takes the new name", () => {
    expect(shareRecommendedBy(list, { id: "saved", place_id: "ostuni", details: { recommended_by: "Gorav" } })[1].details).toEqual({ recommended_by: "Gorav" });
  });
  it("the same list comes back when nothing changes, or the card has no place", () => {
    expect(shareRecommendedBy(list, { id: "day", place_id: "ostuni", details: { recommended_by: "Visit" } })).toBe(list);
    expect(shareRecommendedBy(list, { id: "x", place_id: null, details: {} })).toBe(list);
  });
});
