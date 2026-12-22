"use client";
// The world map's one-time animations, played over the map (9 Dec 2026). The drawing is
// worldFxEngine.js, when each plays is lib/world/milestones.ts; this places them on the real globe.
//
// - One per open, the biggest first, the first time it is true; the very first open plays the
//   opening. What has played is kept per person in this browser (roam:worldFx:<user id>).
// - It looks again when the map's places change, so adding a first wishlist place plays at once.
// - A scene about one place turns the globe to it first, then lands on the real pin.
// - A tap anywhere fades it out; the canvas never takes the tap, so the map still works.
// - Nothing plays when the phone asks for reduced motion (it is still counted as seen).
// - ?worldfx=<kind> plays that kind now, with whatever the map has, for checking; ?worldfx=off plays none.
import { useEffect, useMemo, useRef } from "react";
import { createClient } from "@/lib/supabase/client";
import { kmBetween } from "@/lib/world/pins";
import { globeRadius } from "@/lib/world/globe";
import { fxPlaces, milestones, pickMilestone, readSeen, type FxPlace, type Milestone, type MilestoneKind } from "@/lib/world/milestones";
import { createWorldFx, WORLD_FX_KINDS } from "./worldFxEngine";
import type { Trip } from "@/types/database";
import type { BeenWithPlace, WishWithPlace } from "./WorldMap";

type MapT = import("mapbox-gl").Map;
type Pt = [number, number, ...unknown[]];
const PIN: Record<FxPlace["kind"], { fill: string; icon: string }> = {
  been: { fill: "#1D9E75", icon: "tick" }, booked: { fill: "#1A1A2E", icon: "plane" }, wish: { fill: "#7C83D6", icon: "heart" },
};

interface Props {
  map: MapT | null;
  ready: boolean;
  trips: Trip[];
  wishlist: WishWithPlace[];
  been: BeenWithPlace[];
  home: { lat: number | null; lng: number | null } | null;
  userId: string | null;
  /** The wall map (a phone held sideways): the scenes are drawn for a globe, so they wait for one. */
  flat?: boolean;
}

/** Is a place on the side of the globe facing us (with a margin, so it is not on the rim)? */
function facing(map: MapT, lng: number, lat: number): boolean {
  const c = map.getCenter();
  return kmBetween(c.lat, c.lng, lat, lng) < 8500;
}
function globeOf(map: MapT) {
  const c = map.project(map.getCenter());
  return { cx: c.x, cy: c.y, r: globeRadius(map.getZoom()) };
}
/** A line of latitude as the map draws it, left to right, front side only. */
function latLine(map: MapT, lat: number): Pt[] {
  const c = map.getCenter().lng, out: Pt[] = [];
  for (let d = -85; d <= 85; d += 5) {
    const lng = c + d;
    if (!facing(map, lng, lat)) continue;
    const p = map.project([lng, lat]);
    out.push([p.x, p.y]);
  }
  return out.sort((a, b) => a[0] - b[0]);
}
const coords = (lat: number, lng: number) => `${Math.abs(lat).toFixed(1)}° ${lat >= 0 ? "N" : "S"}   ${Math.abs(lng).toFixed(1)}° ${lng >= 0 ? "E" : "W"}`;

export default function WorldFx({ map, ready, trips, wishlist, been, home, userId, flat = false }: Props) {
  const cv = useRef<HTMLCanvasElement>(null);
  const fx = useRef<ReturnType<typeof createWorldFx> | null>(null);
  const playing = useRef(false);
  const today = new Date().toISOString().slice(0, 10);

  const places = useMemo(
    () => fxPlaces(trips, been.map((b) => ({ ...b, address: b.place?.address ?? null })), wishlist, home, today),
    [trips, been, wishlist, home, today],
  );
  // What the map holds, as a key: a change means look again.
  const signature = places.map((p) => p.key + p.kind).join("|");

  useEffect(() => {
    const el = cv.current;
    if (!el) return;
    const size = () => ({ width: window.innerWidth, height: el.parentElement?.clientHeight ?? window.innerHeight, dpr: window.devicePixelRatio });
    fx.current = createWorldFx(el, size());
    const onResize = () => fx.current?.resize(size());
    window.addEventListener("resize", onResize);
    // A tap fades it out (the canvas itself never takes the tap).
    const onTap = () => { if (playing.current) fx.current?.skip(); };
    window.addEventListener("pointerdown", onTap, true);
    return () => { window.removeEventListener("resize", onResize); window.removeEventListener("pointerdown", onTap, true); fx.current?.stop(); };
  }, []);

  useEffect(() => {
    if (flat) { if (playing.current) fx.current?.skip(); return; }
    if (!ready || !map || playing.current) return;
    const forced = new URLSearchParams(window.location.search).get("worldfx") as MilestoneKind | null;
    if (forced === ("off" as MilestoneKind)) return; // ?worldfx=off: nothing plays (the phone check's card shots)
    const storeKey = `roam:worldFx:${userId ?? "guest"}`;
    const all = milestones(places, home, today, trips);
    let pick: Milestone | null;
    if (forced && WORLD_FX_KINDS.includes(forced)) {
      pick = all.find((m) => m.kind === forced) ?? stand(forced, places);
    } else {
      const { pick: p, seen } = pickMilestone(all, readSeen(localStorage.getItem(storeKey)));
      localStorage.setItem(storeKey, JSON.stringify(seen));
      pick = p;
      if (pick && window.matchMedia("(prefers-reduced-motion: reduce)").matches) pick = null;
    }
    if (!pick) return;
    const m = pick;
    playing.current = true;
    let gone = false, started = false;
    const timer = setTimeout(async () => {
      const place = m.key ? places.find((p) => p.key === m.key) ?? null : null;
      // A scene about one place: turn the globe to it first (a little below centre, where the scenes land).
      if (place) {
        await new Promise<void>((res) => {
          map.once("moveend", () => res());
          map.easeTo({ center: [place.lng, Math.min(75, place.lat + 12)], duration: 900 });
        });
      }
      const extra = await extraFor(m, place);
      if (gone) return;
      started = true;
      fx.current?.play(m.kind, stageFor(m, place, places, map, home, extra), () => { playing.current = false; });
    }, 700);
    return () => { gone = true; clearTimeout(timer); if (!started) playing.current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, map, signature, flat]);

  return <canvas ref={cv} aria-hidden="true" className="absolute inset-0 w-full h-full" style={{ pointerEvents: "none", zIndex: 40 }} />;
}

/** A forced kind with no real moment behind it: borrow the first place, for checking how it looks. */
function stand(kind: MilestoneKind, places: FxPlace[]): Milestone | null {
  const p = places.find((x) => x.kind !== "wish") ?? places[0];
  if (!p) return null;
  return { id: `force:${kind}`, kind, key: ["open", "year", "seven", "milestone"].includes(kind) ? null : p.key, text: p.name, n: 3, km: 10400, year: 2026, years: ["2019", "2026"], stamp: p.country ?? p.name, keys: places.filter((x) => x.kind !== "wish").map((x) => x.key) };
}

/** What a scene needs fetched: a cruise's ports. */
async function extraFor(m: Milestone, place: FxPlace | null): Promise<{ ports?: [number, number][] }> {
  if (m.kind !== "cruise" || !place?.tripId) return {};
  try {
    const { data } = await createClient().from("cards").select("position, day:days(date), place:places(lat, lng)").eq("trip_id", place.tripId);
    type Row = { position: number; day: { date: string } | null; place: { lat: number | null; lng: number | null } | null };
    const rows = ((data ?? []) as unknown as Row[]).filter((r) => r.place?.lat != null && r.place?.lng != null && r.day)
      .sort((a, b) => a.day!.date.localeCompare(b.day!.date) || a.position - b.position);
    const ports: [number, number][] = [];
    for (const r of rows) {
      const ll: [number, number] = [r.place!.lng!, r.place!.lat!];
      if (!ports.some((q) => kmBetween(q[1], q[0], ll[1], ll[0]) < 30)) ports.push(ll);
    }
    return { ports: ports.slice(0, 6) };
  } catch { return {}; }
}

/** The screen points a scene lands on, in CSS pixels. */
function stageFor(m: Milestone, place: FxPlace | null, places: FxPlace[], map: MapT, home: Props["home"], extra: { ports?: [number, number][] }) {
  const at = (lng: number, lat: number): Pt => { const p = map.project([lng, lat]); return [p.x, p.y]; };
  const look = place ? PIN[place.kind] : PIN.been;
  const year = m.year ?? (place?.when ? Number(place.when.slice(0, 4)) : new Date().getFullYear());
  const base = { text: m.text, globe: globeOf(map), fill: look.fill, icon: look.icon, n: m.n, km: m.km, year, years: m.years, prev: m.prev,
    name: place?.name ?? "", stamp: m.stamp ?? place?.country ?? place?.name ?? "" };
  const P = place ? at(place.lng, place.lat) : undefined;
  const byKey = new Map(places.map((p) => [p.key, p]));
  const front = (keys: string[]) => keys.map((k) => byKey.get(k)).filter((p): p is FxPlace => !!p && facing(map, p.lng, p.lat));
  switch (m.kind) {
    case "open":
      return { ...base, pts: front(m.keys ?? []).slice(-8).map((p) => [...at(p.lng, p.lat), p.when ? Number(p.when.slice(0, 4)) : 0, p.kind === "booked"]) };
    case "year":
      return { ...base, pts: front(m.keys ?? []).map((p) => at(p.lng, p.lat)) };
    case "country":
      return { ...base, P, coords: place ? coords(place.lat, place.lng) : "", stampTop: place?.name ?? "" };
    case "booked":
      return { ...base, P, dates: m.stamp ?? "" };
    case "far":
      return { ...base, P, home: home?.lat != null && home.lng != null && facing(map, home.lng, home.lat) ? at(home.lng, home.lat) : null };
    case "south":
      return { ...base, P, eq: latLine(map, 0) };
    case "arctic":
      return { ...base, P, arc: latLine(map, 66.56) };
    case "cruise": {
      const ll = extra.ports?.length ? extra.ports : place ? [[place.lng, place.lat] as [number, number]] : [];
      const pts = ll.filter(([lng, lat]) => facing(map, lng, lat)).map(([lng, lat]) => at(lng, lat));
      return { ...base, P, pts, text: `First cruise${pts.length > 1 ? ` · ${pts.length} ports` : ""}` };
    }
    case "together":
      return { ...base, P, people: Array.from({ length: Math.min(4, m.n ?? 2) }, (_, i) => ["", ["#E07A5F", "#1D9E75", "#7C83D6", "#F2B544"][i]]) };
    default:
      return { ...base, P };
  }
}
