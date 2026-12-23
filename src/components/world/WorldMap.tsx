"use client";
// The world map (9 Dec 2026): where you've been, where you're booked, where you'd like to go.
// Brennan's rulings from the mocks: a pin per place in the kind's colour with its own icon (plane,
// tick, heart), no country shading, no merging nearby pins, the trip map's own Filter (FilterPills),
// a paler pin for a place with no journey behind it,
// a search box that adds to the wishlist (the same list Your year shows), and a tapped wishlist
// pin opens the trip map's own card (MapPinPopup) with Google's kind, description and reviews.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import "mapbox-gl/dist/mapbox-gl.css";
import MapPinPopup from "@/components/map/MapPinPopup";
import WorldFx from "./WorldFx";
import { COLOR, GROUND, ICON, INK, KINDS, NO_HOME_LNG, SEA, makeGlobe, type Globe } from "@/lib/world/globeMap";
import { isSideways, pinSize } from "@/lib/world/globe";
import { putBackGlobe, takeGlobe } from "@/lib/world/warmGlobe";
import { keepPlaces, keptPlaces } from "@/lib/world/keptPlaces";
import { journeysAt, journeysHere } from "@/lib/offline/journeys";
import { tripHref } from "@/lib/tripHref";
import { ringKeyframes, ringTimings, RING_STYLE, RING_TOTAL_MS } from "@/lib/world/saveRing";
import TripCard from "@/components/ui/TripCard";
import { useToast } from "@/components/ui/Toast";
import { createClient } from "@/lib/supabase/client";
import { compactAddress } from "@/lib/wishlist/climate";
import { fetchPredictions, predMain, predSecondary, type Prediction } from "@/lib/places/predictions";
import { countByKind, pinFeatures, shownPins, subCounts, worldPins, type PinKind, type WorldPin } from "@/lib/world/pins";
import { googleSummary } from "@/lib/world/googleFacts";
import { CategoryPill, FilterToggle, SubPill } from "@/components/map/FilterPills";
import { fetchAbout } from "@/lib/world/about";
import { tapFilter } from "@/lib/map/tapFilter";
import type { BeenPlace, Card, Place, Trip, WishlistDestination } from "@/types/database";

const LABEL: Record<PinKind, string> = { booked: "Booked", been: "Been", wish: "Wishlist" };

export type WishWithPlace = Pick<WishlistDestination, "id" | "name" | "location" | "lat" | "lng" | "why" | "place_id" | "about"> & { place: Place | null };
/** A place he has been with no journey, with its Google place for the card. */
export type BeenWithPlace = Pick<BeenPlace, "id" | "name" | "lat" | "lng"> & Partial<Pick<BeenPlace, "year" | "about" | "place_id">> & { place?: Place | null };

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
  /** Places he has been with no journey: paler "Been" pins with a card. */
  been?: BeenWithPlace[];
  hrefByTrip: Record<string, string>;
  userId: string | null;
  phone: boolean;
  /** When the server was asked: a page fetched ahead can be a minute old. */
  servedAt?: number;
  /** A pin open on arrival (`wish:<id>` / `trip:<id>`): the phone check's screens. */
  initialSelected?: string;
}

export default function WorldMap({ trips: servedTrips, wishlist: initialWish, home, been: initialBeen = [], hrefByTrip, userId, phone, servedAt = 0, initialSelected }: Props) {
  const { toast } = useToast();
  // Newer here than on the page: the places as last shown, and the phone's own list of journeys.
  const [wishlist, setWishlist] = useState<WishWithPlace[]>(() => keptPlaces(userId, servedAt)?.wishlist ?? initialWish);
  const [been, setBeen] = useState<BeenWithPlace[]>(() => keptPlaces(userId, servedAt)?.been ?? initialBeen);
  const [trips] = useState<Trip[]>(() => {
    const here = journeysHere();
    return servedAt && here && here.userId === userId && journeysAt() > servedAt ? here.trips : servedTrips;
  });
  const opened = useRef({ wishlist, been });
  useEffect(() => {
    if (opened.current.wishlist !== wishlist || opened.current.been !== been) keepPlaces(userId, wishlist, been);
  }, [userId, wishlist, been]);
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
  const globeRef = useRef<Globe | null>(null);
  const mbRef = useRef<typeof import("mapbox-gl").default | null>(null);
  // A place just saved from search: its pin's foot rings once its card opens (lib/world/saveRing).
  const ringNext = useRef<string | null>(null);
  const [ready, setReady] = useState(false);
  // A phone held sideways: the globe is a flat wall map (lib/world/globeMap), and search is a button.
  const [sideways, setSideways] = useState(false);
  const [searching, setSearching] = useState(false);
  useLayoutEffect(() => {
    if (!phone) return;
    const look = () => setSideways(isSideways(window.innerWidth, window.innerHeight));
    look();
    window.addEventListener("resize", look);
    return () => window.removeEventListener("resize", look);
  }, [phone]);
  const searchShut = sideways && !searching && !query && !saving;

  const pins = useMemo(() => worldPins(trips, wishlist, home, been), [trips, wishlist, home, been]);
  const counts = countByKind(pins);
  const pinByKey = useMemo(() => new Map(pins.map((p) => [p.key, p])), [pins]);
  const sel = selected ? pinByKey.get(selected) ?? null : null;
  const selWish = sel?.wishId ? wishlist.find((w) => w.id === sel.wishId) ?? null : null;
  const selTrip = sel?.tripId ? trips.find((t) => t.id === sel.tripId) ?? null : null;
  const selBeen = sel?.beenId ? been.find((b) => b.id === sel.beenId) ?? null : null;

  // ── The map, once ────────────────────────────────────────────────────────
  // The one Journeys has already drawn (lib/world/warmGlobe), before the first paint; else a new one.
  useLayoutEffect(() => {
    const homeLng = home?.lng ?? NO_HOME_LNG;
    let globe: Globe | null = null;
    let gone = false;
    let release = () => {};
    const use = (g: Globe) => {
      globe = g;
      globeRef.current = g;
      const map = g.map;
      mapRef.current = map;
      mbRef.current = g.mb;
      const onPin = (e: import("mapbox-gl").MapMouseEvent) => {
        const key = e.features?.[0]?.properties?.key as string | undefined;
        if (key) { e.preventDefault(); setSelected(key); }
      };
      const onMap = (e: import("mapbox-gl").MapMouseEvent) => { if (!e.defaultPrevented) setSelected(null); };
      const over = () => { map.getCanvas().style.cursor = "pointer"; };
      const out = () => { map.getCanvas().style.cursor = ""; };
      // Moving the map by hand puts the card away; it would float off its pin.
      const onDrag = () => setSelected(null);
      const listen = () => {
        map.on("click", "pins", onPin);
        map.on("click", onMap);
        map.on("mouseenter", "pins", over);
        map.on("mouseleave", "pins", out);
        map.on("dragstart", onDrag);
        release = () => {
          map.off("click", "pins", onPin);
          map.off("click", onMap);
          map.off("mouseenter", "pins", over);
          map.off("mouseleave", "pins", out);
          map.off("dragstart", onDrag);
          out();
        };
        setReady(true);
      };
      if (g.ready) listen(); else void g.whenReady.then(() => { if (!gone) listen(); });
    };
    const drawn = box.current ? takeGlobe(box.current, homeLng) : null;
    if (drawn) use(drawn);
    else void import("mapbox-gl").then((m) => {
      if (gone || !box.current) return;
      const el = document.createElement("div");
      el.style.cssText = "position:absolute;inset:0;width:100%;height:100%;";
      box.current.appendChild(el);
      use(makeGlobe(m.default, el, homeLng, process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? "", phone));
    });
    return () => { gone = true; release(); mapRef.current = null; globeRef.current = null; if (globe) putBackGlobe(globe, phone); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Pins, the hidden kinds, and the tapped pin ───────────────────────────
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const src = map.getSource("pins") as import("mapbox-gl").GeoJSONSource | undefined;
    src?.setData(pinFeatures(shownPins(pins, kinds, subs), selected));
    map.setLayoutProperty("pins", "icon-size", pinSize(selected) as never);
  }, [ready, pins, kinds, subs, selected]);

  // Two light rings ripple out from a pin's foot, under a copy of the selected pin so they never
  // cross it (the map's own pin is drawn on the canvas, beneath any marker). Less motion: none.
  const ringAt = useCallback((lng: number, lat: number) => {
    const map = mapRef.current, mb = mbRef.current;
    if (!map || !mb || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const el = document.createElement("div");
    el.style.cssText = "width:0;height:0;pointer-events:none;";
    const rings = ringTimings().map((t) => {
      const r = document.createElement("div");
      r.style.cssText = RING_STYLE;
      el.appendChild(r);
      return { r, t };
    });
    const pin = document.createElement("div");
    pin.style.cssText = "position:absolute;left:-19.5px;top:-48px;width:39px;height:48px;pointer-events:none;";
    pin.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="39" height="48" viewBox="0 0 26 32"><path d="M13 31s10.5-9.8 10.5-18A10.5 10.5 0 002.5 13c0 8.2 10.5 18 10.5 18z" fill="${COLOR.wish}" stroke="white" stroke-width="1.6"/><g transform="translate(6.4 6.2) scale(0.55)">${ICON.wish}</g></svg>`;
    el.appendChild(pin);
    const marker = new mb.Marker({ element: el, anchor: "center" }).setLngLat([lng, lat]).addTo(map);
    for (const { r, t } of rings) r.animate?.(ringKeyframes(), { ...t, easing: "ease-out" });
    window.setTimeout(() => marker.remove(), RING_TOTAL_MS + 50);
  }, []);

  // A place card sits above its pin: bring the pin into the lower part of the view, then anchor.
  const anchorCard = useCallback((p: WorldPin) => {
    const map = mapRef.current, globe = globeRef.current, el = box.current;
    if (!map || !globe || !el) return;
    const toAnchor = () => {
      const pt = map.project([p.lng, p.lat]);
      const r = el.getBoundingClientRect();
      setAnchor({ x: r.left + pt.x, y: r.top + pt.y - 22 });
      if (ringNext.current === p.key) { ringNext.current = null; ringAt(p.lng, p.lat); }
    };
    const h = el.clientHeight;
    globe.fly({ center: [p.lng, p.lat], offset: [0, Math.round(h * (phone && isSideways(el.clientWidth, h) ? 0.36 : 0.18))], zoom: Math.max(map.getZoom(), 3.4), duration: 600 }, toAnchor);
  }, [ringAt, phone]);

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

  // Turned with a card open: its pin has moved, so the card follows it.
  const wasSideways = useRef(sideways);
  useEffect(() => {
    if (wasSideways.current === sideways) return;
    wasSideways.current = sideways;
    if (!ready || !sel) return;
    setAnchor(null);
    const t = setTimeout(() => anchorCard(sel), 60); // once the map has its new shape
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sideways]);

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
      const { data: row, error } = await supabase.from("wishlist_destinations").insert({
        user_id: userId, name, location: compactAddress(place.address ?? "", name), lat: place.lat, lng: place.lng,
        drive_hours: null, budget: null, best_time: null, why: null, source: "app", climate: null, place_id: placeId,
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
      ringNext.current = `wish:${saved.id}`;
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

  // What the other list has no column for, kept while the map is open, so going there and back loses nothing.
  const carried = useRef(new Map<string, { year?: number | null; why?: string | null; location?: string | null }>());
  const spot = (p: { lat: number | null; lng: number | null }) => `${p.lat},${p.lng}`;

  /**
   * Wishlist → Been: the same place, now a place he has been (the card's switch, 9 Dec 2026).
   * No message when the card stays: its switch shows the move and undoes it, and the message landed
   * on top of that very switch on a sideways phone (22 Dec 2026).
   */
  const wishToBeen = async (w: WishWithPlace): Promise<BeenWithPlace | null> => {
    const supabase = createClient();
    if (w.lat == null || w.lng == null || !userId) return null;
    const { data: row, error } = await supabase.from("been_places").insert({ user_id: userId, name: w.name, lat: w.lat, lng: w.lng, year: carried.current.get(spot(w))?.year ?? null, source: "app", place_id: w.place_id, about: w.about })
      .select("id, name, lat, lng, year, about, place_id").single();
    if (error || !row) { toast({ message: "Couldn't move that. Try again." }); return null; }
    await supabase.from("wishlist_destinations").delete().eq("id", w.id);
    carried.current.set(spot(w), { ...carried.current.get(spot(w)), why: w.why, location: w.location });
    const b = { ...(row as Omit<BeenWithPlace, "place">), place: w.place };
    // Beside a journey (or home) a past place has no pin of its own, so its card goes too.
    const stays = worldPins(trips, [], home, [b]).some((p) => p.beenId === b.id);
    setWishlist((cur) => cur.filter((x) => x.id !== w.id));
    setBeen((cur) => [...cur, b]);
    setSelected(`been:${b.id}`);
    if (!stays) toast({ message: `${w.name} moved to Been.`, undo: () => { void beenToWish(b); } });
    return b;
  };

  /** Been → Wishlist. */
  const beenToWish = async (b: BeenWithPlace): Promise<WishWithPlace | null> => {
    const supabase = createClient();
    if (!userId) return null;
    const had = carried.current.get(spot(b));
    carried.current.set(spot(b), { ...had, year: b.year ?? null });
    const { data: row, error } = await supabase.from("wishlist_destinations").insert({
      user_id: userId, name: b.name, location: had?.location ?? (b.place?.address ? compactAddress(b.place.address, b.name) : null), lat: b.lat, lng: b.lng,
      drive_hours: null, budget: null, best_time: null, why: had?.why ?? null, source: "app", climate: null, place_id: b.place_id ?? null, about: b.about ?? null,
    }).select("id, name, location, lat, lng, why, place_id, about").single();
    if (error || !row) { toast({ message: "Couldn't move that. Try again." }); return null; }
    await supabase.from("been_places").delete().eq("id", b.id);
    const w = { ...(row as Omit<WishWithPlace, "place">), place: b.place ?? null };
    setBeen((cur) => cur.filter((x) => x.id !== b.id));
    setWishlist((cur) => [...cur, w]);
    setSelected(`wish:${w.id}`);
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
    // On a phone it covers the computer's top bar too, which a sideways phone is wide enough to get.
    <div className={`fixed inset-0 ${phone ? "z-[45]" : "z-30 md:top-16"}`} style={{ background: sideways ? SEA : GROUND }} data-testid="world-map">
      <div ref={box} className="absolute inset-0" />
      <WorldFx map={mapRef.current} ready={ready} trips={trips} wishlist={wishlist} been={been} home={home} userId={userId} flat={sideways} />

      <div className={sideways ? `absolute top-3 left-[max(1rem,env(safe-area-inset-left))] ${searchShut ? "" : "w-[320px]"}` : "absolute top-3 inset-x-4 md:top-4 md:left-5 md:right-auto md:w-[380px]"}>
        <div className="flex items-center gap-2">
          <Link href="/trips" aria-label="Back to Journeys" title="Back to Journeys"
            className="relative w-9 h-9 md:w-10 md:h-10 flex-shrink-0 rounded-full bg-white flex items-center justify-center shadow-sm border border-gray-200">
            <span aria-hidden="true" className="absolute -inset-1" />
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={INK} strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </Link>
          {searchShut ? (
            <button type="button" onClick={() => setSearching(true)} aria-label="Search a place to add to your wishlist" data-testid="world-search-open"
              className="relative w-9 h-9 md:w-10 md:h-10 flex-shrink-0 rounded-full bg-white flex items-center justify-center shadow-sm border border-gray-200">
              <span aria-hidden="true" className="absolute -inset-1" />
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={INK} strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
            </button>
          ) : (
          <label className="flex-1 flex items-center gap-2 bg-white rounded-full md:rounded-xl px-3 h-9 md:h-10 border border-gray-100 shadow-sm">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#9CA3AF" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onFocus={() => setSelected(null)}
              autoFocus={sideways && searching}
              onBlur={() => setSearching(false)}
              placeholder={saving ? "Saving…" : "Search a city or region"}
              disabled={saving}
              aria-label="Search a place to add to your wishlist"
              className="flex-1 min-w-0 bg-transparent outline-none text-[16px] md:text-[13px] text-gray-900 placeholder:text-gray-400"
            />
            {query && (
              <button type="button" onClick={() => { setQuery(""); setResults([]); }} aria-label="Clear" className="text-gray-400 text-[13px]">✕</button>
            )}
          </label>
          )}
        </div>
        {results.length > 0 && (
          <div className="mt-2 ml-11 md:ml-12 bg-white rounded-2xl shadow-lg border border-gray-100 py-1 overflow-y-auto" style={{ maxHeight: sideways ? "calc(100dvh - 72px)" : undefined }} data-testid="world-results">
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
          <TripCard trip={selTrip} href={hrefByTrip[selTrip.id] ?? tripHref(selTrip.id, { phone, owner: selTrip.user_id === userId })} owner={selTrip.user_id === userId} phone={phone} menu={false} compact />
        </div>
      )}

      {(
        <div className={`absolute z-10 ${sideways ? "top-3 right-[max(0.75rem,env(safe-area-inset-right))]" : "right-3 bottom-10 md:right-5 md:bottom-8"} flex flex-col rounded-full bg-white shadow-sm border border-gray-200 overflow-hidden`} data-testid="world-zoom">
          {([["in", "Zoom in", "M12 5v14M5 12h14"], ["out", "Zoom out", "M5 12h14"]] as const).map(([d, label, path], i) => (
            <button key={d} type="button" aria-label={label} title={label}
              onClick={() => { if (d === "in") mapRef.current?.zoomIn({ duration: 300 }); else globeRef.current?.zoomOut(); }}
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
          small={sideways}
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
