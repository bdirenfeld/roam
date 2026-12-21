"use client";

/**
 * The map beside the week (phase 2, 24 Sep 2026). One Mapbox map, every card
 * on the journey as a pin: filled for a card on a day, hollow for a saved one
 * (the same pins the Map tab draws). It knows three things from the week:
 * which card is hovered (its pin lifts), which day is chosen (other days'
 * pins fade), and it hands a tapped pin's card to the same MapPinPopup the
 * Map tab uses, so Put on a day, notes and the rest work unchanged. A pin
 * can also be dragged straight onto the week (the board owns that drag; the
 * map only reports the pointerdown and parks its own panning), and while a
 * block is dragged over the map the panel tints to say "drop here to take
 * it off the day".
 * Mock: https://claude.ai/artifact/Wtio2jYAqHFkA5Kmcq9CDq
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import { reloadOnStale } from "@/lib/chunkReload";
import { useWarmFind } from "@/hooks/useWarmFind";
import { firstPlaceLine, hasPlacedCard } from "@/lib/map/firstPlace";
// Loaded when first opened: they were in every week page's download (29 Sep 2026).
const PlanMyTripSheet = dynamic(reloadOnStale(() => import("./PlanMyTripSheet")), { ssr: false });
import { stackOrder, restack } from "@/lib/map/pinStack";
import { pulseAt, showAt } from "@/lib/map/pulse";
import { boxCentre, stayGlide } from "@/lib/map/glide";
const FindSheet = dynamic(reloadOnStale(() => import("./FindSheet")), { ssr: false });
import { searchCountries } from "@/lib/entry/countries";
import { dayChip, spansMonths } from "@/lib/dayChip";
import { startZoomFor } from "@/lib/places/regions";
import "mapbox-gl/dist/mapbox-gl.css";
import type { Card, Day, Trip } from "@/types/database";
import { makeMaterialPinElement } from "@/lib/mapPins";
import { iconSubType } from "@/lib/travel/leg";
import MapPinPopup from "@/components/map/MapPinPopup";
import { popupPanY } from "@/lib/map/popupRoom";
import PlaceSearch from "@/components/map/PlaceSearch";
import AddToTripSheet, { type PlaceResult } from "@/components/map/AddToTripSheet";
import { lookupPlace } from "@/components/map/lookupPlace";
import { TEMP_PIN_SVG } from "@/components/map/lookupPlace";
import { useToast } from "@/components/ui/Toast";
import { Funnel, ThumbsUp } from "@phosphor-icons/react";
import { isRecommended } from "@/lib/recommendedBy";
import { GROUPS } from "@/components/map/MapSidebar";
import WhereToStaySheet from "@/components/map/WhereToStaySheet";
import { makePinElement } from "@/lib/mapPins";
import type { StayCandidate } from "@/types/database";
import type { CardType } from "@/types/database";
import { framePins } from "@/lib/map/framePins";
import { takeCreateFlag } from "@/lib/plan/createOnce";
import { replanMode, type ReplanMode } from "@/lib/plan/replan";
import { setMapProjector, clearMapProjector, mapboxProjector } from "@/lib/fx/pinDrop";

/** The pins a frame should hold: a flight pin far from every stop (Toronto on Tuscany) draws but is left out. */
const framedCoords = (cs: Card[]): [number, number][] =>
  framePins(cs.map((c) => ({ lat: c.place!.lat!, lng: c.place!.lng!, isFlight: c.place?.sub_type === "flight_arrival" || c.place?.sub_type === "flight_departure" })))
    .map((p) => [p.lng, p.lat]);

const ALL_TYPES: CardType[] = ["activity", "food", "logistics"];
const ALL_STATUSES = ["interested", "in_itinerary"];
/** Tap a pill: alone → only it; only it → all; else toggle. The Map tab's rule. */
function tapFilter<T>(set: Set<T>, all: T[], key: T): Set<T> {
  if (set.size === all.length) return new Set([key]);
  if (set.size === 1 && set.has(key)) return new Set(all);
  const next = new Set(set); if (next.has(key)) next.delete(key); else next.add(key);
  return next.size === 0 ? new Set(all) : next;
}
const PILL = "px-3 py-1.5 rounded-full text-xs font-medium transition-all duration-200";
function pillStyle(active: boolean, chosen: boolean): React.CSSProperties {
  return { backdropFilter: "blur(8px)", background: chosen ? "#1A1A2E" : active ? "rgba(255,255,255,0.9)" : "rgba(255,255,255,0.5)", color: chosen ? "#FFFFFF" : active ? "#374151" : "#9CA3AF" };
}

interface Props {
  trip: Trip;
  days: Day[];
  /** Every card with a placed pin: scheduled ones from the days plus the saved pile. */
  cards: Card[];
  hoveredId: string | null;
  /** A day id to narrow to, or null for the whole journey. */
  activeDayId: string | null;
  onHover: (id: string | null) => void;
  onCardUpdate: (card: Card) => void;
  onCardCreated: (card: Card) => void;
  onCardDelete: (cardId: string) => void;
  /** A pin was pressed; the board may turn it into a drag onto the week. */
  onPinDragStart?: (card: Card) => void;
  /** A week block is being dragged over the map. */
  hot?: boolean;
  /** The map fills the page (the week is folded away). */
  wide?: boolean;
  onToggleWide?: () => void;
  /** Several chosen pins go onto one day, arranged (the Select disc's tray). */
  onPutMany?: (cards: Card[], day: Day) => Promise<void> | void;
  /** A selected pin was dragged: the whole selection travels as one chip. */
  onClusterDragStart?: (cards: Card[]) => void;
  /** Bumped by the board after a drop lands, so the selection clears. */
  selectionEpoch?: number;
  /** Where to stay, as a panel on the right of this map (the Map tab's sheet). */
  showStays?: boolean;
  onCloseStays?: () => void;
  onStaysChanged?: () => void;
  /** Plan my trip made draft cards (28 Sep 2026); the board adds them. */
  onDraftCreated?: (created: Card[]) => void;
  /** A guest, or the admin view (17 Nov 2026): look, filter and open a pin; nothing changes. */
  readOnly?: boolean;
}

type Marker = { marker: any; wrapper: HTMLElement; inner: HTMLElement; cardRef: { current: Card } }; // eslint-disable-line @typescript-eslint/no-explicit-any

/** How close, and how slowly, the map goes to a day. */
const DAY_ZOOM = 12;
/** The journey's frame sits this much further out than a tight fit (17 Nov 2026, Brennan: "a tiny bit farther"). */
const JOURNEY_ROOM = 0.5;
const DAY_GLIDE_MS = 1000;

function placed(c: Card): boolean {
  return typeof c.place?.lat === "number" && typeof c.place?.lng === "number";
}

export default function WeekMap({ trip, days, cards, hoveredId, activeDayId, onHover, onCardUpdate, onCardCreated, onCardDelete, onPinDragStart, hot, wide, onToggleWide, onPutMany, onClusterDragStart, selectionEpoch, showStays, onCloseStays, onStaysChanged, onDraftCreated, readOnly = false }: Props) {
  // Plan my trip's sheet. No chip on the map since 19 Dec 2026 (Brennan: "Plan My Trip should not be
  // on the map view"); Start here's Create my trip on the empty days opens it in create mode.
  const [planOpen, setPlanOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  // Replan this journey (Settings): what to clear before planning (lib/plan/replan).
  const [replan, setReplan] = useState<ReplanMode | null>(null);
  // Find (29 Sep 2026): places for what a base is short of.
  const [findOpen, setFindOpen] = useState(false);
  const findPinRef = useRef<{ remove: () => void } | null>(null);
  // A new journey's "Find places" (StartHere, on the week) opens Find here.
  useEffect(() => {
    const open = () => setFindOpen(true);
    window.addEventListener("roam:open-find", open);
    return () => window.removeEventListener("roam:open-find", open);
  }, []);
  // ...and its "Plan my trip" (10 Oct 2026) opens the planner here.
  useEffect(() => {
    const open = () => { setCreating(false); setPlanOpen(true); };
    const create = () => { setCreating(true); setPlanOpen(true); };
    window.addEventListener("roam:open-plan", open);
    window.addEventListener("roam:create-trip", create);
    // A new journey's "Plan it for me" (19 Dec 2026) lands here with ?create=1. Taken
    // off the address at once, so a reload does not plan it again.
    if (!readOnly && takeCreateFlag(trip.id, window.location.search, window.sessionStorage)) {
      setReplan(replanMode(window.location.search));
      const u = new URL(window.location.href);
      u.searchParams.delete("create");
      u.searchParams.delete("replan");
      window.history.replaceState(window.history.state, "", u.pathname + u.search + u.hash);
      create();
    }
    return () => { window.removeEventListener("roam:open-plan", open); window.removeEventListener("roam:create-trip", create); };
  }, []);
  // ...and the week hides Start here while Find is open, so "Find places" is
  // not on screen twice (2 Oct 2026).
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("roam:find-open", { detail: findOpen }));
  }, [findOpen]);
  useEffect(() => () => { window.dispatchEvent(new CustomEvent("roam:find-open", { detail: false })); }, []);
  // Below lg this map's panel is hidden (the week stands alone), so a Find
  // docked against it opened inside a hidden box and "Find places" did
  // nothing at 768–1023px. There it opens as the phone's half sheet, on the
  // page itself (6 Oct 2026, taps audit).
  const [lg, setLg] = useState(true);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const apply = () => setLg(mq.matches);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);
  const findDocked = wide || lg;
  // Find, searched ahead in the background so it opens with its answers (hooks/useWarmFind).
  useWarmFind(trip, cards, !readOnly);
  // Also shown while Plan my trip's cards are still where it put them: the sheet can take them off.
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<any>(null); // eslint-disable-line @typescript-eslint/no-explicit-any
  const mbRef = useRef<any>(null);  // eslint-disable-line @typescript-eslint/no-explicit-any
  const markers = useRef<Map<string, Marker>>(new Map());
  const [ready, setReady] = useState(false);
  const [selected, setSelected] = useState<Card | null>(null);
  const [anchor, setAnchor] = useState<{ x: number; y: number } | null>(null);
  const cardsRef = useRef(cards); cardsRef.current = cards;
  const { toast } = useToast();
  // Add a place (24 Sep 2026): the Map tab's search pill and sheet, so the
  // desktop needs no Map tab. A purple temp pin marks the found place until
  // the sheet closes.
  const [pending, setPending] = useState<PlaceResult | null>(null);
  const tempPinRef = useRef<any>(null); // eslint-disable-line @typescript-eslint/no-explicit-any
  // The Map tab's filters, phone style: a Filter pill bottom-left, two rows.
  const [filterOpen, setFilterOpen] = useState(false);
  const [types, setTypes] = useState<Set<CardType>>(() => new Set(ALL_TYPES));
  const [statuses, setStatuses] = useState<Set<string>>(() => new Set(ALL_STATUSES));
  const [recommendedOnly, setRecommendedOnly] = useState(false);
  // The sub-type row (25 Sep 2026): once ONE category is chosen, its rows
  // (Restaurant, Coffee, …) appear as pills with counts; a row switched off
  // hides its sub-types. The row is the old sidebar, as pills.
  // null = every row. Same rule as the type pills: tap one and it is the only
  // one shown (ink); tap it again and every row is back.
  const [rowsOn, setRowsOn] = useState<Set<string> | null>(null);
  const onlyType = types.size === 1 ? Array.from(types)[0] : null;
  useEffect(() => { setRowsOn(null); }, [onlyType]);
  const subRows = onlyType ? GROUPS.find((g) => g.typeKey === onlyType)?.rows ?? [] : [];
  const rowLabels = subRows.map((r) => r.label);
  const rowActive = (label: string) => rowsOn === null || rowsOn.has(label);
  const offSubs = new Set(subRows.filter((r) => !rowActive(r.label)).flatMap((r) => r.subTypes));
  const tapRow = (label: string) => {
    const next = tapFilter(rowsOn ?? new Set(rowLabels), rowLabels, label);
    setRowsOn(next.size === rowLabels.length ? null : next);
  };
  const narrowed = (ALL_TYPES.length - types.size) + (ALL_STATUSES.length - statuses.size) + (recommendedOnly ? 1 : 0) + (onlyType && rowsOn ? rowLabels.length - rowsOn.size : 0);

  // Select (25 Sep 2026): on the wide map, a disc turns pointer drags into a
  // box and taps into toggles; the chosen pins get a ring, the rest fade, and
  // a tray offers the days. Panning is parked while it is on.
  const [selectMode, setSelectMode] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const [box, setBox] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const boxRef = useRef<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const leaveSelect = useCallback(() => {
    setSelectMode(false); setPicked(new Set()); setBox(null);
    mapRef.current?.dragPan.enable();
  }, []);
  // A drop on the week clears the selection (the board bumps the epoch).
  const epochRef = useRef(selectionEpoch);
  useEffect(() => { if (selectionEpoch !== epochRef.current) { epochRef.current = selectionEpoch; if (selectMode) leaveSelect(); } }, [selectionEpoch, selectMode, leaveSelect]);
  const onClusterDragStartRef = useRef(onClusterDragStart); onClusterDragStartRef.current = onClusterDragStart;
  const pickedRef = useRef(picked); pickedRef.current = picked;
  useEffect(() => {
    if (!selectMode) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") leaveSelect(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectMode, leaveSelect]);
  const toggleSelect = () => {
    if (selectMode) { leaveSelect(); return; }
    setSelectMode(true); mapRef.current?.dragPan.disable(); close();
  };
  /** Pins whose projected point lies in the box (container pixels). */
  const pinsIn = (b: { x0: number; y0: number; x1: number; y1: number }): string[] => {
    const map = mapRef.current; if (!map) return [];
    const [l, r] = [Math.min(b.x0, b.x1), Math.max(b.x0, b.x1)], [t, btm] = [Math.min(b.y0, b.y1), Math.max(b.y0, b.y1)];
    const out: string[] = [];
    markers.current.forEach((m, id) => {
      if (m.wrapper.style.display === "none") return;
      const c = m.cardRef.current; if (!placed(c)) return;
      const p = map.project([c.place!.lng!, c.place!.lat!]);
      if (p.x >= l && p.x <= r && p.y >= t && p.y <= btm) out.push(id);
    });
    return out;
  };
  const onSelectPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const r = e.currentTarget.getBoundingClientRect();
    const start = { x0: e.clientX - r.left, y0: e.clientY - r.top, x1: e.clientX - r.left, y1: e.clientY - r.top };
    boxRef.current = start; setBox(start);
    // Pressed on a pin that is already selected? Then a move drags the lot.
    const pressedSelected = pinsIn({ x0: start.x0 - 16, y0: start.y0 - 16, x1: start.x0 + 16, y1: start.y0 + 16 }).some((id) => pickedRef.current.has(id));
    let cluster = false;
    const move = (ev: PointerEvent) => {
      const b = boxRef.current; if (!b) return;
      if (pressedSelected && !cluster && (Math.abs(ev.clientX - r.left - b.x0) > 6 || Math.abs(ev.clientY - r.top - b.y0) > 6)) {
        cluster = true; boxRef.current = null; setBox(null);
        onClusterDragStartRef.current?.(cards.filter((c) => pickedRef.current.has(c.id)));
        window.removeEventListener("pointermove", move);
        return;
      }
      const nb = { ...b, x1: ev.clientX - r.left, y1: ev.clientY - r.top };
      boxRef.current = nb; setBox(nb);
    };
    const up = () => {
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up);
      const b = boxRef.current; boxRef.current = null; setBox(null);
      if (!b || cluster) return;
      const dragged = Math.abs(b.x1 - b.x0) > 6 || Math.abs(b.y1 - b.y0) > 6;
      const hit = dragged ? pinsIn(b) : pinsIn({ x0: b.x0 - 16, y0: b.y0 - 16, x1: b.x0 + 16, y1: b.y0 + 16 }).slice(0, 1);
      setPicked((prev) => {
        const next = new Set(prev);
        if (dragged) hit.forEach((id) => next.add(id));
        else hit.forEach((id) => { if (next.has(id)) next.delete(id); else next.add(id); });
        return next;
      });
    };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
  };
  const selectedCards = cards.filter((c) => picked.has(c.id));

  // Where to stay (25 Sep 2026): the Map tab's candidates as lettered pins on
  // this map, framed once per set, the focused one enlarged.
  const [stayCands, setStayCands] = useState<StayCandidate[]>([]);
  const [focusedStay, setFocusedStay] = useState<StayCandidate | null>(null);
  const stayMarkers = useRef<any[]>([]); // eslint-disable-line @typescript-eslint/no-explicit-any
  const fittedRef = useRef<string>("");
  useEffect(() => {
    const map = mapRef.current, mb = mbRef.current;
    stayMarkers.current.forEach((m) => m.remove()); stayMarkers.current = [];
    if (!ready || !map || !mb || !showStays) return;
    const coords: [number, number][] = [];
    stayCands.forEach((c) => {
      if (c.lat == null || c.lng == null) return;
      const { wrapper, inner } = makePinElement("logistics", "hotel", c.status === "chosen" ? "in_itinerary" : "interested", { label: c.letter ?? "", onClick: () => setFocusedStay(c) });
      inner.title = c.name;
      if (focusedStay?.id === c.id) { inner.dataset.selected = "1"; inner.style.transform = "scale(1.35)"; }
      stayMarkers.current.push(new mb.Marker({ element: wrapper, anchor: "center" }).setLngLat([c.lng, c.lat]).addTo(map));
      coords.push([c.lng, c.lat]);
    });
    const key = stayCands.map((c) => c.id).join(",");
    if (coords.length > 1 && !focusedStay && fittedRef.current !== key) {
      fittedRef.current = key;
      const b = coords.reduce((acc: any, pt) => acc.extend(pt), new mb.LngLatBounds(coords[0], coords[0])); // eslint-disable-line @typescript-eslint/no-explicit-any
      map.fitBounds(b, { padding: { top: 80, bottom: 80, left: 40, right: 440 }, maxZoom: 13, ...stayGlide(map.getCenter(), boxCentre(coords)) });
    }
  }, [showStays, stayCands, focusedStay, ready]);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusedStay || focusedStay.lat == null || focusedStay.lng == null) return;
    // A capped, eased glide however far (lib/map/glide): Osaka to Tokyo took ~5 s.
    const to = { lng: focusedStay.lng, lat: focusedStay.lat };
    const g = stayGlide(map.getCenter(), to);
    const move = { center: [to.lng, to.lat] as [number, number], zoom: Math.max(map.getZoom(), 12), duration: g.duration };
    if (g.linear) map.easeTo(move); else map.flyTo(move);
  }, [focusedStay]);

  const clearTemp = () => { if (tempPinRef.current) { tempPinRef.current.remove(); tempPinRef.current = null; } };
  const handlePlaceSelect = useCallback(async (placeId: string, sessionToken: string) => {
    const found = await lookupPlace(placeId, sessionToken);
    if (!found) return;
    clearTemp();
    const mb = mbRef.current, map = mapRef.current;
    if (mb && map) {
      const el = document.createElement("div");
      el.style.cssText = "width:28px;height:28px;cursor:pointer;";
      el.innerHTML = TEMP_PIN_SVG;
      tempPinRef.current = new mb.Marker({ element: el, anchor: "center" }).setLngLat([found.lng, found.lat]).addTo(map);
      map.flyTo({ center: [found.lng, found.lat], zoom: 15 });
    }
    setPending(found);
  }, []);
  const onHoverRef = useRef(onHover); onHoverRef.current = onHover;
  const onPinDragStartRef = useRef(onPinDragStart); onPinDragStartRef.current = onPinDragStart;

  const anchorFor = useCallback((c: Card) => {
    const map = mapRef.current, el = containerRef.current;
    if (!map || !el || !placed(c)) return null;
    const pt = map.project([c.place!.lng!, c.place!.lat!]);
    const r = el.getBoundingClientRect();
    return { x: r.left + pt.x, y: r.top + pt.y };
  }, []);

  // ── init once ───────────────────────────────────────────────
  useEffect(() => {
    if (!process.env.NEXT_PUBLIC_MAPBOX_TOKEN || !containerRef.current) return;
    let cancelled = false;
    import("mapbox-gl").then((mod) => {
      if (cancelled || !containerRef.current || mapRef.current) return;
      const mb = mod.default as any; // eslint-disable-line @typescript-eslint/no-explicit-any
      mb.accessToken = process.env.NEXT_PUBLIC_MAPBOX_TOKEN!;
      mbRef.current = mb;
      const map = new mb.Map({
        container: containerRef.current,
        style: "mapbox://styles/mapbox/streets-v12",
        // Flat, no fog (29 Sep 2026: "zoom is choppy"). Mapbox 3 draws this
        // style as a globe with fog, and every HTML pin then re-checks its
        // fog opacity as the map moves. A city map looks the same flat.
        projection: "mercator",
        center: [trip.destination_lng ?? 12.4964, trip.destination_lat ?? 41.9028],
        zoom: startZoomFor(trip.destination, 12),
        attributionControl: false,
        logoPosition: "bottom-right",
      });
      mapRef.current = map;
      // Where this map draws a place, so a planned card's pin starts there (lib/fx/pinDrop).
      setMapProjector(map, mapboxProjector(map));
      map.addControl(new mb.AttributionControl({ compact: true }), "bottom-right");
      // Frame the journey's pins, and frame them again when the map changes size until someone or
      // something else moves it (1 Dec 2026): inside the front page's demo the map loaded before its
      // frame had its final size, and the pins sat off to the side.
      let framed = false, moved = false, framing = false;
      const frameJourney = () => {
        // Less the home airport (lib/map/framePins), as the phone's Map does (17 Nov 2026).
        const pts = framedCoords(cardsRef.current.filter(placed));
        if (pts.length < 2) return;
        const b = pts.reduce((acc: any, p) => acc.extend(p), new mb.LngLatBounds(pts[0], pts[0])); // eslint-disable-line @typescript-eslint/no-explicit-any
        framing = true;
        map.fitBounds(b, { padding: { top: 70, bottom: 40, left: 30, right: 60 }, maxZoom: 14, duration: 0 });
        map.setZoom(map.getZoom() - JOURNEY_ROOM);
        framing = false;
      };
      map.on("movestart", () => { if (framed && !framing) moved = true; });
      const ro = new ResizeObserver(() => { map.resize(); if (framed && !moved) frameJourney(); });
      ro.observe(containerRef.current!);
      map.once("remove", () => ro.disconnect());
      // Framed before the first tile is asked for (21 Dec 2026): it used to open on the destination and jump.
      frameJourney();
      framed = true;
      map.addControl(new mb.NavigationControl({ showCompass: false }), "bottom-right");
      map.on("move", () => setSelected((s) => { if (s) setAnchor(anchorFor(s)); return s; }));
      map.on("style.load", () => { try { map.setFog(null); } catch { /* older styles have none */ } });
      map.once("load", async () => {
        try { await document.fonts.load('16px "Material Symbols Outlined"'); } catch { /* best effort */ }
        if (mapRef.current !== map) return;
        setReady(true);
        if (!moved) frameJourney();
      });
    });
    return () => { cancelled = true; if (mapRef.current) { clearMapProjector(mapRef.current); mapRef.current.remove(); mapRef.current = null; } };
  }, [trip.destination_lat, trip.destination_lng, anchorFor]);

  // ── pins follow the cards ───────────────────────────────────
  useEffect(() => {
    const map = mapRef.current, mb = mbRef.current;
    if (!ready || !map || !mb) return;
    const seen = new Set<string>();
    for (const c of cards) {
      if (!placed(c)) continue;
      seen.add(c.id);
      const existing = markers.current.get(c.id);
      const status = c.day_id ? "in_itinerary" : "interested";
      if (existing) {
        existing.cardRef.current = c;
        if (existing.wrapper.dataset.status !== status) {
          // status changed (put on a day / taken off): rebuild the pin
          existing.marker.remove(); markers.current.delete(c.id);
        } else continue;
      }
      const hasRec = !!(c.details as Record<string, unknown> | null)?.recommended_by;
      const { wrapper, inner } = makeMaterialPinElement(c.place!.type, iconSubType(c), status, hasRec);
      wrapper.dataset.status = status;
      inner.title = c.place!.title;
      inner.style.transition = "transform 150ms ease, opacity 150ms ease";
      const cardRef = { current: c };
      const marker = new mb.Marker({ element: wrapper, anchor: "center" }).setLngLat([c.place!.lng!, c.place!.lat!]).addTo(map);
      wrapper.addEventListener("mouseenter", () => onHoverRef.current(cardRef.current.id));
      wrapper.addEventListener("mouseleave", () => onHoverRef.current(null));
      wrapper.addEventListener("click", (e) => {
        e.stopPropagation();
        // Shift/Ctrl-click (25 Sep 2026): select without the disc. The first
        // one turns select mode on; taps then toggle; Esc or ✕ leaves.
        if (e.shiftKey || e.ctrlKey || e.metaKey) {
          setSelectMode(true); map.dragPan.disable(); close();
          setPicked((prev) => { const next = new Set(prev); next.add(cardRef.current.id); return next; });
          return;
        }
        setSelected(cardRef.current);
        setAnchor(anchorFor(cardRef.current));
      });
      // Press and move = drag onto the week. Panning is parked until the
      // pointer lifts so the map does not slide under the drag; no
      // preventDefault, or the click above would never fire.
      wrapper.addEventListener("pointerdown", (e) => {
        if (e.button !== 0 || !onPinDragStartRef.current) return;
        map.dragPan.disable();
        const release = () => { map.dragPan.enable(); window.removeEventListener("pointerup", release); };
        window.addEventListener("pointerup", release);
        onPinDragStartRef.current(cardRef.current);
      });
      markers.current.set(c.id, { marker, wrapper, inner, cardRef });
    }
    markers.current.forEach((m, id) => {
      if (!seen.has(id)) { m.marker.remove(); markers.current.delete(id); }
    });
    // A rebuilt or returning pin lands on top; put them all back in one order (lib/map/pinStack).
    restack(stackOrder(Array.from(markers.current.values()).map((m) => ({ status: m.wrapper.dataset.status, el: m.wrapper }))).map((m) => m.el));
  }, [cards, ready, anchorFor]);

  // ── hover lift and day fade, on the inner disc (Mapbox owns the wrapper's opacity) ──
  useEffect(() => {
    markers.current.forEach((m, id) => {
      const c = m.cardRef.current;
      const dim = activeDayId !== null && c.day_id !== activeDayId;
      const shown = types.has(c.place!.type) && statuses.has(c.day_id ? "in_itinerary" : "interested") && (!recommendedOnly || isRecommended(c.details)) && !(c.place!.sub_type && offSubs.has(c.place!.sub_type));
      m.wrapper.style.display = shown ? "" : "none";
      const isSel = picked.has(id);
      const fade = picked.size > 0 && !isSel;
      m.inner.style.opacity = dim || fade ? (fade ? "0.35" : "0.22") : "";
      m.inner.style.transform = id === hoveredId || isSel ? "scale(1.25)" : "";
      m.inner.style.boxShadow = isSel ? "0 0 0 3px #fff, 0 0 0 5px #1A1A2E" : "";
      m.wrapper.style.zIndex = id === hoveredId || isSel ? "5" : "";
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hoveredId, activeDayId, cards, types, statuses, recommendedOnly, picked, rowsOn]);

  // Click a day header and the map goes to that day (25 Sep 2026): fit the map
  // to the day's pins, one pin gets a zoom, and clicking the day again fits
  // the whole journey back.
  useEffect(() => {
    const map = mapRef.current, mb = mbRef.current;
    if (!ready || !map || !mb) return;
    const pool = activeDayId === null ? cards : cards.filter((c) => c.day_id === activeDayId);
    const pts = framedCoords(pool.filter(placed));
    if (pts.length === 0) return;
    // Gently (29 Sep 2026, Brennan: "zooms too aggressively … a little too
    // close"): a straight glide, not a fly-out-and-dive, stopping at the
    // neighbourhood, with room round the day's places.
    if (pts.length === 1) { map.easeTo({ center: pts[0], zoom: Math.min(Math.max(map.getZoom(), DAY_ZOOM - 1), DAY_ZOOM), duration: DAY_GLIDE_MS }); return; }
    const b = pts.reduce((acc: any, pt) => acc.extend(pt), new mb.LngLatBounds(pts[0], pts[0])); // eslint-disable-line @typescript-eslint/no-explicit-any
    if (activeDayId === null) {
      // Back to the whole journey: the same fit, a little further out.
      const cam = map.cameraForBounds(b, { padding: { top: 110, bottom: 100, left: 70, right: 90 }, maxZoom: DAY_ZOOM });
      if (cam) { map.easeTo({ center: cam.center, zoom: (cam.zoom ?? map.getZoom()) - JOURNEY_ROOM, duration: DAY_GLIDE_MS }); return; }
    }
    map.fitBounds(b, { padding: { top: 110, bottom: 100, left: 70, right: 90 }, maxZoom: DAY_ZOOM, duration: DAY_GLIDE_MS, linear: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeDayId, ready]);

  const close = useCallback(() => { setSelected(null); setAnchor(null); }, []);

  const findSheet = (
    <FindSheet trip={trip} days={days} cards={cards} dock={findDocked ? (wide ? "inside" : "beside") : undefined} onClose={() => setFindOpen(false)}
      // The place open in Find, as a purple pin; gone on Back, another place, Save or close (lib/map/pulse).
      onFocus={(r) => {
        findPinRef.current?.remove(); findPinRef.current = null;
        if (r && Number.isFinite(r.lat) && Number.isFinite(r.lng)) findPinRef.current = showAt(mbRef.current, mapRef.current, r.lng, r.lat, document.querySelector('[role="dialog"][aria-label="Find places"]'), r.title ?? r.name);
      }}
      onSaved={(c) => {
        findPinRef.current?.remove(); findPinRef.current = null;
        onCardCreated(c);
        // The new pin, ringed where it landed (lib/map/pulse).
        if (c.place?.lng != null && c.place?.lat != null) pulseAt(mbRef.current, mapRef.current, c.place.lng, c.place.lat, document.querySelector('[role="dialog"][aria-label="Find places"]'));
      }} />
  );

  return (
    <div className="relative h-full min-h-0 border-l" style={{ borderColor: "rgba(26,26,46,0.10)" }}>
      <div ref={containerRef} className="absolute inset-0" onClick={close} />
      {selectMode && (
        <div className="absolute inset-0 z-[6] cursor-crosshair" onPointerDown={onSelectPointerDown}>
          {box && (
            <div className="absolute rounded-lg pointer-events-none" style={{ left: Math.min(box.x0, box.x1), top: Math.min(box.y0, box.y1), width: Math.abs(box.x1 - box.x0), height: Math.abs(box.y1 - box.y0), border: "1.5px dashed #1A1A2E", background: "rgba(26,26,46,0.06)" }} />
          )}
        </div>
      )}
      {onPutMany && (
        <button
          type="button"
          onClick={toggleSelect}
          aria-pressed={selectMode}
          aria-label={selectMode ? "Stop selecting" : "Select several pins"}
          title={selectMode ? "Done selecting" : "Select several pins"}
          className="absolute right-[60px] top-3 z-10 w-9 h-9 rounded-full flex items-center justify-center hover:opacity-90"
          style={{ background: selectMode ? "#1A1A2E" : "#fff", color: selectMode ? "#fff" : "#1A1A2E", boxShadow: "0 1px 4px rgba(0,0,0,0.2)" }}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" strokeDasharray={selectMode ? undefined : "3 3"}><rect x="4" y="4" width="16" height="16" rx="2" /></svg>
        </button>
      )}
      {selectMode && selectedCards.length > 0 && (
        <div className="absolute left-1/2 -translate-x-1/2 z-[7] bg-white rounded-full flex items-center gap-1.5 pl-4 pr-1.5 py-1.5 max-w-[calc(100%-24px)]" style={{ bottom: 32, boxShadow: "0 8px 24px rgba(26,26,46,0.18)" }}>
          <span className="text-[13px] font-semibold whitespace-nowrap">{selectedCards.length} {selectedCards.length === 1 ? "place" : "places"} on</span>
          <div className="flex items-center gap-1 overflow-x-auto">
            {days.map((d) => {
              const n = cards.filter((c) => c.day_id === d.id).length;
              const dt = new Date(d.date + "T00:00:00");
              return (
                <button
                  key={d.id}
                  onClick={() => { const chosen = selectedCards; leaveSelect(); void onPutMany?.(chosen, d); }}
                  title={n === 0 ? "Nothing on it yet" : `${n} ${n === 1 ? "thing" : "things"} already`}
                  className="h-8 px-3 rounded-full text-[12.5px] font-medium whitespace-nowrap hover:bg-[#1A1A2E] hover:text-white transition-colors"
                  style={{ background: "rgba(26,26,46,0.06)" }}
                >
                  {dt.toLocaleDateString("en-GB", { weekday: "short" })} {dt.getDate()}
                </button>
              );
            })}
          </div>
          <button onClick={leaveSelect} aria-label="Clear the selection" className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center flex-shrink-0 hover:bg-gray-200">
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#1A1A2E" strokeWidth="2.5" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
          </button>
        </div>
      )}
      {onToggleWide && (
        <button
          type="button"
          onClick={onToggleWide}
          aria-label={wide ? "Show the week beside the map" : "Widen the map"}
          title={wide ? "Show the week" : "Widen the map"}
          className="absolute right-3 top-3 z-10 w-9 h-9 rounded-full bg-white flex items-center justify-center text-[#1A1A2E] hover:bg-gray-50"
          style={{ boxShadow: "0 1px 4px rgba(0,0,0,0.2)" }}
        >
          {wide ? (
            /* collapse: arrows pointing in */
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="4 14 10 14 10 20" /><polyline points="20 10 14 10 14 4" /><line x1="14" y1="10" x2="21" y2="3" /><line x1="3" y1="21" x2="10" y2="14" /></svg>
          ) : (
            /* expand: arrows pointing out */
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 3 21 3 21 9" /><polyline points="9 21 3 21 3 15" /><line x1="21" y1="3" x2="14" y2="10" /><line x1="3" y1="21" x2="10" y2="14" /></svg>
          )}
        </button>
      )}
      {hot && (
        // Centred and above the map's buttons (4 Oct 2026): at the bottom, the
        // Filter / Plan my trip / Find places row covered most of the pill.
        <div data-testid="drop-off-day" className="absolute inset-2 z-[40] rounded-xl pointer-events-none flex items-center justify-center" style={{ background: "rgba(26,26,46,0.08)", border: "2px dashed rgba(26,26,46,0.35)" }}>
          <span className="text-[12px] font-medium px-3 py-1.5 rounded-full bg-white" style={{ boxShadow: "0 1px 4px rgba(0,0,0,0.2)" }}>Drop to take it off the day</span>
        </div>
      )}
      {!process.env.NEXT_PUBLIC_MAPBOX_TOKEN && (
        <div className="absolute inset-0 flex items-center justify-center text-sm text-gray-500">Map unavailable</div>
      )}
      {!readOnly && <PlaceSearch
        onPlaceSelect={handlePlaceSelect}
        destination={trip.destination}
        lat={trip.destination_lat}
        lng={trip.destination_lng}
        getBias={() => { const c = mapRef.current?.getCenter(); return c ? { lat: c.lat, lng: c.lng } : null; }}
        countries={searchCountries(trip.destination, cards.map((c) => c.place?.address))}
        positionClassName="absolute top-3 left-3 right-[60px] max-w-md"
      />}
      {pending && (
        <AddToTripSheet
          place={pending}
          tripId={trip.id}
          days={days}
          onClose={() => { clearTemp(); setPending(null); }}
          onCardCreated={(c) => {
            // An empty journey's first place is named as such (7 Oct 2026, delight audit).
            const first = firstPlaceLine({ hadPlaces: hasPlacedCard(cards), destination: trip.destination });
            clearTemp(); setPending(null); onCardCreated(c);
            const onDay = c.day_id ? days.find((d) => d.id === c.day_id) : null;
            toast({ message: onDay ? `Put on ${dayChip(onDay.date, spansMonths(days.map((d) => d.date)))}` : first ?? "Saved to your map." });
          }}
        />
      )}
      {/* Filter — the Map tab's phone control, bottom-left, rows open upward */}
      <div className="absolute left-3 bottom-8 z-10 flex flex-col gap-2">
        {filterOpen && (
          <div className="flex flex-col gap-2">
            {subRows.length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap max-w-[420px]">
                {subRows.map((r) => {
                  const n = cards.filter((c) => c.place && r.subTypes.includes(c.place.sub_type ?? "") && statuses.has(c.day_id ? "in_itinerary" : "interested") && (!recommendedOnly || isRecommended(c.details))).length;
                  if (n === 0) return null;
                  const active = rowActive(r.label);
                  const chosen = active && rowsOn !== null;
                  return (
                    <button key={r.label} onClick={() => tapRow(r.label)} className="px-2.5 py-1 rounded-full text-[11.5px] font-medium transition-all duration-200" style={pillStyle(active, chosen)}>
                      {r.label} <span style={{ opacity: 0.55 }}>{n}</span>
                    </button>
                  );
                })}
              </div>
            )}
            <div className="flex items-center gap-2">
              {([["activity", "Activity", "#1D9E75"], ["food", "Food", "#7C3AED"], ["logistics", "Logistics", "#1A1A2E"]] as [CardType, string, string][]).map(([k, label, color]) => {
                const active = types.has(k); const chosen = active && types.size < ALL_TYPES.length;
                return (
                  <button key={k} onClick={() => setTypes(tapFilter(types, ALL_TYPES, k))} className={`flex items-center gap-1.5 ${PILL}`} style={pillStyle(active, chosen)}>
                    <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: chosen ? "#FFFFFF" : color, opacity: active ? 1 : 0.3 }} />
                    {label}
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-2">
              {([["interested", "Saved"], ["in_itinerary", "Scheduled"]] as [string, string][]).map(([k, label]) => {
                const active = statuses.has(k); const chosen = active && statuses.size < ALL_STATUSES.length;
                return (
                  <button key={k} onClick={() => setStatuses(tapFilter(statuses, ALL_STATUSES, k))} className={PILL} style={{ ...pillStyle(active, chosen), textDecoration: active ? "none" : "line-through" }}>{label}</button>
                );
              })}
              <button onClick={() => setRecommendedOnly((v) => !v)} aria-pressed={recommendedOnly} className={`flex items-center gap-1.5 ${PILL}`} style={{ backdropFilter: "blur(8px)", background: recommendedOnly ? "rgba(255,255,255,0.9)" : "rgba(255,255,255,0.5)", color: recommendedOnly ? "#1A1A2E" : "#9CA3AF" }}>
                <ThumbsUp size={11} weight={recommendedOnly ? "fill" : "light"} color={recommendedOnly ? "#1A1A2E" : "#9CA3AF"} />
                Recommended
              </button>
            </div>
          </div>
        )}
        <div className="flex items-center gap-2">
        <button onClick={() => setFilterOpen((v) => !v)} className={`self-start flex items-center gap-1.5 ${PILL}`} style={{ backdropFilter: "blur(8px)", background: filterOpen ? "#1A1A2E" : "rgba(255,255,255,0.9)", color: filterOpen ? "#FFFFFF" : "#374151", boxShadow: "0 1px 4px rgba(0,0,0,0.15)" }}>
          <Funnel size={13} weight="light" color={filterOpen ? "#FFFFFF" : "#374151"} />
          {filterOpen ? "Done" : "Filter"}
          {!filterOpen && narrowed > 0 && <span className="inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full text-[10px] font-bold" style={{ background: "#B0541F", color: "#FFFFFF" }}>{narrowed}</span>}
        </button>
        {!filterOpen && onDraftCreated && (
          <button onClick={() => setFindOpen(true)} className={`flex items-center gap-1.5 ${PILL}`} style={{ backdropFilter: "blur(8px)", background: "rgba(255,255,255,0.9)", color: "#1A1A2E", boxShadow: "0 1px 4px rgba(0,0,0,0.15)" }}>
            Find places
          </button>
        )}
        </div>
      </div>
      {planOpen && onDraftCreated && (
        // Its Undo is the sheet's own "Journey planned · Undo" (19 Dec 2026).
        <PlanMyTripSheet trip={trip} days={days} cards={cards} onClose={() => { setPlanOpen(false); setCreating(false); setReplan(null); }} onDrafted={onDraftCreated} create={creating} replan={creating ? replan : null} />
      )}
      {findOpen && (findDocked ? findSheet : createPortal(findSheet, document.body))}
      {showStays && onCloseStays && (
        <WhereToStaySheet
          panel
          trip={trip}
          placesCount={cards.filter(placed).length}
          focusedId={focusedStay?.id ?? null}
          onFocus={setFocusedStay}
          onCandidates={setStayCands}
          onChanged={() => onStaysChanged?.()}
          onClose={() => { setFocusedStay(null); onCloseStays(); }}
        />
      )}
      {selected && (
        <MapPinPopup
          card={selected}
          anchorPos={anchor}
          onPlaced={(h) => {
            const map = mapRef.current, el = containerRef.current;
            if (!map || !el || !anchor) return;
            const r = el.getBoundingClientRect();
            const dy = popupPanY(h, anchor.y, Math.max(r.top, 0), r.bottom);
            if (dy > 0) map.panBy([0, -dy], { duration: 300 });
          }}
          onClose={close}
          onCardUpdate={readOnly ? undefined : (u) => { setSelected(u); onCardUpdate(u); }}
          onCardDelete={readOnly ? undefined : (id) => { close(); onCardDelete(id); }}
          onCardCreated={readOnly ? undefined : (c) => { close(); onCardCreated(c); }}
          days={readOnly ? undefined : days}
          tripId={trip.id}
        />
      )}
    </div>
  );
}
