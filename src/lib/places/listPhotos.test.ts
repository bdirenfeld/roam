import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { LIST_PHOTOS } from "./photoSlides";

// 1 Jan 2027, the Google bill: in December 3,214 places had photos bought and 857 of them were
// ever saved. The other 73% were bought because the place appeared in a LIST. A list row may
// show a copy we hold; it may never ask Google. These read the files, so a new list that buys
// fails here and not on next month's bill.
const src = (p: string) => readFileSync(join(process.cwd(), "src", p), "utf8");
const BUYS = /\bstoredPhotos\s*\(/;

describe("a list buys at most three photos from Google", () => {
  it("only the top three rows of a search may buy; every other row asks for a copy we hold", () => {
    const row = src("components/map/search/PlacePhoto.tsx");
    expect((row.match(/\/api\/places\/photos\?/g) ?? []).length).toBe(1);
    expect(row).toContain('/api/places/photos?${buy ? "" : "kept=1&"}count=1');
    expect(row).toMatch(/buy = false/);
    expect(LIST_PHOTOS).toBe(3);
    const list = src("components/map/search/MapSearch.tsx");
    expect((list.match(/<RowPhoto /g) ?? []).length).toBe(1);
    expect(list).toContain("buy={i < LIST_PHOTOS}");
    expect(list).toContain("rows.map(row)");
  });
  it("kept=1 on the photos route never reaches the store that buys", () => {
    const route = src("app/api/places/photos/route.ts");
    expect(route).toMatch(/const bought = listRow \? null : await storedPhotos\(/);
    expect((route.match(/storedPhotos\(/g) ?? []).length).toBe(1);
  });
  it("Find's results and a stay search's list read what is held", () => {
    expect(src("app/api/find/route.ts")).not.toMatch(BUYS);
    expect(src("app/api/search/route.ts")).not.toMatch(BUYS);
    // placeExtras buys only when given a count; the search gives none, a pasted listing (his own) gives 1.
    expect(src("app/api/stays/_shared.ts")).toMatch(/placeExtras\(key: string, googlePlaceId: string, photoCount = 0\)/);
    expect(src("app/api/stays/search/route.ts")).toMatch(/placeExtras\(key, s\.c\.google_place_id as string\)\)/);
  });
  it("opening a gallery does not have the server copy the rest in", () => {
    expect(src("components/cards/PlacePhotoGallery.tsx")).not.toContain("photo/warm");
    expect(src("app/api/places/photo/warm/route.ts")).not.toMatch(BUYS);
  });
  it("an opened place and a stay's card buy the cover, then one photo a swipe", () => {
    for (const f of ["components/map/search/PlacePanel.tsx", "components/map/StayCardSheet.tsx"]) {
      expect(src(f)).toContain("usePlacePhotos(");
      expect(src(f)).not.toMatch(/api\/places\/photos\?[^`"']*count=3/);
    }
  });
});
