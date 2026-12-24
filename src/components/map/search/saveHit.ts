import { createClient } from "@/lib/supabase/client";
import type { Card } from "@/types/database";
import { kindOf, type Hit } from "@/lib/search/hits";

/** Save a search result to the journey, on no day. The same rows Find's Save wrote. */
export async function saveHit(tripId: string, h: Hit): Promise<Card> {
  const kind = kindOf(h);
  // A Ticketmaster show's venue is looked up on Google only when saved (lib/find/ticketmaster).
  let gid = h.placeId;
  if (gid.startsWith("tm:")) {
    const ac = await fetch(`/api/places/autocomplete?names=1&input=${encodeURIComponent([h.name, h.address].filter(Boolean).join(", "))}`).then((x) => x.json()) as { predictions?: { place_id: string }[] };
    gid = ac.predictions?.[0]?.place_id ?? "";
    if (!gid) throw new Error("venue");
  }
  const imp = await fetch("/api/places/bulk-import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ google_place_ids: [gid], defaults: kind }) });
  const j = await imp.json() as { imported?: { place_id: string; title: string; created?: boolean }[] };
  const got = j.imported?.[0];
  if (!got?.place_id) throw new Error("import");
  // An event's pin carries the event's name, not the venue's; a place already saved for its own sake keeps its name.
  let title = got.title;
  if (h.title && got.created) {
    const { error } = await createClient().from("places").update({ title: h.title }).eq("id", got.place_id);
    if (!error) title = h.title;
  }
  const row = {
    id: crypto.randomUUID(), trip_id: tripId, day_id: null, list_id: null, place_id: got.place_id, status: "interested", position: 0,
    start_time: null, end_time: null, source_url: h.source?.url ?? null,
    details: h.why ? { find: { why: h.why, source: h.source ?? null } } : {}, ai_generated: false, confirmed: false,
  };
  const { error } = await createClient().from("cards").insert(row);
  if (error) throw error;
  return { ...row, created_at: new Date().toISOString(), place: { id: got.place_id, title, type: kind.type, sub_type: kind.sub_type, lat: h.lat, lng: h.lng, address: h.address, google_place_id: gid, rating: h.rating } } as unknown as Card;
}
