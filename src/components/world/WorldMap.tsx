"use client";
// The world map (9 Dec 2026): where you've been, where you're booked, where you'd like to go.
// Brennan's rulings from the mocks: a pin per place in the kind's colour with its own icon (plane,
// tick, heart), no country shading, no merging nearby pins, the trip map's own Filter (FilterPills),
// a hollow pin for a place with no journey behind it,
// a search box that adds to the wishlist (the same list Your year shows), and a tapped wishlist
// pin opens the trip map's own card (MapPinPopup) with Google's kind, description and reviews.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import "mapbox-gl/dist/mapbox-gl.css";
import MapPinPopup from "@/components/map/MapPinPopup";
import WorldFx from "./WorldFx";
import { fitZoom, detailMinZoom } from "@/lib/world/globe";
import { dropKeyframes, pinMarkup, withoutDropping, DROP_MS, ARRIVE_TIMEOUT_MS } from "@/lib/world/dropPin";
import TripCard from "@/components/ui/TripCard";
import { useToast } from "@/components/ui/Toast";
import { createClient } from "@/lib/supabase/client";
import { fetchClimate, compactAddress } from "@/lib/wishlist/climate";
import { fetchPredictions, predMain, predSecondary, type Prediction } from "@/lib/places/predictions";
import { countByKind, shownPins, subCounts, worldPins, type PinKind, type WorldPin } from "@/lib/world/pins";
import { googleSummary } from "@/lib/world/googleFacts";
import { CategoryPill, FilterToggle, SubPill } from "@/components/map/FilterPills";
import { fetchAbout } from "@/lib/world/about";
import { tapFilter } from "@/lib/map/tapFilter";
import type { BeenPlace, Card, Place, Trip, WishlistDestination } from "@/types/database";

const INK = "#1A1A2E";
// Navy, green, periwinkle: told apart at a glance (9 Dec: the grey Been was too close to the others).
const COLOR: Record<PinKind, string> = { booked: INK, been: "#1D9E75", wish: "#7C83D6" };
const LABEL: Record<PinKind, string> = { booked: "Booked", been: "Been", wish: "Wishlist" };
const KINDS: PinKind[] = ["booked", "been", "wish"];
const GROUND = "#F7F6F3";

export type WishWithPlace = Pick<WishlistDestination, "id" | "name" | "location" | "lat" | "lng" | "why" | "place_id" | "about"> & { place: Place | null };
/** A place he has been with no journey, with its Google place for the card. */
export type BeenWithPlace = Pick<BeenPlace, "id" | "name" | "lat" | "lng"> & Partial<Pick<BeenPlace, "year" | "about" | "place_id">> & { place?: Place | null };

const ICON: Record<PinKind, string> = {
  booked: `<path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 00-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z" fill="white"/>`,
  been: `<path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="white" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`,
  wish: `<path d="M12 20.5s-7.5-4.6-7.5-10A4.3 4.3 0 0112 8a4.3 4.3 0 017.5 2.5c0 5.4-7.5 10-7.5 10z" fill="white"/>`,
};
/** A pin: filled in the kind's colour with a white icon, or hollow (white, coloured edge and icon) for a place with no journey. */
function pinImage(kind: PinKind, hollow = false): Promise<HTMLImageElement> {
  const icon = hollow ? ICON[kind].replace(/white/g, COLOR[kind]) : ICON[kind];
  const body = hollow
    ? `<path d="M13 31s10.5-9.8 10.5-18A10.5 10.5 0 002.5 13c0 8.2 10.5 18 10.5 18z" fill="white" stroke="${COLOR[kind]}" stroke-width="2.2"/>`
    : `<path d="M13 31s10.5-9.8 10.5-18A10.5 10.5 0 002.5 13c0 8.2 10.5 18 10.5 18z" fill="${COLOR[kind]}" stroke="white" stroke-width="1.6"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="52" height="64" viewBox="0 0 26 32">${body}
    <g transform="translate(6.4 6.2) scale(0.55)">${icon}</g></svg>`;
  return new Promise((res) => { const i = new Image(52, 64); i.onload = () => res(i); i.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg); });
}

/** A wishlist entry or a past place as the trip card expects a card: its place, and any note. */
function placeCard(key: string, name: string, lat: number | null, lng: number | null, location: string | null, place: Place | null | undefined, note?: string | null): Card | null {
  if (lat == null || lng == null) return null;
  // No Google place: a bare place, so the card still has its name and doors.
  const p = place ?? ({ id: key, google_place_id: null, title: name, type: "activity", sub_type: null, lat, lng,
    address: location, phone: null, website: null, rating: null, details: {}, loved: false } as unknown as Place);
  return {
    id: key, day_id: null, trip_id: null, list_id: null, start_time: null, end_time: null, position: 0,
    status: "interested", source_url: null, details: note ? { notes: note } : {}, ai_generated: false, confirmed: false,
    created_at: "", place_id: place?.id ?? null, place: p,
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
  /** Places he has been with no journey: hollow "Been" pins with a card. */
  been?: BeenWithPlace[];
  hrefByTrip: Record<string, string>;
  userId: string | null;
  phone: boolean;
  /** A pin open on arrival (`wish:<id>` / `trip:<id>`): the phone check's screens. */
  initialSelected?: string;
}

export default function WorldMap({ trips, wishlist: initialWish, home, been: initialBeen = [], hrefByTrip, userId, phone, initialSelected }: Props) {
  const { toast } = useToast();
  const [wishlist, setWishlist] = useState<WishWithPlace[]>(initialWish);
  const [been, setBeen] = useState<BeenWithPlace[]>(initialBeen);
  // The trip map's Filter (FilterPills, lib/map/tapFilter): a tap narrows to that kind, again shows
  // everything; with one kind chosen its sub-pills open above it (Cities, Nature … / Journeys, Places).
  const [filterOpen, setFilterOpen] = useState(false);
  const [kinds, setKinds] = useState<Set<PinKind>>(new Set(KINDS));
  const [subs, setSubs] = useState<Set<string> | null>(null);
  const [selected, setSelected] = useState<string | null>(initialSelected ?? null);
  const [anchor, setAnchor] = useState<{ x: number; y: number } | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Prediction[]>([]);
  const [saving, setSaving] = useState(false);
  const token = useRef<string>("");
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<import("mapbox-gl").Map | null>(null);
  const mbRef = useRef<typeof import("mapbox-gl").default | null>(null);
  // The pin falling onto a place just saved (lib/world/dropPin): left out of the layer meanwhile.
  const [dropping, setDropping] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  const pins = useMemo(() => worldPins(trips, wishlist, home, been), [trips, wishlist, home, been]);
  const counts = countByKind(pins);
  const pinByKey = useMemo(() => new Map(pins.map((p) => [p.key, p])), [pins]);
  const sel = selected ? pinByKey.get(selected) ?? null : null;
  const selWish = sel?.wishId ? wishlist.find((w) => w.id === sel.wishId) ?? null : null;
  const selTrip = sel?.tripId ? trips.find((t) => t.id === sel.tripId) ?? null : null;
  const selBeen = sel?.beenId ? been.find((b) => b.id === sel.beenId) ?? null : null;

  // ── The map, once ────────────────────────────────────────────────────────
  useEffect(() => {
    let map: import("mapbox-gl").Map | null = null;
    let gone = false;
    import("mapbox-gl").then(async (m) => {
      if (gone || !box.current) return;
      const mapboxgl = m.default;
      mbRef.current = mapboxgl;
      mapboxgl.accessToken = process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? "";
      let fit = fitZoom(box.current.clientWidth, box.current.clientHeight);
      map = new mapboxgl.Map({
        container: box.current, style: "mapbox://styles/mapbox/streets-v12", projection: "globe",
        center: [home?.lng ?? -35, 30], zoom: fit, attributionControl: false, fadeDuration: 0,
      });
      mapRef.current = map;
      // Turned sideways (or back): refit the globe, unless he has zoomed in himself.
      map.on("resize", () => {
        if (!map || !box.current) return;
        const next = fitZoom(box.current.clientWidth, box.current.clientHeight);
        if (Math.abs(map.getZoom() - fit) < 0.05 && Math.abs(next - fit) > 0.01) map.setZoom(next);
        fit = next;
      });
      map.on("style.load", async () => {
        if (!map) return;
        // A plain ground around the globe instead of space and stars; the fog starts far past the
        // globe (its range tops out at 20), so pins and land keep their colour at world zoom.
        map.setFog({ color: GROUND, "high-color": GROUND, "space-color": GROUND, "horizon-blend": 0.02, "star-intensity": 0, range: [15, 20] } as never);
        // Countries and coastlines on the globe; names and roads come in as he zooms (lib/world/globe).
        for (const l of map.getStyle()?.layers ?? []) {
          const from = detailMinZoom(l as { id: string; type: string; minzoom?: number });
          if (from != null) map.setLayerZoomRange(l.id, from, (l as { maxzoom?: number }).maxzoom ?? 24);
        }
        for (const k of KINDS) if (!map.hasImage(`pin-${k}`)) map.addImage(`pin-${k}`, await pinImage(k), { pixelRatio: 2 });
        if (!map.hasImage("pin-been-hollow")) map.addImage("pin-been-hollow", await pinImage("been", true), { pixelRatio: 2 });
        map.addSource("pins", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        map.addLayer({
          id: "pins", type: "symbol", source: "pins",
          layout: {
            "icon-image": ["get", "icon"], "icon-anchor": "bottom", "icon-allow-overlap": true, "icon-ignore-placement": true,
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
      features: withoutDropping(shownPins(pins, kinds, subs), dropping).map((p) => ({
        type: "Feature",
        properties: { key: p.key, kind: p.kind, icon: `pin-${p.kind}${p.hollow ? "-hollow" : ""}`, label: p.kind === "booked" || p.key === selected ? p.name : "" },
        geometry: { type: "Point", coordinates: [p.lng, p.lat] },
      })),
    });
    map.setLayoutProperty("pins", "icon-size", selected ? ["case", ["==", ["get", "key"], selected], 1.5, 1] : 1);
  }, [ready, pins, kinds, subs, selected, dropping]);

  // A place card sits above its pin: bring the pin into the lower part of the view, then anchor.
  const anchorCard = useCallback((p: WorldPin) => {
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

  // A place just saved: the map moves to where its card will sit, the pin drops onto the
  // place, and the card opens once it has landed (lib/world/dropPin). Less motion: just the card.
  const dropThenOpen = useCallback((key: string, lng: number, lat: number) => {
    const map = mapRef.current, mb = mbRef.current, el = box.current;
    const still = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (!map || !mb || !el || still) { setSelected(key); return; }
    setDropping(key);
    let fell = false;
    const fall = () => {
      if (fell) return;
      fell = true;
      const pin = document.createElement("div");
      pin.style.cssText = "width:26px;height:32px;pointer-events:none;";
      pin.innerHTML = pinMarkup(COLOR.wish, ICON.wish);
      const marker = new mb.Marker({ element: pin, anchor: "bottom" }).setLngLat([lng, lat]).addTo(map);
      const inner = pin.firstElementChild as SVGElement | null;
      const done = () => { marker.remove(); setDropping(null); setSelected(key); };
      const anim = inner?.animate?.(dropKeyframes(), { duration: DROP_MS, easing: "cubic-bezier(.55,0,1,.45)", fill: "forwards" });
      if (anim) anim.onfinish = done; else done();
    };
    map.once("moveend", fall);
    window.setTimeout(fall, ARRIVE_TIMEOUT_MS);
    map.easeTo({ center: [lng, lat], offset: [0, Math.round(el.clientHeight * 0.18)], zoom: Math.max(map.getZoom(), 3.4), duration: 600 });
  }, []);

  // Every card, a place's or a journey's, opens on its pin, phone and computer alike (10 Dec 2026:
  // the phone's journey card sat at the foot of the screen, unlike everything else).
  // Moving a place between Wishlist and Been re-selects the same spot: the card stays put
  // instead of closing and reopening (it blinked).
  const last = useRef<{ key: string | null; at: string | null; ready: boolean }>({ key: null, at: null, ready: false });
  useEffect(() => {
    const at = sel ? `${sel.lat.toFixed(5)},${sel.lng.toFixed(5)}` : null;
    const prev = last.current;
    const moved = ready && prev.ready && at !== null && at === prev.at && selected !== prev.key && !!(sel?.wishId || sel?.beenId);
    last.current = { key: selected, at, ready };
    if (moved) return;
    setAnchor(null);
    if (ready && sel) anchorCard(sel);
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

  /** Add a searched place as the kind its button says: Wishlist or Been (9 Dec 2026). */
  const addPlace = async (p: Prediction, kind: "wish" | "been") => {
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
      if (kind === "been") { await addBeen(place as Place, placeId, predMain(p)); return; }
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
      setSubs(null);
      // No Google description (a city, a region): Wikipedia's first sentence, saved on the row.
      if (!googleSummary((place as { details?: Record<string, unknown> }).details) && place.lat != null && place.lng != null) {
        void fetchAbout(name, place.lat, place.lng).then(async (about) => {
          if (!about) return;
          setWishlist((cur) => cur.map((w) => (w.id === saved.id ? { ...w, about } : w)));
          await supabase.from("wishlist_destinations").update({ about }).eq("id", saved.id);
        });
      }
      setQuery("");
      dropThenOpen(`wish:${saved.id}`, place.lng, place.lat);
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

  /** Save a searched place as Been, or open it if it is already there. */
  const addBeen = async (place: Place, placeId: string, fallback: string) => {
    const supabase = createClient();
    const already = been.find((b) => b.place_id === placeId || (Math.abs(b.lat - (place.lat ?? 0)) < 0.05 && Math.abs(b.lng - (place.lng ?? 0)) < 0.05));
    setQuery("");
    if (already) { setSelected(`been:${already.id}`); return; }
    const { data: row, error } = await supabase.from("been_places").insert({ user_id: userId, name: place.title || fallback, lat: place.lat, lng: place.lng, year: null, source: "app", place_id: placeId })
      .select("id, name, lat, lng, year, about, place_id").single();
    if (error || !row) throw error ?? new Error("insert");
    const saved = { ...(row as Omit<BeenWithPlace, "place">), place };
    setBeen((prev) => [...prev, saved]);
    setSelected(`been:${saved.id}`);
    toast({ message: "Saved to Been.", undo: async () => { setSelected(null); setBeen((prev) => prev.filter((b) => b.id !== saved.id)); await supabase.from("been_places").delete().eq("id", saved.id); } });
  };

  /** Wishlist → Been: the same place, now a place he has been (the card's switch, 9 Dec 2026). */
  const wishToBeen = async (w: WishWithPlace, undoable = true): Promise<BeenWithPlace | null> => {
    const supabase = createClient();
    if (w.lat == null || w.lng == null || !userId) return null;
    const { data: row, error } = await supabase.from("been_places").insert({ user_id: userId, name: w.name, lat: w.lat, lng: w.lng, year: null, source: "app", place_id: w.place_id, about: w.about })
      .select("id, name, lat, lng, year, about, place_id").single();
    if (error || !row) { toast({ message: "Couldn't move that. Try again." }); return null; }
    await supabase.from("wishlist_destinations").delete().eq("id", w.id);
    const b = { ...(row as Omit<BeenWithPlace, "place">), place: w.place };
    setWishlist((cur) => cur.filter((x) => x.id !== w.id));
    setBeen((cur) => [...cur, b]);
    setSelected(`been:${b.id}`);
    if (undoable) toast({ message: `${w.name} moved to Been.`, undo: () => { void beenToWish(b, false); } });
    return b;
  };

  /** Been → Wishlist. */
  const beenToWish = async (b: BeenWithPlace, undoable = true): Promise<WishWithPlace | null> => {
    const supabase = createClient();
    if (!userId) return null;
    const { data: row, error } = await supabase.from("wishlist_destinations").insert({
      user_id: userId, name: b.name, location: b.place?.address ? compactAddress(b.place.address, b.name) : null, lat: b.lat, lng: b.lng,
      drive_hours: null, budget: null, best_time: null, why: null, source: "app", climate: null, place_id: b.place_id ?? null, about: b.about ?? null,
    }).select("id, name, location, lat, lng, why, place_id, about").single();
    if (error || !row) { toast({ message: "Couldn't move that. Try again." }); return null; }
    await supabase.from("been_places").delete().eq("id", b.id);
    const w = { ...(row as Omit<WishWithPlace, "place">), place: b.place ?? null };
    setBeen((cur) => cur.filter((x) => x.id !== b.id));
    setWishlist((cur) => [...cur, w]);
    setSelected(`wish:${w.id}`);
    if (undoable) toast({ message: `${b.name} moved to your wishlist.`, undo: () => { void wishToBeen(w, false); } });
    return w;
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

  const removeBeen = (b: BeenWithPlace) => {
    const supabase = createClient();
    const prev = been;
    setBeen(prev.filter((x) => x.id !== b.id));
    setSelected(null);
    (async () => {
      const { data: full } = await supabase.from("been_places").select("*").eq("id", b.id).single();
      const { error } = await supabase.from("been_places").delete().eq("id", b.id);
      if (error) { setBeen(prev); toast({ message: "Couldn't remove that. Try again." }); return; }
      toast({
        message: `Removed ${b.name} from your map.`,
        undo: async () => {
          if (!full) return;
          const { error: reErr } = await supabase.from("been_places").insert(full);
          if (!reErr) setBeen((cur) => (cur.some((x) => x.id === b.id) ? cur : [...cur, b]));
        },
      });
    })();
  };

  const setBeenYear = (b: BeenWithPlace, year: number) => {
    const before = b.year ?? null;
    setBeen((cur) => cur.map((x) => (x.id === b.id ? { ...x, year } : x)));
    createClient().from("been_places").update({ year }).eq("id", b.id).then(({ error }) => {
      if (!error) return;
      setBeen((cur) => cur.map((x) => (x.id === b.id ? { ...x, year: before } : x)));
      toast({ message: "Couldn't save the year. Try again." });
    });
  };

  // ── The Filter: kinds, and with one kind chosen, its sub-pills ───────────
  const onlyKind = kinds.size === 1 ? Array.from(kinds)[0] : null;
  const subRows = onlyKind ? subCounts(pins, onlyKind) : [];
  const tapKind = (k: PinKind) => { setKinds(tapFilter(kinds, KINDS, k)); setSubs(null); };
  const tapSub = (sub: string) => {
    const all = subRows.map((r) => r.sub);
    const next = tapFilter(subs ?? new Set(all), all, sub);
    setSubs(next.size >= all.length ? null : next);
  };
  const narrowed = (kinds.size < KINDS.length ? 1 : 0) + (subs ? 1 : 0);

  const card = selWish
    ? placeCard(`wish-${selWish.id}`, selWish.name, selWish.lat, selWish.lng, selWish.location, selWish.place, selWish.why)
    : selBeen ? placeCard(`been-${selBeen.id}`, selBeen.name, selBeen.lat, selBeen.lng, null, selBeen.place) : null;

  // ── Screen ───────────────────────────────────────────────────────────────
  return (
    <div className={`fixed inset-0 z-30 ${phone ? "" : "md:top-16"}`} style={{ background: GROUND }} data-testid="world-map">
      <div ref={box} className="absolute inset-0" />
      <WorldFx map={mapRef.current} ready={ready} trips={trips} wishlist={wishlist} been={been} home={home} userId={userId} />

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
            {/* Each result says how it goes on the map: one tap on Wishlist or Been (his pick, 9 Dec 2026). */}
            {results.map((p) => (
              <div key={p.place_id} className="w-full flex items-center gap-2 pl-3 pr-2 py-2" data-testid="world-result">
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] text-gray-900 truncate">{predMain(p)}</span>
                  {predSecondary(p) && <span className="block text-[12px] text-gray-500 truncate">{predSecondary(p)}</span>}
                </span>
                {(["wish", "been"] as const).map((k) => (
                  <button key={k} type="button" onClick={() => addPlace(p, k)} data-testid={`world-add-${k}`}
                    aria-label={`Add ${predMain(p)} to ${k === "wish" ? "your wishlist" : "places you've been"}`}
                    className="relative flex-shrink-0 inline-flex items-center gap-1 h-8 rounded-full px-2.5 text-[12px] font-semibold active:opacity-70"
                    style={{ background: `${COLOR[k]}1A`, color: COLOR[k] }}>
                    <span aria-hidden="true" className="absolute -inset-y-1.5 inset-x-0" />
                    {k === "wish"
                      ? <svg width="11" height="11" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5s-7.5-4.6-7.5-10A4.3 4.3 0 0112 8a4.3 4.3 0 017.5 2.5c0 5.4-7.5 10-7.5 10z" fill="currentColor" /></svg>
                      : <svg width="11" height="11" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>}
                    {k === "wish" ? "Wishlist" : "Been"}
                  </button>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>

      {selTrip && anchor && (
        // On its pin, above it, with the pin's own point showing below.
        <div className="fixed z-40 w-[210px] rounded-2xl overflow-hidden shadow-xl bg-white p-1.5" data-testid="world-trip-card"
          style={{ left: anchor.x, top: anchor.y, transform: "translate(-50%, calc(-100% - 28px))" }}>
          <TripCard trip={selTrip} href={hrefByTrip[selTrip.id]} owner={selTrip.user_id === userId} phone={phone} menu={false} compact />
        </div>
      )}

      {(
        <div className="absolute right-3 bottom-10 md:right-5 md:bottom-8 z-10 flex flex-col rounded-full bg-white shadow-sm border border-gray-200 overflow-hidden" data-testid="world-zoom">
          {([["in", "Zoom in", "M12 5v14M5 12h14"], ["out", "Zoom out", "M5 12h14"]] as const).map(([d, label, path], i) => (
            <button key={d} type="button" aria-label={label} title={label}
              onClick={() => { const m = mapRef.current; if (m) { if (d === "in") m.zoomIn({ duration: 300 }); else m.zoomOut({ duration: 300 }); } }}
              className="w-10 h-10 flex items-center justify-center active:bg-gray-100 hover:bg-gray-50"
              style={{ borderTop: i ? "1px solid rgba(26,26,46,0.08)" : undefined }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={INK} strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d={path} /></svg>
            </button>
          ))}
        </div>
      )}

      {/* The Filter and zoom stay with a card open: every card sits on its pin. */}
      {(
        <div className="absolute left-3 bottom-10 md:left-5 md:bottom-8 flex flex-col gap-2 z-10" data-testid="world-legend">
          {filterOpen && (
            <div className="flex flex-col gap-2 animate-in fade-in duration-200">
              {subRows.length > 1 && (
                <div className="flex items-center gap-1.5 flex-wrap max-w-[340px]" data-testid="world-filter-subs">
                  {subRows.map((r) => {
                    const on = !subs || subs.has(r.sub);
                    return <SubPill key={r.sub} label={r.sub} n={r.n} on={on} chosen={!!subs && on} onClick={() => tapSub(r.sub)} />;
                  })}
                </div>
              )}
              <div className="flex items-center gap-2">
                {KINDS.map((k) => (
                  <CategoryPill key={k} label={<>{LABEL[k]} <span style={{ opacity: 0.55 }}>{counts[k]}</span></>} color={COLOR[k]}
                    active={kinds.has(k)} chosen={kinds.has(k) && kinds.size < KINDS.length} onClick={() => tapKind(k)} />
                ))}
              </div>
            </div>
          )}
          <FilterToggle open={filterOpen} narrowed={narrowed} onClick={() => setFilterOpen((v) => !v)} targetClassName="absolute -inset-x-1 -top-1 -bottom-3" />
        </div>
      )}

      {card && (selWish || selBeen) && anchor && (
        <MapPinPopup
          key={sel ? `at-${sel.lat},${sel.lng}` : card.id}
          card={card}
          anchorPos={anchor}
          onClose={() => setSelected(null)}
          onCardUpdate={!(selWish?.place || selBeen?.place) ? undefined : (updated) => {
            const place = updated.place as Place | null;
            if (!place) return;
            if (selWish) setWishlist((cur) => cur.map((w) => (w.id === selWish.id ? { ...w, place } : w)));
            if (selBeen) setBeen((cur) => cur.map((b) => (b.id === selBeen.id ? { ...b, place } : b)));
          }}
          wishlist={selWish ? {
            planSeed: { destDisplay: planDisplay(selWish), destLat: selWish.lat ?? undefined, destLng: selWish.lng ?? undefined },
            onRemove: () => removeWish(selWish),
            about: selWish.about,
            kind: { value: "wish", onChange: () => { void wishToBeen(selWish); } },
          } : {
            planSeed: { destDisplay: selBeen!.place?.address ?? selBeen!.name, destLat: selBeen!.lat, destLng: selBeen!.lng },
            onRemove: () => removeBeen(selBeen!),
            about: selBeen!.about ?? null,
            removeLabel: "Remove from map",
            visited: { year: selBeen!.year ?? null, onSetYear: (year) => setBeenYear(selBeen!, year) },
            kind: { value: "been", onChange: () => { void beenToWish(selBeen!); } },
          }}
        />
      )}
    </div>
  );
}
