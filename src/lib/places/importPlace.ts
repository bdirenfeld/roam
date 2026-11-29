/**
 * One Google place into the user's places, enriched (details, hours, photos, category), or the
 * one they already have. Shared by /api/places/bulk-import and the Roam connector (lib/mcp,
 * 28 Nov 2026) so both write places the same way. Never writes when the place already exists.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchPlaceDetails } from "@/lib/places/fetchDetails";
import { inferTypeOrSight } from "@/lib/places/inferType";
import { cachedLookup, cacheKey } from "@/lib/places/lookupCache";

export interface Defaults { type: string; sub_type: string }
export type Imported = { place_id: string; google_place_id: string; title: string; created: boolean; lat: number | null; lng: number | null; address: string | null };
export type Failed = { google_place_id: string; reason: string };

export async function importGooglePlace(db: SupabaseClient, userId: string, googlePlaceId: string, apiKey: string, defaults: Defaults | null): Promise<Imported | Failed> {
  const { data: existing } = await db.from("places").select("id, title, lat, lng, address").eq("user_id", userId).eq("google_place_id", googlePlaceId).maybeSingle();
  if (existing) {
    const e = existing as { id: string; title: string; lat: number | null; lng: number | null; address: string | null };
    return { place_id: e.id, google_place_id: googlePlaceId, title: e.title, created: false, lat: e.lat, lng: e.lng, address: e.address };
  }
  // A place's details are the same for everyone: the first person to add it pays, the rest read the
  // shared cache for 30 days (29 Nov 2026, scale brief). A failure is never cached.
  let failed: { reason: string } | null = null;
  const details = await cachedLookup("details", cacheKey("details", googlePlaceId), 30, async () => {
    const r = await fetchPlaceDetails(googlePlaceId, apiKey);
    if (r.ok) return r.result as Record<string, unknown>;
    if (r.reason === "google_places_error") console.error("[importPlace] google_places_error", googlePlaceId, r.detail);
    failed = { reason: r.reason };
    return null;
  });
  if (!details) return { google_place_id: googlePlaceId, reason: (failed as { reason: string } | null)?.reason ?? "details_failed" };
  const detailsRes = { result: details };
  const result = detailsRes.result as {
    name?: string; formatted_address?: string; formatted_phone_number?: string; website?: string; rating?: number;
    geometry?: { location?: { lat?: number; lng?: number } }; opening_hours?: unknown; price_level?: number; types?: string[];
  };
  // Defaults win, else infer; a street or market becomes a sight rather than failing (26 Sep 2026).
  const inferred = defaults ?? inferTypeOrSight(result.types, result.name);
  if (!inferred.type || !inferred.sub_type) return { google_place_id: googlePlaceId, reason: "inference_failed" };
  const row = {
    user_id: userId, google_place_id: googlePlaceId, title: result.name ?? "", type: inferred.type, sub_type: inferred.sub_type,
    lat: result.geometry?.location?.lat ?? null, lng: result.geometry?.location?.lng ?? null,
    address: result.formatted_address ?? null, phone: result.formatted_phone_number ?? null, website: result.website ?? null,
    hours: result.opening_hours ?? null, rating: result.rating ?? null, price_level: result.price_level ?? null, details: detailsRes.result,
  };
  const { data: inserted, error } = await db.from("places").insert(row).select("id, title").single();
  if (error || !inserted) {
    console.error("[importPlace] insert error", googlePlaceId, error);
    return { google_place_id: googlePlaceId, reason: "insert_failed" };
  }
  return { place_id: (inserted as { id: string }).id, google_place_id: googlePlaceId, title: (inserted as { title: string }).title, created: true, lat: row.lat, lng: row.lng, address: row.address };
}
