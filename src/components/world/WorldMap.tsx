"use client";
// The world map (9 Dec 2026): where you've been, where you're booked, where you'd like to go.
// Brennan's rulings from the mocks: a pin per place in the kind's colour with its own icon (plane,
// tick, heart), no country shading, no merging nearby pins, legend rows that hide and show a kind,
// a search box that adds to the wishlist (the same list Your year shows), and a tapped wishlist
// pin opens the trip map's own card (MapPinPopup) with Google's kind, description and reviews.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import "mapbox-gl/dist/mapbox-gl.css";
import MapPinPopup from "@/components/map/MapPinPopup";
import TripCard from "@/components/ui/TripCard";
import { useToast } from "@/components/ui/Toast";
import { createClient } from "@/lib/supabase/client";
import { fetchClimate, compactAddress } from "@/lib/wishlist/climate";
import { fetchPredictions, predMain, predSecondary, type Prediction } from "@/lib/places/predictions";
import { countByKind, shownPins, wishKindCounts, worldPins, type PinKind, type WorldPin } from "@/lib/world/pins";
import { WISH_KINDS, googleSummary, type WishKind } from "@/lib/world/googleFacts";
import { fetchAbout } from "@/lib/world/about";
import { tapFilter } from "@/lib/map/tapFilter";
import type { BeenPlace, Card, Place, Trip, WishlistDestination } from "@/types/database";

const INK = "#1A1A2E";
const COLOR: Record<PinKind, string> = { booked: INK, been: "#6E6E84", wish: "#7C83D6" };
const LABEL: Record<PinKind, string> = { booked: "Booked", been: "Been", wish: "Wishlist" };
const KINDS: PinKind[] = ["booked", "been", "wish"];
const GROUND = "#F7F6F3";

export type WishWithPlace = Pick<WishlistDestination, "id" | "name" | "location" | "lat" | "lng" | "why" | "place_id" | "about"> & { place: Place | null };

const ICON: Record<PinKind, string> = {
  booked: `<path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 00-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z" fill="white"/>`,
  been: `<path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="white" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`,
  wish: `<path d="M12 20.5s-7.5-4.6-7.5-10A4.3 4.3 0 0112 8a4.3 4.3 0 017.5 2.5c0 5.4-7.5 10-7.5 10z" fill="white"/>`,
};
function pinImage(kind: PinKind): Promise<HTMLImageElement> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="52" height="64" viewBox="0 0 26 32">
    <path d="M13 31s10.5-9.8 10.5-18A10.5 10.5 0 002.5 13c0 8.2 10.5 18 10.5 18z" fill="${COLOR[kind]}" stroke="white" stroke-width="1.6"/>
    <g transform="translate(6.4 6.2) scale(0.55)">${ICON[kind]}</g></svg>`;
  return new Promise((res) => { const i = new Image(52, 64); i.onload = () => res(i); i.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg); });
}

/** A wishlist entry as the trip card expects a card: its place, and its "why" as the note. */
function wishCard(w: WishWithPlace): Card | null {
  if (w.lat == null || w.lng == null) return null;
  // No Google place (one Google could not match): a bare place, so the card still has its name and doors.
  const place = w.place ?? ({ id: `wish-${w.id}`, google_place_id: null, title: w.name, type: "activity", sub_type: null, lat: w.lat, lng: w.lng,
    address: w.location, phone: null, website: null, rating: null, details: {}, loved: false } as unknown as Place);
  return {
    id: `wish-${w.id}`, day_id: null, trip_id: null, list_id: null, start_time: null, end_time: null, position: 0,
    status: "interested", source_url: null, details: w.why ? { notes: w.why } : {}, ai_generated: false, confirmed: false,
    created_at: "", place_id: w.place?.id ?? null, place,
  } as unknown as Card;
}

/** The new journey's destination: "Bran Castle, Bran, Transylvania, Romania", but "Budapest, Hungary", not "Budapest, Budapest, Hungary". */
function planDisplay(w: Pick<WishWithPlace, "name" | "location">): string {
  if (!w.location) return w.name;
  return w.location.toLowerCase().includes(w.name.toLowerCase()) ? w.location : `${w.name}, ${w.location}`;
}

interface Props {
  trips: Trip[];
  wishlist: WishWithPlace[];
  home: { lat: number | null; lng: number | null } | null;
  /** Places he has been with no journey: more "Been" pins. */
  been?: Pick<BeenPlace, "id" | "name" | "lat" | "lng">[];
  hrefByTrip: Record<string, string>;
  userId: string | null;
  phone: boolean;
  /** A pin open on arrival (`wish:<id>` / `trip:<id>`): the phone check's screens. */
  initialSelected?: string;
}

export default function WorldMap({ trips, wishlist: initialWish, home, been = [], hrefByTrip, userId, phone, initialSelected }: Props) {
  const { toast } = useToast();
  const [wishlist, setWishlist] = useState<WishWithPlace[]>(initialWish);
  // The legend, the trip map's Filter rule (lib/map/tapFilter): a tap narrows to that kind, again
  // shows everything. Narrowed to the wishlist, its kinds (Cities, Nature, …) open beneath it.
  const [kinds, setKinds] = useState<Set<PinKind>>(new Set(KINDS));
  const [wishKinds, setWishKinds] = useState<Set<WishKind>>(new Set(WISH_KINDS));
  const [selected, setSelected] = useState<string | null>(initialSelected ?? null);
  const [anchor, setAnchor] = useState<{ x: number; y: number } | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Prediction[]>([]);
  const [saving, setSaving] = useState(false);
  const token = useRef<string>("");
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<import("mapbox-gl").Map | null>(null);
  const [ready, setReady] = useState(false);

  const pins = useMemo(() => worldPins(trips, wishlist, home, been), [trips, wishlist, home, been]);
  const counts = countByKind(pins);
  const pinByKey = useMemo(() => new Map(pins.map((p) => [p.key, p])), [pins]);
  const sel = selected ? pinByKey.get(selected) ?? null : null;
  const selWish = sel?.wishId ? wishlist.find((w) => w.id === sel.wishId) ?? null : null;
  const selTrip = sel?.tripId ? trips.find((t) => t.id === sel.tripId) ?? null : null;

  // ── The map, once ────────────────────────────────────────────────────────
  useEffect(() => {
    let map: import("mapbox-gl").Map | null = null;
    let gone = false;
    import("mapbox-gl").then(async (m) => {
      if (gone || !box.current) return;
      const mapboxgl = m.default;
      mapboxgl.accessToken = process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? "";
      const narrow = box.current.clientWidth < 768;
      map = new mapboxgl.Map({
        container: box.current, style: "mapbox://styles/mapbox/streets-v12", projection: "globe",
        center: [home?.lng ?? -35, 30], zoom: narrow ? 1.1 : 1.9, attributionControl: false, fadeDuration: 0,
      });
      mapRef.current = map;
      map.on("style.load", async () => {
        if (!map) return;
        // A plain ground around the globe instead of space and stars; the fog starts far past the
        // globe (its range tops out at 20), so pins and land keep their colour at world zoom.
        map.setFog({ color: GROUND, "high-color": GROUND, "space-color": GROUND, "horizon-blend": 0.02, "star-intensity": 0, range: [15, 20] } as never);
        // Countries and coastlines only: no place names, roads or rail under the pins.
        for (const l of map.getStyle()?.layers ?? []) {
          if (l.type === "symbol" || /road|bridge|tunnel|rail|aeroway/.test(l.id)) map.setLayoutProperty(l.id, "visibility", "none");
        }
        for (const k of KINDS) if (!map.hasImage(`pin-${k}`)) map.addImage(`pin-${k}`, await pinImage(k), { pixelRatio: 2 });
        map.addSource("pins", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        map.addLayer({
          id: "pins", type: "symbol", source: "pins",
          layout: {
            "icon-image": ["concat", "pin-", ["get", "kind"]], "icon-anchor": "bottom", "icon-allow-overlap": true, "icon-ignore-placement": true,
            "symbol-sort-key": ["match", ["get", "kind"], "booked", 2, "been", 1, 0], "symbol-z-order": "source",
            "text-field": ["get", "label"], "text-size": 12.5, "text-variable-anchor": ["top", "left", "right"], "text-radial-offset": 0.5,
            "text-font": ["DIN Pro Medium", "Arial Unicode MS Regular"], "text-optional": true,
          },
          paint: { "text-color": INK, "text-halo-color": "#fff", "text-halo-width": 1.6 },
        });
        map.on("click", "pins", (e) => {
          const key = e.features?.[0]?.properties?.key as string | undefined;
          if (key) { e.preventDefault(); setSelected(key); }
        });
        map.on("click", (e) => { if (!e.defaultPrevented) setSelected(null); });
        map.on("mouseenter", "pins", () => { map!.getCanvas().style.cursor = "pointer"; });
        map.on("mouseleave", "pins", () => { map!.getCanvas().style.cursor = ""; });
        // Moving the map by hand puts the card away; it would float off its pin.
        map.on("dragstart", () => setSelected(null));
        setReady(true);
      });
    });
    return () => { gone = true; map?.remove(); mapRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Pins, the hidden kinds, and the tapped pin ───────────────────────────
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const src = map.getSource("pins") as import("mapbox-gl").GeoJSONSource | undefined;
    src?.setData({
      type: "FeatureCollection",
      features: shownPins(pins, kinds, wishKinds).map((p) => ({
        type: "Feature",
        properties: { key: p.key, kind: p.kind, label: p.kind === "booked" || p.key === selected ? p.name : "" },
        geometry: { type: "Point", coordinates: [p.lng, p.lat] },
      })),
    });
    map.setLayoutProperty("pins", "icon-size", selected ? ["case", ["==", ["get", "key"], selected], 1.5, 1] : 1);
  }, [ready, pins, kinds, wishKinds, selected]);

  // A wishlist card sits above its pin: bring the pin into the lower part of the view, then anchor.
  const placeCard = useCallback((p: WorldPin) => {
    const map = mapRef.current, el = box.current;
    if (!map || !el) return;
    const toAnchor = () => {
      const pt = map.project([p.lng, p.lat]);
      const r = el.getBoundingClientRect();
      setAnchor({ x: r.left + pt.x, y: r.top + pt.y - 22 });
    };
    const h = el.clientHeight;
    map.once("moveend", toAnchor);
    map.easeTo({ center: [p.lng, p.lat], offset: [0, Math.round(h * 0.18)], zoom: Math.max(map.getZoom(), 3.4), duration: 600 });
  }, []);

  useEffect(() => {
    setAnchor(null);
    if (ready && sel?.wishId) placeCard(sel);
    // A journey's card sits at the foot of the phone (top-left on a computer): turn the globe to its pin.
    // A past place with no journey: its name shows on the pin; bring it to the middle.
    else if (ready && sel?.beenId && mapRef.current) mapRef.current.easeTo({ center: [sel.lng, sel.lat], duration: 600 });
    else if (ready && sel?.tripId && mapRef.current && box.current) {
      mapRef.current.easeTo({ center: [sel.lng, sel.lat], offset: [0, phone ? -Math.round(box.current.clientHeight * 0.12) : 0], duration: 600 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, ready]);

  // ── Search: add a place to the wishlist ──────────────────────────────────
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) { setResults([]); return; }
    if (!token.current) token.current = crypto.randomUUID();
    const t = setTimeout(() => { fetchPredictions(q, token.current).then(setResults).catch(() => setResults([])); }, 250);
    return () => clearTimeout(t);
  }, [query]);

  const addPlace = async (p: Prediction) => {
    if (saving || !userId) return;
    setSaving(true);
    setResults([]);
    token.current = "";
    try {
      const supabase = createClient();
      const res = await fetch("/api/places/bulk-import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ google_place_ids: [p.place_id] }) });
      const body = (await res.json().catch(() => null)) as { imported?: { place_id: string }[] } | null;
      const placeId = body?.imported?.[0]?.place_id;
      if (!res.ok || !placeId) throw new Error("import");
      const { data: place } = await supabase.from("places").select("*").eq("id", placeId).single();
      if (!place || place.lat == null || place.lng == null) throw new Error("place");
      const already = wishlist.find((w) => w.place_id === placeId || (w.lat != null && w.lng != null && Math.abs(w.lat - place.lat) < 0.05 && Math.abs(w.lng - place.lng) < 0.05));
      if (already) { setQuery(""); setSelected(`wish:${already.id}`); return; }
      const name = place.title || predMain(p);
      const climate = await fetchClimate(place.lat, place.lng).catch(() => null);
      const { data: row, error } = await supabase.from("wishlist_destinations").insert({
        user_id: userId, name, location: compactAddress(place.address ?? "", name), lat: place.lat, lng: place.lng,
        drive_hours: null, budget: null, best_time: null, why: null, source: "app", climate, place_id: placeId,
      }).select("id, name, location, lat, lng, why, place_id, about").single();
      if (error || !row) throw error ?? new Error("insert");
      const saved = { ...(row as Omit<WishWithPlace, "place">), place: place as Place };
      setWishlist((prev) => [...prev, saved]);
      setKinds(new Set(KINDS));
      setWishKinds(new Set(WISH_KINDS));
      // No Google description (a city, a region): Wikipedia's first sentence, saved on the row.
      if (!googleSummary((place as { details?: Record<string, unknown> }).details) && place.lat != null && place.lng != null) {
        void fetchAbout(name, place.lat, place.lng).then(async (about) => {
          if (!about) return;
          setWishlist((cur) => cur.map((w) => (w.id === saved.id ? { ...w, about } : w)));
          await supabase.from("wishlist_destinations").update({ about }).eq("id", saved.id);
        });
      }
      setQuery("");
      setSelected(`wish:${saved.id}`);
      toast({
        message: "Saved to your wishlist.",
        undo: async () => {
          setSelected(null);
          setWishlist((prev) => prev.filter((w) => w.id !== saved.id));
          await supabase.from("wishlist_destinations").delete().eq("id", saved.id);
        },
      });
    } catch {
      toast({ message: "Couldn't save that. Try again." });
    } finally {
      setSaving(false);
    }
  };

  const removeWish = (w: WishWithPlace) => {
    const supabase = createClient();
    const prev = wishlist;
    setWishlist(prev.filter((x) => x.id !== w.id));
    setSelected(null);
    (async () => {
      const { data: full } = await supabase.from("wishlist_destinations").select("*").eq("id", w.id).single();
      const { error } = await supabase.from("wishlist_destinations").delete().eq("id", w.id);
      if (error) { setWishlist(prev); toast({ message: "Couldn't remove that. Try again." }); return; }
      toast({
        message: `Removed ${w.name} from your wishlist.`,
        undo: async () => {
          if (!full) return;
          const { error: reErr } = await supabase.from("wishlist_destinations").insert(full);
          if (!reErr) setWishlist((cur) => (cur.some((x) => x.id === w.id) ? cur : [...cur, w]));
        },
      });
    })();
  };

  const wishRows = wishKindCounts(pins);
  const wishOpen = kinds.size === 1 && kinds.has("wish") && wishRows.length > 1;
  const tapKind = (k: PinKind) => { setKinds(tapFilter(kinds, KINDS, k)); setWishKinds(new Set(WISH_KINDS)); };
  const tapWishKind = (wk: WishKind) => {
    const present = wishRows.map((r) => r.kind);
    const cur = new Set(present.filter((k) => wishKinds.has(k)));
    const next = tapFilter(cur, present, wk);
    setWishKinds(next.size >= present.length ? new Set(WISH_KINDS) : next);
  };
  const wishNarrowed = wishRows.some((r) => !wishKinds.has(r.kind));

  const card = selWish ? wishCard(selWish) : null;

  // ── Screen ───────────────────────────────────────────────────────────────
  return (
    <div className="fixed inset-0 md:top-16 z-30" style={{ background: GROUND }} data-testid="world-map">
      <div ref={box} className="absolute inset-0" />

      <div className="absolute top-3 inset-x-4 md:top-4 md:left-5 md:right-auto md:w-[380px]">
        <div className="flex items-center gap-2">
          <Link href="/trips" aria-label="Back to Journeys" title="Back to Journeys"
            className="relative w-9 h-9 md:w-10 md:h-10 flex-shrink-0 rounded-full bg-white flex items-center justify-center shadow-sm border border-gray-200">
            <span aria-hidden="true" className="absolute -inset-1" />
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={INK} strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </Link>
          <label className="flex-1 flex items-center gap-2 bg-white rounded-full md:rounded-xl px-3 h-9 md:h-10 border border-gray-100 shadow-sm">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#9CA3AF" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onFocus={() => setSelected(null)}
              placeholder={saving ? "Saving…" : "Search a city or region"}
              disabled={saving}
              aria-label="Search a place to add to your wishlist"
              className="flex-1 min-w-0 bg-transparent outline-none text-[16px] md:text-[13px] text-gray-900 placeholder:text-gray-400"
            />
            {query && (
              <button type="button" onClick={() => { setQuery(""); setResults([]); }} aria-label="Clear" className="text-gray-400 text-[13px]">✕</button>
            )}
          </label>
        </div>
        {results.length > 0 && (
          <div className="mt-2 ml-11 md:ml-12 bg-white rounded-2xl shadow-lg border border-gray-100 py-1" data-testid="world-results">
            {results.map((p) => (
              <button key={p.place_id} type="button" onClick={() => addPlace(p)} className="w-full flex items-center gap-3 px-3 py-2.5 text-left hover:bg-gray-50">
                <span className="w-7 h-7 rounded-full bg-gray-100 flex items-center justify-center flex-shrink-0" aria-hidden="true">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#6B7280" strokeWidth="2"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0119 9.5C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></svg>
                </span>
                <span className="min-w-0">
                  <span className="block text-[14px] text-gray-900 truncate">{predMain(p)}</span>
                  {predSecondary(p) && <span className="block text-[12px] text-gray-500 truncate">{predSecondary(p)}</span>}
                </span>
              </button>
            ))}
          </div>
        )}
        {selTrip && !phone && (
          <div className="mt-3 rounded-2xl overflow-hidden shadow-xl bg-white p-2" data-testid="world-trip-card">
            <TripCard trip={selTrip} href={hrefByTrip[selTrip.id]} owner={selTrip.user_id === userId} />
          </div>
        )}
      </div>

      {selTrip && phone && (
        <div className="absolute inset-x-3 bottom-4 rounded-2xl overflow-hidden shadow-xl bg-white p-2" data-testid="world-trip-card">
          <TripCard trip={selTrip} href={hrefByTrip[selTrip.id]} owner={selTrip.user_id === userId} phone />
        </div>
      )}

      {!selTrip && (
        <div className="absolute left-4 bottom-10 md:left-5 md:bottom-8 rounded-xl px-1 py-1 bg-white/90 shadow-sm text-[13px]" style={{ color: INK }} data-testid="world-legend">
          {KINDS.map((k) => (
            <div key={k}>
              <button type="button" onClick={() => tapKind(k)} aria-pressed={kinds.has(k)} data-testid={`legend-${k}`}
                className="flex items-center gap-2 px-2 h-[30px] w-full text-left" style={{ opacity: kinds.has(k) ? 1 : 0.35 }}>
                <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: COLOR[k] }} />
                <span>{LABEL[k]} {counts[k]}</span>
                {k === "wish" && wishRows.length > 1 && (
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
                    className="ml-auto transition-transform duration-200" style={{ transform: wishOpen ? "rotate(180deg)" : "none", opacity: 0.5 }}><path d="M6 9l6 6 6-6" /></svg>
                )}
              </button>
              {k === "wish" && wishOpen && (
                <div className="pb-1" data-testid="legend-wish-kinds">
                  {wishRows.map((r) => {
                    const on = wishKinds.has(r.kind);
                    return (
                      <button key={r.kind} type="button" onClick={() => tapWishKind(r.kind)} aria-pressed={on}
                        className="flex items-center gap-2 pl-[26px] pr-2 h-[26px] w-full text-left text-[12.5px]"
                        style={{ opacity: on ? 1 : 0.35, fontWeight: on && wishNarrowed ? 600 : 400 }}>
                        {r.kind} <span style={{ opacity: 0.55 }}>{r.n}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {card && selWish && anchor && (
        <MapPinPopup
          key={card.id}
          card={card}
          anchorPos={anchor}
          onClose={() => setSelected(null)}
          onCardUpdate={!selWish.place ? undefined : (updated) => {
            const place = updated.place as Place | null;
            if (place) setWishlist((cur) => cur.map((w) => (w.id === selWish.id ? { ...w, place } : w)));
          }}
          wishlist={{
            planSeed: { destDisplay: planDisplay(selWish), destLat: selWish.lat ?? undefined, destLng: selWish.lng ?? undefined },
            onRemove: () => removeWish(selWish),
            about: selWish.about,
          }}
        />
      )}
    </div>
  );
}
