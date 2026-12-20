/**
 * Which Unsplash result becomes a journey's cover (20 Dec 2026).
 * "Palm Springs, CA, USA" put a DeLorean photo shoot first ("woman sitting on
 * the gray vehicle"); a cover should show the place, so skip photos whose
 * description is about people, vehicles or a room, and fall back to the first
 * result when every one is.
 */
export type CoverResult = { alt_description?: string | null; description?: string | null; urls?: { regular?: string } };

const OFF_PLACE = /\b(wom[ae]n|m[ae]n|girls?|boys?|person|people|couple|child(ren)?|kids?|portrait|selfie|model|cars?|vehicles?|trucks?|motorcycles?|quad bike|bikes?|room|bedroom|kitchen|bookshel(f|ves)|books?|food|plate|drinks?|cocktail|dog|cat)\b/i;

export function pickCover(results: CoverResult[] | undefined): string | null {
  const withUrl = (results ?? []).filter((r) => r.urls?.regular);
  if (!withUrl.length) return null;
  const good = withUrl.find((r) => !OFF_PLACE.test(`${r.alt_description ?? ""} ${r.description ?? ""}`));
  return (good ?? withUrl[0]).urls!.regular!;
}
