"use client";

import "mapbox-gl/dist/mapbox-gl.css";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { mapGoNow } from "@/lib/map/mapGoNow";
import type { ReactNode } from "react";
import type { Card } from "@/types/database";
import { makeMaterialPinElement } from "@/lib/mapPins";
import { legLines, iconSubType, isTravelLeg } from "@/lib/travel/leg";
import { legStarts } from "@/lib/map/legLayer";
import { stackGroups, STACK_FACTOR, pileZoom } from "@/lib/map/stackGroups";
import Link from "next/link";
import { MapTrifold } from "@phosphor-icons/react";
import { coverDayBox, holdPicture, openDayMap, parkMap, pinsWaitForIcons, revealMap, takeParked, type KeptMap } from "@/lib/map/keptMap";
import { setMapProjector, clearMapProjector, mapboxProjector } from "@/lib/fx/pinDrop";

interface Props {
  cards: Card[];
  accommodationCard?: Card;
  centerLat: number;
  centerLng: number;
  /** Zoom when the day has nothing on it: a region opens wide (lib/places/regions). */
  startZoom?: number;
  /** Called when a regular card pin is tapped. */
  onPinTap?: (cardId: string) => void;
  /** When set, briefly pulses the pin for that card ID. */
  pulsedCardId?: string | null;
  /** Phone only: the map fills the screen. Toggled by the ⤢ in its corner
   *  and by tapping a stacked pin. */
  expanded?: boolean;
  onToggleExpand?: () => void;
  /** The day's list, docked under the map while it fills the screen. */
  dock?: ReactNode;
  /** Fly to this card's pin (a tap on its row in the dock). The nonce lets
   *  the same card be asked for twice. */
  focus?: { cardId: string; nonce: number } | null;
  /** Phone only: the door to the journey Map — the 36px white disc top-right
   *  that used to be the ⤢. The bottom bar that used to be this door is gone
   *  (24 Sep 2026). */
  mapHref?: string;
  /** Phone only: a second disc, top-left (the day animation's play button). */
  corner?: ReactNode;
}

// The map must change hands before the browser paints; the server has nothing to lay out.
const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;

// One placed pin, with what the stacking pass needs to know about it.
interface PinItem {
  cardId: string;
  /** Day number minus one; -1 for the hotel, which has a star, not a number. */
  index: number;
  lng: number;
  lat: number;
  wrapper: HTMLElement;
  badge: HTMLElement;
  /** Set while this pin stands for others too (they are hidden under it). */
  group: PinItem[] | null;
}

// Pins whose drawn discs would touch are one pin. Measured from the pin the
// browser actually laid out, so a phone with more pixels per pin does not
// stack sooner or later than another. 32px is only the fallback before the
// first layout.
const PIN_FALLBACK_PX = 32;

export default function DayMap({ cards, accommodationCard, centerLat, centerLng, startZoom = 13, onPinTap, pulsedCardId, expanded = false, onToggleExpand, dock, focus, mapHref, corner }: Props) {
  const mapRef         = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<unknown>(null);
  const keptRef        = useRef<KeptMap | null>(null);
  const [ready, setReady] = useState(false);
  const pinsRef        = useRef<PinItem[]>([]);
  const restackRef     = useRef<() => void>(() => {});
  const expandedRef    = useRef(expanded);
  expandedRef.current = expanded;
  const onToggleExpandRef = useRef(onToggleExpand);
  onToggleExpandRef.current = onToggleExpand;

  // Stores the inner (animated) element of each regular-card marker, keyed by card.id.
  // Mapbox owns translate() on the wrapper; we animate scale on inner only.
  const markerInnerRef = useRef<Map<string, HTMLElement>>(new Map());

  // Keep callback ref current without adding it to the main effect's deps
  const onPinTapRef = useRef(onPinTap);
  onPinTapRef.current = onPinTap;

  const hasToken = !!process.env.NEXT_PUBLIC_MAPBOX_TOKEN;

  // Phone speed (5 Oct 2026): on a phone the day's stops come first, so the
  // map waits until the list has painted and the main thread is idle. Mapbox's
  // download and WebGL start otherwise compete with the first tap on a new day.
  // Desktop starts at once, because the map sits beside the list there.
  const [mapGo, setMapGo] = useState(false);
  useEffect(() => {
    const go = () => setMapGo(true);
    if (mapGoNow(typeof window === "undefined" ? undefined : window)) { go(); return; }
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(go, { timeout: 700 });
      return () => w.cancelIdleCallback?.(id);
    }
    const t = setTimeout(go, 250);
    return () => clearTimeout(t);
  }, []);

  // ── Pulse animation ────────────────────────────────────────────
  useEffect(() => {
    if (!pulsedCardId) return;
    const inner = markerInnerRef.current.get(pulsedCardId);
    if (!inner) return;

    inner.style.transition = "transform 200ms cubic-bezier(0.34, 1.56, 0.64, 1)";
    inner.style.transform  = "scale(1.45)";
    const t = setTimeout(() => {
      inner.style.transition = "transform 300ms ease";
      inner.style.transform  = "";
    }, 220);
    return () => {
      clearTimeout(t);
      // Reset scale in case cleanup fires mid-animation
      inner.style.transition = "transform 150ms ease";
      inner.style.transform  = "";
    };
  }, [pulsedCardId]);

  // ── Full screen ────────────────────────────────────────────────
  useEffect(() => {
    const map = mapInstanceRef.current as { resize: () => void } | null;
    if (!map) return;
    const t = setTimeout(() => { if (mapInstanceRef.current !== map) return; map.resize(); restackRef.current(); }, 30);
    return () => clearTimeout(t);
  }, [expanded]);

  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onToggleExpandRef.current?.(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expanded]);

  // ── Fly to a card (a tap on its row in the docked list) ────────
  useEffect(() => {
    if (!focus) return;
    const map = mapInstanceRef.current as {
      easeTo: (o: unknown) => void;
      getBounds: () => { contains: (c: [number, number]) => boolean };
      once: (ev: string, fn: () => void) => void;
    } | null;
    const pin = pinsRef.current.find((it) => it.cardId === focus.cardId);
    if (!map || !pin) return;
    // A pin you can already see stays put and jumps once — moving the map
    // would throw away the other pins around it (Brennan, Sep 2026). Only an
    // off-screen pin brings the map over, at the zoom it is at.
    const jump = () => {
      const inner = markerInnerRef.current.get(pin.cardId) ?? (pin.wrapper.firstElementChild as HTMLElement | null);
      if (!inner) return;
      inner.style.transition = "transform 200ms cubic-bezier(0.34, 1.56, 0.64, 1)";
      inner.style.transform = "scale(1.45)";
      setTimeout(() => { inner.style.transition = "transform 300ms ease"; inner.style.transform = ""; }, 260);
    };
    if (map.getBounds().contains([pin.lng, pin.lat])) { jump(); return; }
    map.once("moveend", jump);
    map.easeTo({ center: [pin.lng, pin.lat], duration: 500 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus]);

  // The dock: one card's worth, or most of the screen. A tap on the handle
  // or a flick up/down switches.
  const [dockOpen, setDockOpen] = useState(false);
  const dockTouchY = useRef<number | null>(null);

  // What the map can actually SHOW, as fitBounds padding.
  //
  // On a phone the dock is not beside the map, it is on top of it: 176px of
  // the day's list closed, 72dvh open, covering the bottom of the canvas. Even
  // padding therefore fits pins into a band that is partly hidden, which is
  // how tapping a two-pin stack could leave one of the two off screen.
  //
  // Desktop has no dock and keeps the even 90.
  const dockPresentRef = useRef(!!dock);
  dockPresentRef.current = !!dock;
  const dockOpenRef = useRef(dockOpen);
  dockOpenRef.current = dockOpen;
  const fitPadding = useCallback((): number | { top: number; right: number; bottom: number; left: number } => {
    if (typeof window === "undefined" || window.innerWidth >= 768 || !dockPresentRef.current) return 90;
    const dockHeight = dockOpenRef.current ? Math.round(window.innerHeight * 0.72) : 176;
    // 24px so the lowest pin clears the dock's edge rather than kissing it.
    return { top: 72, right: 44, bottom: dockHeight + 24, left: 44 };
  }, []);
  const dockListRef = useRef<HTMLDivElement>(null);
  // A flick anywhere on the dock moves it: up opens, down closes — but a
  // downward flick while the list is scrolled is a scroll, not a close.
  const dockTouchStart = (e: React.TouchEvent) => { dockTouchY.current = e.touches[0].clientY; };
  const dockTouchEnd = (e: React.TouchEvent) => {
    const y0 = dockTouchY.current; dockTouchY.current = null;
    if (y0 == null) return;
    const dy = e.changedTouches[0].clientY - y0;
    const atTop = (dockListRef.current?.scrollTop ?? 0) <= 0;
    if (dy < -24) setDockOpen(true);
    else if (dy > 24 && atTop) setDockOpen(false);
  };
  useEffect(() => { if (!expanded) setDockOpen(false); }, [expanded]);

  const coverRef = useRef<HTMLElement | null>(null);
  // ── The map itself ─────────────────────────────────────────────
  // One map for every day (21 Dec 2026, lib/map/keptMap): the day before
  // leaves it parked and this day picks it up in the same frame.
  const attach = useCallback((kept: KeptMap) => {
    mapRef.current!.appendChild(kept.el);
    keptRef.current = kept;
    mapInstanceRef.current = kept.map;
    // Where this map draws a place, so a planned card's pin starts there (lib/fx/pinDrop).
    setMapProjector(kept.map, mapboxProjector(kept.map));
    setReady(true);
  }, []);

  useBeforePaint(() => {
    if (!hasToken || !mapRef.current) return;
    const kept = takeParked();
    // The journey map's picture, if that is where we came from (dropped if the day's own map is still here).
    coverRef.current = coverDayBox(mapRef.current);
    if (kept) { coverRef.current?.remove(); coverRef.current = null; attach(kept); kept.map.resize(); }
    return () => {
      const mine = keptRef.current;
      if (!mine) return;
      clearMapProjector(mine.map);
      keptRef.current = null;
      mapInstanceRef.current = null;
      parkMap(mine);
    };
  }, [hasToken, attach]);

  useEffect(() => {
    if (!mapGo || !hasToken || keptRef.current) return;
    // `cancelled` prevents a stale .then() callback (e.g. from a cleanup that
    // fired while the dynamic import was still in-flight) from creating a
    // map for a day that has gone — same pattern as FullMapClient.
    let cancelled = false;
    import("mapbox-gl").then((mapboxgl) => {
      if (cancelled || !mapRef.current || keptRef.current) return;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const mb = mapboxgl.default as any;
      mb.accessToken = process.env.NEXT_PUBLIC_MAPBOX_TOKEN!;

      const el = document.createElement("div");
      el.style.cssText = "position:absolute;inset:0;";
      mapRef.current.appendChild(el);
      const map = new mb.Map({
        container: el,
        style: "mapbox://styles/mapbox/streets-v12",
        // Flat, no fog (29 Sep 2026: "zoom is choppy"). Mapbox 3 draws this
        // style as a globe with fog, and every HTML pin then re-checks its
        // fog opacity as the map moves. A city map looks the same flat.
        projection: "mercator",
        center: [centerLng, centerLat],
        zoom: startZoom,
        attributionControl: false,
        logoPosition: "bottom-right",
        // The still laid over a day change is copied from this canvas.
        preserveDrawingBuffer: true,
      });
      const kept: KeptMap = { map, mb, el, markers: [] };
      pinsWaitForIcons(el);
      attach(kept);
      openDayMap(kept, coverRef.current);
      coverRef.current = null;

      map.addControl(new mb.AttributionControl({ compact: true }), "bottom-right");

      map.on("style.load", () => { try { map.setFog(null); } catch { /* older styles have none */ } });
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapGo]);

  // ── The day's pins and frame ───────────────────────────────────
  // Everything a pin or the frame is drawn from. A new time, or the server
  // confirming what is already here, changes none of it and leaves the map alone.
  const drawnFrom = useMemo(() => JSON.stringify([
    cards.map((c) => {
      const d = c.details as { recommended_by?: unknown; mode?: unknown; from?: { lat?: unknown; lng?: unknown } } | null;
      return [c.id, c.status, c.place?.lat, c.place?.lng, c.place?.type, iconSubType(c), !!d?.recommended_by, isTravelLeg(c), d?.mode, d?.from?.lat, d?.from?.lng];
    }),
    legStarts(legLines(cards)),
    accommodationCard ? [accommodationCard.id, accommodationCard.place?.lat, accommodationCard.place?.lng] : null,
  ]), [cards, accommodationCard]);
  const framedRef = useRef("");

  useBeforePaint(() => {
    const kept = keptRef.current;
    if (!ready || !kept) return;
    const { map, mb } = kept;

    // Resolve lat/lng from the linked place
    type Resolved = { card: Card; lat: number; lng: number };
    // Travel legs keep their dashed line but lose their pins (Brennan, 12 Nov 2026):
    // the stations and car parks piled up with the villa and the day's stops.
    const mappable: Resolved[] = cards
      .filter((c) => c.status !== "cut" && !isTravelLeg(c))
      .flatMap((c) => {
        const p = c.place;
        if (p != null && p.lat != null && p.lng != null) {
          return [{ card: c, lat: p.lat, lng: p.lng }];
        }
        return [];
      });

    // Travel legs over about an hour (7 Oct 2026, mock d13): a soft dashed
    // line from where the leg starts to its pin. The end keeps its numbered
    // pin; the start is a small dot, the mode a small disc at the middle.
    const legs = legLines(cards);

    // Stations in the frame too, so you see where you arrive (12 Nov 2026).
    const stationCoords: [number, number][] = [];
    markerInnerRef.current.clear();
    pinsRef.current = [];

    // The pins of the day before go once their picture is taken, below.
    const before = kept.markers;
    const markers: KeptMap["markers"] = [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const put = (o: any, at: [number, number]) => { const m = new mb.Marker(o).setLngLat(at).addTo(map); markers.push(m); return m; };

    // A tap on a pile: always in, centred on it (lib/map/stackGroups
    // pileZoom). Fitting it into the padding alone could zoom OUT (3 Oct 2026).
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const zoomToPile = (b: any) => {
      const cam = map.cameraForBounds(b, { padding: fitPadding(), maxZoom: 17 }) as { zoom?: number } | undefined;
      map.easeTo({ center: b.getCenter(), zoom: pileZoom(map.getZoom(), cam?.zoom), duration: 600 });
    };

    mappable.forEach(({ card, lat, lng }, i) => {
      const cardDetails = card.details as Record<string, unknown> | null;
      const { wrapper, inner } = makeMaterialPinElement(
        card.place!.type, iconSubType(card), card.status, !!(cardDetails?.recommended_by), "#1A1A2E",
      );

      // Store inner element so the pulse effect can animate it
      markerInnerRef.current.set(card.id, inner);

      // The day number — an 18px disc with an 11px numeral in the app's
      // ink, ringed like the numeral in the card's rail. (It was 14px with
      // an 8px numeral: "the size of a full stop" — Brennan, Sep 2026.)
      wrapper.style.overflow = "visible";
      const badge = document.createElement("span");
      badge.style.cssText =
        "position:absolute;top:-7px;right:-8px;" +
        "min-width:18px;height:18px;border-radius:9px;" +
        "background:white;border:1.5px solid rgba(26,26,46,0.35);" +
        "font-family:'DM Sans',Inter,system-ui,sans-serif;font-size:11px;font-weight:700;" +
        "color:#1A1A2E;display:flex;align-items:center;justify-content:center;" +
        "padding:0 4px;line-height:1;pointer-events:none;z-index:1;white-space:nowrap;";
      badge.textContent = String(i + 1);
      wrapper.appendChild(badge);

      // Home base, and also a stop today: the star joins the number rather
      // than standing as a second pin on the same coordinates.
      if (accommodationCard && card.id === accommodationCard.id) {
        const homeStar = document.createElement("div");
        homeStar.style.cssText =
          "position:absolute;bottom:-3px;right:-3px;" +
          "width:13px;height:13px;border-radius:50%;background:white;" +
          "display:flex;align-items:center;justify-content:center;" +
          "box-shadow:0 1px 2px rgba(0,0,0,0.25);" +
          "font-size:8px;line-height:1;color:#F5A623;pointer-events:none;z-index:2;";
        homeStar.textContent = "★";
        wrapper.appendChild(homeStar);
      }

      const item: PinItem = { cardId: card.id, index: i, lng, lat, wrapper, badge, group: null };
      pinsRef.current.push(item);

      // Tap: a plain pin opens its card. A pin standing for several zooms
      // in until they come apart (the host may also expand the map; the
      // day view no longer does, 29 Sep 2026).
      inner.style.cursor = "pointer";
      inner.addEventListener("click", () => {
        if (item.group) {
          const b = item.group.reduce(
            (acc, g) => acc.extend([g.lng, g.lat]),
            new mb.LngLatBounds([item.lng, item.lat], [item.lng, item.lat]),
          );
          if (!expandedRef.current && window.innerWidth < 768) onToggleExpandRef.current?.();
          // 60ms lets the expand commit first, so the dock is the height
          // fitPadding is about to assume.
          setTimeout(() => zoomToPile(b), 60);
          return;
        }
        onPinTapRef.current?.(card.id);
      });

      put({ element: wrapper, anchor: "center" }, [lng, lat]);
    });

    // ── Stacking ─────────────────────────────────────────────────
    // Pins that would sit on each other at this zoom become one pin
    // drawn exactly where they are, its badge listing every number it
    // stands for ("2 · 3", or "2 – 4" for a run). Recomputed after every
    // move, so a zoom in pulls them apart again. Positions are never
    // nudged: a pin is always where its place is.
    const restack = () => {
      const items = pinsRef.current;
      items.forEach((it) => { it.wrapper.style.display = ""; it.badge.textContent = it.index < 0 ? "★" : String(it.index + 1); it.group = null; });
      const pinPx = (items.find((it) => it.index >= 0) ?? items[0])?.wrapper.getBoundingClientRect().width || PIN_FALLBACK_PX;
      const pts = items.map((it) => ({ it, p: map.project([it.lng, it.lat]) as { x: number; y: number } }));
      // Any overlap, chained (lib/map/stackGroups), so a tap on a pile always zooms.
      for (const g of stackGroups(pts.map((x) => x.p), pinPx * STACK_FACTOR)) {
        if (g.length < 2) continue;
        const members = g.map((k) => pts[k].it).sort((x, y) => (x.index < 0 ? 1e9 : x.index) - (y.index < 0 ? 1e9 : y.index));
        const nums = members.filter((m) => m.index >= 0).map((m) => m.index + 1);
        const hasHotel = members.some((m) => m.index < 0);
        const run = nums.every((n, k) => k === 0 || n === nums[k - 1] + 1);
        const head = members[0];
        const numLabel = nums.length >= 3 && run ? `${nums[0]} – ${nums[nums.length - 1]}` : nums.join(" · ");
        head.badge.textContent = hasHotel ? (numLabel ? `${numLabel} · ★` : "★") : numLabel;
        head.badge.style.color = "#1A1A2E";
        head.group = members;
        members.slice(1).forEach((m) => { m.wrapper.style.display = "none"; });
      }
    };
    restackRef.current = restack;
    map.on("moveend", restack);

    // Accommodation hotel pin — matches main map hotel style, same size as regular pins, gold ★ badge
    let accomCoord: [number, number] | null = null;
    // Only when the hotel is NOT one of today's numbered stops. On check-in
    // and check-out days it is, and the star is already on that pin.
    const accomIsNumbered = !!accommodationCard
      && cards.some((c) => c.id === accommodationCard.id);
    if (accommodationCard && !accomIsNumbered) {
      const ac = accommodationCard;
      const acLat = ac.place?.lat ?? (ac.details as Record<string, unknown>)?.lat as number | undefined;
      const acLng = ac.place?.lng ?? (ac.details as Record<string, unknown>)?.lng as number | undefined;
      if (acLat != null && acLng != null) {
        accomCoord = [acLng, acLat];

        // Wrapper/inner split: Mapbox owns translate() on wrapper, scale lives on inner
        const acWrapper = document.createElement("div");
        acWrapper.style.cssText = "position:relative;width:32px;height:32px;";

        const acInner = document.createElement("div");
        acInner.style.cssText =
          "width:32px;height:32px;" +
          "border-radius:50%;" +
          "background:#1A1A2E;" +          // uniform ink color for agenda mini-map
          "border:2px solid white;" +
          "display:flex;align-items:center;justify-content:center;" +
          "box-shadow:0 2px 4px rgba(0,0,0,0.25);" +
          "transition:transform 150ms ease;" +
          "transform-origin:50% 50%;";

        // Hotel icon — matches MATERIAL_ICONS.hotel = "hotel"
        const acIcon = document.createElement("span");
        acIcon.className = "material-symbols-outlined";
        acIcon.style.cssText =
          "color:white;" +
          "font-size:16px;" +
          "line-height:1;" +
          "display:block;" +
          "user-select:none;" +
          "font-variation-settings:'FILL' 1,'wght' 400,'GRAD' 0,'opsz' 20;";
        acIcon.textContent = "hotel";

        acInner.appendChild(acIcon);
        acWrapper.appendChild(acInner);

        // The hotel pin opens its card too — every pin on this map is tappable
        acInner.style.cursor = "pointer";
        const hotelItem: PinItem = { cardId: ac.id, index: -1, lng: acLng, lat: acLat, wrapper: acWrapper, badge: null as unknown as HTMLElement, group: null };
        acInner.addEventListener("click", () => {
          if (hotelItem.group) {
            const b = hotelItem.group.reduce(
              (acc, g) => acc.extend([g.lng, g.lat]),
              new mb.LngLatBounds([hotelItem.lng, hotelItem.lat], [hotelItem.lng, hotelItem.lat]),
            );
            if (!expandedRef.current && window.innerWidth < 768) onToggleExpandRef.current?.();
            // 60ms lets the expand commit first, so the dock is the height
          // fitPadding is about to assume.
          setTimeout(() => zoomToPile(b), 60);
            return;
          }
          onPinTapRef.current?.(ac.id);
        });

        // Gold ★ badge — top-right corner, ~40% of pin size
        const starBadge = document.createElement("div");
        starBadge.style.cssText =
          "position:absolute;top:-3px;right:-3px;" +
          "width:13px;height:13px;" +
          "border-radius:50%;" +
          "background:white;" +
          "display:flex;align-items:center;justify-content:center;" +
          "box-shadow:0 1px 2px rgba(0,0,0,0.25);" +
          "font-size:8px;line-height:1;" +
          "color:#F5A623;" +
          "pointer-events:none;";
        starBadge.textContent = "★";
        acWrapper.appendChild(starBadge);

        hotelItem.badge = starBadge;
        pinsRef.current.push(hotelItem);
        const accomMarker = put({ element: acWrapper, anchor: "center" }, accomCoord);

        // Raise z-index so accommodation pin renders above regular card pins
        accomMarker.getElement().style.zIndex = "";
      }
    }

    // ── Travel legs ──────────────────────────────────────────────
    // Thin, low-opacity, dashed, in the transit pins' own colour (his
    // tweak 3: "soft and quiet"). Drawn by lib/map/legLayer, shared with
    // the journey Map (7 Oct 2026).
    // Stations as small grey markers, no number, no line (Brennan, 12 Nov 2026: "without them
    // it's hard to get a sense of where we need to go"). Both ends of every train, bus or ferry leg.
    {
      const seen = new Set<string>();
      stationCoords.length = 0;
      for (const c of cards) {
        if (!isTravelLeg(c)) continue;
        const mode = (c.details as { mode?: string } | null)?.mode;
        if (mode !== "train" && mode !== "bus" && mode !== "ferry") continue;
        const from = (c.details as { from?: { lat?: number; lng?: number } } | null)?.from;
        const ends: [number, number][] = [];
        if (c.place?.lat != null && c.place?.lng != null) ends.push([c.place.lng, c.place.lat]);
        if (typeof from?.lat === "number" && typeof from?.lng === "number") ends.push([from.lng, from.lat]);
        for (const [lng, lat] of ends) {
          const k = lng.toFixed(3) + "," + lat.toFixed(3);
          if (seen.has(k)) continue;
          seen.add(k);
          const el = document.createElement("div");
          el.setAttribute("data-station-pin", "1");
          el.style.cssText = "width:20px;height:20px;border-radius:50%;background:#fff;box-shadow:0 0 0 1px rgba(26,26,46,0.25),0 1px 2px rgba(0,0,0,0.12);display:flex;align-items:center;justify-content:center;pointer-events:none;";
          const ic = document.createElement("span");
          ic.className = "material-symbols-outlined";
          ic.textContent = mode === "ferry" ? "directions_boat" : mode === "bus" ? "directions_bus" : "train";
          ic.style.cssText = "font-size:13px;color:rgba(26,26,46,0.55);";
          el.appendChild(ic);
          stationCoords.push([lng, lat]);
          // On top of a pin it sits ON the pin, small, like the approved mock (12 Nov 2026).
          put({ element: el }, [lng, lat]);
        }
      }
    }
    // No dashed travel lines on the day map either (Brennan, 12 Nov 2026: "distracting").
    // The legs still set where the map looks when the day stays near the villa.

    // A day trip frames where you spend the day, not the drive there (12 Nov 2026):
    // when every stop is over 15 km from the stay, the stay and the route stay out
    // of the first frame; pinch out to see the route.
    const placeCoords = mappable.map(({ lng, lat }) => [lng, lat] as [number, number]);
    const awayKm = accomCoord && placeCoords.length > 1 ? Math.min(...placeCoords.map(([x, y]) => Math.hypot((x - accomCoord[0]) * 80, (y - accomCoord[1]) * 111))) : 0;
    const allCoords: [number, number][] = awayKm > 15 ? [...placeCoords, ...stationCoords] : [
      ...placeCoords,
      ...(accomCoord ? [accomCoord] : []),
      ...legStarts(legs),
    ];

    const frame = JSON.stringify(allCoords);
    const moves = framedRef.current !== frame;
    framedRef.current = frame;
    // The first day opened has nothing worth holding on to.
    if (moves && kept.framed) holdPicture(kept);
    kept.framed = true;
    before.forEach((m) => m.remove());
    kept.markers = markers;

    if (!moves) {
      restack();
    } else if (allCoords.length > 1) {
      const bounds = allCoords.reduce(
        (b, coord) => b.extend(coord),
        new mb.LngLatBounds(allCoords[0], allCoords[0]),
      );
      // Framed on the day's pins at once, no glide on a day change (6 Oct 2026).
      map.fitBounds(bounds, { padding: 50, maxZoom: 14, animate: false }); // 14 (30 Sep 2026): 15 read as "too close"
    } else if (allCoords.length === 1) {
      // A single stop still deserves the zoom — late-trip days often have
      // one pin and no accommodation span, which used to leave the map
      // sitting at the trip-wide default.
      map.jumpTo({ center: allCoords[0], zoom: 14 });
    } else {
      map.jumpTo({ center: [centerLng, centerLat], zoom: startZoom });
    }
    revealMap(kept);


    requestAnimationFrame(() => { if (mapInstanceRef.current !== map) return; map.resize(); restack(); }); // left already: the map is gone

    const markerInner = markerInnerRef.current;
    return () => {
      map.off("moveend", restack);
      markerInner.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawnFrom, ready]);

  if (!hasToken) {
    return (
      <div className="h-12 bg-gray-50 border-b border-gray-100 flex items-center px-4">
        <span className="text-xs text-gray-400">Map · Add NEXT_PUBLIC_MAPBOX_TOKEN to enable</span>
      </div>
    );
  }

  return (
    <div
      className={
        expanded
          ? "fixed inset-0 z-[55] bg-white"
          // flex-shrink-0: the map is a flex item in the day column, and h-48 is
          // only a BASIS — without this it shrinks as the list below it grows, so
          // scrolling to the bottom of a day squeezed the map instead of scrolling
          // the list (Brennan, Sep 2026: "it pushes the map up").
          // Phone: a rounded card on the list's 16px margins, not a full-width band
          // between two rules (Brennan, 15 Nov 2026: the strip, map and list
          // "don't seem to flow into each other").
          : "relative bg-[#F3F4F6] h-48 min-h-[12rem] flex-shrink-0 overflow-hidden mx-4 mt-1 rounded-2xl md:mx-0 md:mt-0 md:h-[620px] md:border md:border-[rgba(26,26,46,0.12)]"
      }
    >
      <div ref={mapRef} className="absolute inset-0" />
      {expanded && dock && (
        // The day, docked. Map and list move each other: a pin tap scrolls
        // the list to its card, a card tap flies the map to its pin.
        <div
          className="md:hidden absolute left-0 right-0 bottom-0 z-10 bg-white rounded-t-2xl flex flex-col"
          style={{ height: dockOpen ? "72dvh" : 176, boxShadow: "0 -6px 24px rgba(0,0,0,0.12)", transition: "height 260ms cubic-bezier(0.32,0.72,0,1)", paddingBottom: "env(safe-area-inset-bottom)" }}
          onTouchStart={dockTouchStart}
          onTouchEnd={dockTouchEnd}
        >
          {/* A 44px handle you can actually hit; the flick works anywhere on
              the sheet too (Brennan, Sep 2026: "a challenge to expand and
              close this"). */}
          <button
            type="button"
            onClick={() => setDockOpen((v) => !v)}
            aria-label={dockOpen ? "Show less of the day" : "Show the whole day"}
            className="flex-shrink-0 w-full h-11 flex items-center justify-center touch-none"
          >
            <span className="w-10 h-1 rounded-full" style={{ background: "rgba(26,26,46,0.28)" }} />
          </button>
          <div ref={dockListRef} className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4">{dock}</div>
        </div>
      )}
      {!expanded && corner}
      {mapHref && !expanded && (
        // Phone only. One disc, top-right, the map glyph: it opens the journey
        // Map screen (Brennan, 24 Sep 2026: "take out the expand arrows and
        // replace that with the map icon"). The full-screen day map is still
        // reached by tapping a stacked pin; the disc below collapses it.
        <Link
          href={mapHref}
          aria-label="Open the journey map"
          className="md:hidden absolute right-3 z-10 w-9 h-9 rounded-full bg-white flex items-center justify-center active:opacity-70"
          style={{ top: 12, boxShadow: "0 1px 4px rgba(0,0,0,0.2)", color: "#1A1A2E" }}
        >
          {/* 44px (7 Oct 2026, phone harness): 4px out, inside the 12px to the map's edges. */}
          <span aria-hidden="true" data-testid="map-disc-target" className="absolute -inset-1" />
          <MapTrifold size={17} weight="light" color="#1A1A2E" />
        </Link>
      )}
      {onToggleExpand && expanded && (
        // Phone only: the collapse control while the day map fills the screen.
        <button
          type="button"
          onClick={onToggleExpand}
          aria-label="Back to the day"
          className="md:hidden absolute right-3 z-10 w-9 h-9 rounded-full bg-white flex items-center justify-center active:opacity-70"
          style={{ top: expanded ? "max(12px, env(safe-area-inset-top))" : 12, boxShadow: "0 1px 4px rgba(0,0,0,0.2)", color: "#1A1A2E" }}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="4 14 10 14 10 20" /><polyline points="20 10 14 10 14 4" /><line x1="14" y1="10" x2="21" y2="3" /><line x1="3" y1="21" x2="10" y2="14" /></svg>
        </button>
      )}
    </div>
  );
}
