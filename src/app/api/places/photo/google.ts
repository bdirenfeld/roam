// The one Google Places Photo request Roam makes, used only by the photo store
// (./store.ts, lib/places/photoStore). Server only.

import { PHOTO_WIDTH, type PhotoSize } from "@/lib/places/photoCache";

// Google answers a valid photo_reference with a 302 to its image CDN; an
// expired or invalid ref gets a 400/403 with no Location. The status lets the
// caller tell "ref went stale" apart from network failure.
export async function resolvePhotoLocation(photoRef: string, apiKey: string, size: PhotoSize = "full") {
  const photoUrl = new URL("https://maps.googleapis.com/maps/api/place/photo");
  photoUrl.searchParams.set("photoreference", photoRef);
  photoUrl.searchParams.set("maxwidth", PHOTO_WIDTH[size]);
  photoUrl.searchParams.set("key", apiKey);
  try {
    const res = await fetch(photoUrl.toString(), { redirect: "manual" });
    return { location: res.headers.get("location"), status: res.status };
  } catch {
    return { location: null, status: 0 };
  }
}
