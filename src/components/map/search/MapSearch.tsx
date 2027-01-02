"use client";

// ── The map's one search (23 Dec 2026) ────────────────────────────────────
// The search bar and Find places, folded together (Brennan: "remove the find
// places button … incorporate it into the search bar itself"). Nothing opens
// until you type; then your own places come first, then the search, then
// places by that name. Results are a list with a line that
// answers the question, and small pins; a tap shows which pin it is, and only
// Details opens it; + saves to the map, never to a day
// ("I don't even think it makes sense to put it on a day").
// One component in every shape, so turning the phone loses nothing: a sheet
// under the map upright, a panel on the left sideways, on an iPad and on a
// computer. An iPad held upright is a big phone, and so is the week's map when
// it is narrow. Always inside the map: hung off its side, over the week, the
// list "hovers outside of the map" and there was no way out of it.
// Mock: https://claude.ai/artifact/4f21rmmsWr8sURTmhKWh6c

import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Card, Day, Trip } from "@/types/database";
import { useToast } from "@/components/ui/Toast";
import { useTodayStr } from "@/components/day/TripDays";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { pastedSocialLink, shareHref, wantsPasteRow } from "@/lib/share/pasted";
import { findBases } from "@/lib/find/gaps";
import { findRequest } from "@/lib/find/request";
import { combineFind, type FindResult } from "@/lib/find/merge";
import { namedPlace } from "@/lib/find/ask";
import { distanceLine } from "@/lib/find/distance";
import { firstPlaceLine } from "@/lib/map/firstPlace";
import { savedCardForPlace } from "@/lib/map/savedPlace";
import { centreOffset, coverFrom, inView } from "@/lib/map/pulse";
import { ringAt } from "@/lib/map/ring";
import { makeMaterialPinElement } from "@/lib/mapPins";
import { queuedDelete } from "@/lib/offline/queuedWrite";
import { hasChildren } from "@/lib/plan/draftRows";
import { km } from "@/lib/plan/dayGroups";
import { dayChip, spansMonths } from "@/lib/dayChip";
import { searchCountries } from "@/lib/entry/countries";
import { predMain, predSecondary, type Prediction } from "@/lib/places/predictions";
import { readAsk, type Ask, type Spot } from "@/lib/search/ask";
import { greyLine, judge, type Row } from "@/lib/search/judge";
import { kindOf, type Hit } from "@/lib/search/hits";
import { called, dayCentre, dayTripText, stayOn, worthTheDrive } from "@/lib/search/where";
import { linkFor } from "@/lib/search/link";
import type { Box } from "@/lib/search/request";
import { LIST_PHOTOS } from "@/lib/places/photoSlides";
import { RowPhoto } from "./PlacePhoto";
import PlacePanel from "./PlacePanel";
import { saveHit } from "./saveHit";

export type SearchPhase = "idle" | "typing" | "results";
export interface MapSearchHandle { open: () => void; back: () => void }

/** sheet: phone or iPad upright (a card floating on an iPad's tall map was "gross"). side: phone sideways. left: iPad sideways, computer. */
type Shape = "sheet" | "side" | "left";
/** Narrower than this, the week's map puts the list under it instead of beside the pins. */
const WEEK_NARROW = 700;
const UPRIGHT = "(max-width: 767px), (max-width: 1100px) and (orientation: portrait)";
const SIDEWAYS = "(max-width: 767px) and (orientation: landscape)";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function useShape(host: "map" | "week", mapRef: { current: any }, ready: boolean): Shape {
  const [shape, setShape] = useState<Shape>(host === "week" ? "left" : "sheet");
  useEffect(() => {
    if (host === "week") {
      const el = mapRef.current?.getContainer?.() as HTMLElement | undefined;
      if (!el || typeof ResizeObserver === "undefined") return;
      const ro = new ResizeObserver(() => { if (el.clientWidth) setShape(el.clientWidth < WEEK_NARROW ? "sheet" : "left"); });
      ro.observe(el);
      return () => ro.disconnect();
    }
    const a = window.matchMedia(UPRIGHT), b = window.matchMedia(SIDEWAYS);
    const apply = () => setShape(b.matches ? "side" : a.matches ? "sheet" : "left");
    apply();
    a.addEventListener("change", apply); b.addEventListener("change", apply);
    return () => { a.removeEventListener("change", apply); b.removeEventListener("change", apply); };
  }, [host, mapRef, ready]);
  return shape;
}

interface Run {
  id: number;
  label: string;
  /** Google's words, or null when Find's own picks answer. */
  text: string | null;
  find?: "self_directed" | "event";
  ask: Ask;
  at: Spot;
  /** Distances are from here. */
  from: Spot;
  radius: number;
  box: Box | null;
}
type Shown = Hit & { photo?: string | null };
interface Answer { hits: Shown[]; key: string | null; done: boolean; reading?: boolean; failed?: string; partial?: boolean }

const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’‘]/g, "'").toLowerCase();
const FAR_KM = 60;
const NO_ASK: Ask = { text: "", facts: [], date: null, hour: null, strict: false, near: null, nearMe: false, stay: null, events: false, ideas: false, dayTrip: false };
const RESTING = "Search is resting until tomorrow.";
const FAILED = "Couldn’t search just now. Try again.";

/** Find's answer in the search's shape. Google's own "Rated 4.7" says nothing the grey line does not. */
const fromFind = (r: FindResult): Shown => ({
  placeId: r.placeId, name: r.name, title: r.title ?? null, kind: null, primary: null, types: r.types ?? [], lat: r.lat, lng: r.lng, address: r.address,
  rating: r.rating, reviews: r.reviews, blurb: null, hours: null, periods: null, website: null, maps: null, facts: {},
  why: /^(Rated|Well rated)/.test(r.why ?? "") ? undefined : r.why, source: r.source, photo: r.photo,
});

function Glyph({ d, size = 14, w = 2 }: { d: string; size?: number; w?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
}
const TICK = "M5 12.5l4.5 4.5L19 7.5";
const PLUS = "M12 5v14M5 12h14";
const LENS = "M11 4a7 7 0 1 1 0 14 7 7 0 0 1 0-14zM20.5 20.5L16 16";
const PIN = "M12 21s7-6.2 7-11.500A7 7 0 0 0 5 9.500C5 14.800 12 21 12 21zM12 7.500a2 2 0 1 1 0 4 2 2 0 0 1 0-4z";
const CROSS = "M18 6L6 18M6 6l12 12";
const NEXT = "M9 5l7 7-7 7";
const BOX = "bg-white rounded-2xl border overflow-hidden divide-y divide-[rgba(26,26,46,0.08)]";
const LINE = "w-full min-h-[46px] px-3.5 flex items-center gap-3 text-left text-[14px] text-[#1A1A2E] hover:bg-gray-50 active:bg-gray-100";
const EDGE = { borderColor: "rgba(26,26,46,0.10)" } as const;
const RING = { food: "#7C3AED", activity: "#0D9488", logistics: "#1A1A2E" } as const;

interface Props {
  trip: Trip;
  days: Day[];
  cards: Card[];
  host: "map" | "week";
  /** The day picked on the map, if one is. */
  activeDate?: string | null;
  hadPlaces: boolean;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  mapRef: { current: any };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  mbRef: { current: any };
  /** The map has loaded: a search made before then draws its pins now. */
  ready: boolean;
  className: string;
  /** A place picked by its name: the host's add-a-place sheet, as before. */
  onPickName: (placeId: string, sessionToken: string) => void;
  /** One of their own places, picked by name. */
  onPickOwn: (card: Card) => void;
  onSaved: (card: Card) => void;
  onRemoved: (cardId: string) => void;
  /** Where to stay: it reads the whole trip, its nights, party and prices. */
  onStays: () => void;
  onPhase?: (phase: SearchPhase) => void;
}

const MapSearch = forwardRef<MapSearchHandle, Props>(function MapSearch({
  trip, days, cards, host, activeDate = null, hadPlaces, mapRef, mbRef, ready, className, onPickName, onPickOwn, onSaved, onRemoved, onStays, onPhase,
}, ref) {
  const shape = useShape(host, mapRef, ready);
  const phone = host === "map" && shape !== "left";
  const today = useTodayStr() ?? trip.start_date;
  const { toast } = useToast();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [typing, setTyping] = useState(false);
  const [run, setRun] = useState<Run | null>(null);
  const [answers, setAnswers] = useState<Record<number, Answer>>({});
  /** The one shown on the map, and the one whose details are open. */
  const [pickId, setPickId] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [tall, setTall] = useState(false);
  const [moved, setMoved] = useState(false);
  const [names, setNames] = useState<Prediction[]>([]);
  const [locating, setLocating] = useState(false);
  /** Search result → the card saved from it here. */
  const [mine, setMine] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<Set<string>>(() => new Set());
  const root = useRef<HTMLDivElement>(null);
  const drop = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const keep = useRef(0);
  const token = useRef("");
  const nextId = useRef(1);
  const phase: SearchPhase = typing ? "typing" : run ? "results" : "idle";
  const phaseCb = useRef(onPhase); phaseCb.current = onPhase;
  useEffect(() => { phaseCb.current?.(phase); }, [phase]);

  // iPhone share by paste (5 Oct 2026): a row in the empty search.
  const [iphone, setIphone] = useState(false);
  useEffect(() => { setIphone(wantsPasteRow(navigator.userAgent)); }, []);
  const goShare = (text: string | null | undefined) => {
    const link = pastedSocialLink(text);
    if (link) router.push(shareHref(link.url));
    return !!link;
  };

  // ── what this trip is ──────────────────────────────────────
  const dates = useMemo(() => days.map((d) => d.date).filter(Boolean), [days]);
  const months = useMemo(() => spansMonths(dates), [dates]);
  const pinned = useMemo(() => cards.filter((c) => c.place?.lat != null && c.place?.lng != null), [cards]);
  const base = useMemo(() => (phase === "idle" ? null : findBases(cards, trip)[0] ?? null), [cards, trip, phase]);
  const kids = hasChildren(trip.party_ages, [], trip.party_size ?? 0, trip.start_date);
  const dayOf = (c: Card) => days.find((d) => d.id === c.day_id)?.date ?? null;
  const typed = run && q === run.label ? "" : q.trim();
  const own = useMemo(() => {
    if (typed.length < 2) return [];
    const seen = new Set<string>();
    return pinned.filter((c) => {
      const k = c.place_id ?? c.id;
      if (seen.has(k) || !plain(c.place!.title).includes(plain(typed))) return false;
      seen.add(k);
      return true;
    }).slice(0, 4);
  }, [typed, pinned]);

  // Places by that name, as you type. Names only: what is somewhere is the search's job.
  useEffect(() => {
    setNames([]);
    if (typed.length < 2 || !typing) return;
    let live = true;
    const t = setTimeout(async () => {
      const p = new URLSearchParams({ input: typed, sessiontoken: token.current, names: "1" });
      const at = mapRef.current?.getCenter?.() ?? (trip.destination_lat != null ? { lat: trip.destination_lat, lng: trip.destination_lng } : null);
      if (at) { p.set("lat", String(at.lat)); p.set("lng", String(at.lng)); }
      const countries = searchCountries(trip.destination, cards.map((x) => x.place?.address));
      if (countries.length) p.set("countries", countries.join("|"));
      const j = await fetch(`/api/places/autocomplete?${p}`).then((r) => r.json()).catch(() => null) as { predictions?: Prediction[] } | null;
      if (live) setNames((j?.predictions ?? []).slice(0, 5));
    }, 300);
    return () => { live = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typed, typing]);

  // ── searching ──────────────────────────────────────────────
  const put = (id: number, a: Partial<Answer>) => setAnswers((prev) => ({ ...prev, [id]: { ...(prev[id] ?? { hits: [], key: null, done: false }), ...a } }));
  const settlePage = () => {
    input.current?.blur();
    // The keyboard can leave a full-screen page scrolled (3 Oct 2026); the map is one.
    if (window.scrollY !== 0) window.scrollTo(0, 0);
  };
  const go = (r: Omit<Run, "id">) => {
    const id = nextId.current++;
    const next: Run = { ...r, id };
    setRun(next); setQ(r.label); setTyping(false); setPickId(null); setOpenId(null); setTall(false); setMoved(false);
    keep.current = 0;
    if (scroller.current) scroller.current.scrollTop = 0;
    settlePage();
    if (next.text === null) {
      if (!base) { put(id, { done: true }); return; }
      const got: { google?: FindResult[]; travellers?: FindResult[] } = {};
      let bad: string | undefined;
      for (const mode of ["google", "travellers"] as const) {
        void (async () => {
          const res = await fetch("/api/find", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(findRequest(trip.id, base, next.find!, mode)) }).catch(() => null);
          const j = res?.ok ? await res.json().catch(() => null) as { results?: FindResult[] } | null : null;
          if (!j?.results) bad = res?.status === 429 ? RESTING : FAILED;
          got[mode] = j?.results ?? [];
          const all = got.google !== undefined && got.travellers !== undefined;
          const hits = combineFind(got.travellers, got.google).map(fromFind);
          put(id, { hits, done: all, reading: !all && hits.length > 0, failed: all && !hits.length ? bad : undefined, partial: all && hits.length > 0 && !!bad });
        })();
      }
      return;
    }
    void (async () => {
      const res = await fetch("/api/search", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ q: next.text, lat: next.at.lat, lng: next.at.lng, radius: next.radius, box: next.box }) }).catch(() => null);
      const j = res?.ok ? await res.json().catch(() => null) as { key: string; hits: Hit[] } | null : null;
      if (!j?.hits) { put(id, { done: true, failed: res?.status === 429 ? RESTING : FAILED }); return; }
      const hits = next.box || next.radius > 15000 ? j.hits : j.hits.filter((h) => km(next.at, h) <= FAR_KM);
      put(id, { hits, key: j.key, done: true });
    })();
  };
  const home = (): Spot | null => (base ? { title: base.stayName ?? base.label, lat: base.lat, lng: base.lng }
    : trip.destination_lat != null && trip.destination_lng != null ? { title: (trip.destination ?? "").split(",")[0], lat: trip.destination_lat, lng: trip.destination_lng } : null);
  const goTyped = async () => {
    const words = q.trim();
    if (words.length < 2) return;
    if (run && words === run.label) { setTyping(false); settlePage(); return; }
    const when = activeDate ?? (dates.includes(today) ? today : null);
    const sleptAt = (d: string | null) => (d ? stayOn(d, cards, days) : null);
    const ask = readAsk(words, { dates, today, spots: pinned.map((c) => ({ title: c.place!.title, lat: c.place!.lat!, lng: c.place!.lng! })), stay: sleptAt(when) ?? (base?.stayName ? home() : null), hourNow: new Date().getHours() + new Date().getMinutes() / 60 });
    // "The hotel that makes most sense for our trip" is a question about the trip, not the map.
    if (ask.stay === "trip") { end(); onStays(); return; }
    // What is on, and what to do in general, are Find's to answer: tickets and dates, and what travellers say.
    if ((ask.events || ask.ideas) && base) { go({ label: words, text: null, find: ask.events ? "event" : "self_directed", ask: { ...NO_ASK, date: ask.date }, at: { title: base.label, lat: base.lat, lng: base.lng }, from: home()!, radius: 15000, box: null }); return; }
    let me: Spot | null = null;
    if (ask.nearMe && navigator.geolocation) {
      setLocating(true);
      me = await new Promise<Spot | null>((ok) => navigator.geolocation.getCurrentPosition((p) => ok({ title: "you", lat: p.coords.latitude, lng: p.coords.longitude }), () => ok(null), { timeout: 8000, maximumAge: 60000 }));
      setLocating(false);
    }
    // Zoomed in somewhere by hand, that is where they mean. Where the last search left the map is not.
    const map = mapRef.current;
    const c = map && (ask.nearMe || byHand.current) && map.getZoom() >= 10 ? map.getCenter() : null;
    if (ask.nearMe && !me) toast({ message: c ? "Your location is off, so this is around the map." : "Your location is off, so this is near where you’re staying." });
    const at = me ?? ask.near ?? (ask.date ? dayCentre(ask.date, cards, days) : null) ?? (c ? { title: "", lat: c.lat, lng: c.lng } : null) ?? (when ? dayCentre(when, cards, days) : null) ?? home();
    if (!at) { toast({ message: "Set where the journey is going in Settings first." }); return; }
    let from = me ?? ask.near ?? sleptAt(ask.date ?? when) ?? home() ?? at;
    // A day spent far from the bed is measured from that day's first stop.
    if (at.title && km(from, at) > 30) from = at;
    const text = ask.dayTrip ? dayTripText(trip.destination, base?.label) : ask.text;
    go({ label: words, text, ask, at, from, radius: ask.dayTrip || namedPlace(ask.text) ? 50000 : 15000, box: null });
  };

  const answer = run ? answers[run.id] : undefined;
  const { rows, head } = useMemo((): { rows: Row[]; head: string | null } => {
    if (!run || !answer) return { rows: [], head: null };
    // "65 km from the villa" says nothing about a gelato in Florence.
    const elsewhere = run.radius > 15000 && !run.box;
    // Nor does "8 km from Tuscany": the middle of a region is nowhere.
    const card = pinned.find((c) => c.place!.lat === run.from.lat && c.place!.lng === run.from.lng);
    const exact = run.from.title === "you" || !!card;
    const name = card?.place?.sub_type === "hotel" || card?.place?.sub_type === "accommodation" ? called(run.from.title) : run.from.title;
    const away = (h: Hit) => { const d = km(run.from, h); return !run.from.title || (elsewhere && d > 30) || !exact ? "" : distanceLine(run.from, h, name); };
    // Google leans towards a spot but only a little: near enough counts for more here, most of all round a place they named.
    const round = run.at.title === run.from.title;
    const far = (h: Hit) => (run.box || elsewhere ? 0 : km(run.at, h) * (round ? 1 : 0.5));
    if (run.text === null) return { head: null, rows: answer.hits.map((h) => ({ hit: h, why: h.why ?? "", miss: "", sub: greyLine(h, away(h)) })) };
    return judge(run.ask.dayTrip ? worthTheDrive(answer.hits, run.from) : answer.hits, run.ask, { kids: kids && !run.ask.stay, day: dates.includes(today) ? today : trip.start_date, away, far, q: `${run.label} ${run.text}` });
  }, [run, answer, kids, dates, today, trip.start_date, pinned]);
  const cardOf = useCallback((h: Hit): Card | null => (mine[h.placeId] ? cards.find((c) => c.id === mine[h.placeId]) ?? null : null) ?? savedCardForPlace(cards, h.placeId), [cards, mine]);
  const opened = rows.find((r) => r.hit.placeId === openId) ?? null;

  // ── the map ────────────────────────────────────────────────
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const pins = useRef<Map<string, { marker: any; wrapper: HTMLElement; inner: HTMLElement; face: string }>>(new Map());
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const homePin = useRef<any>(null);
  const openNow = useRef(false); openNow.current = opened !== null;
  const cover = () => {
    const map = mapRef.current;
    if (!map) return null;
    const box = map.getContainer().getBoundingClientRect() as DOMRect;
    const p = panel.current?.getBoundingClientRect() ?? null;
    // Where the sheet comes to rest, not where its slide has got to.
    const at = p && shape === "sheet" && !openNow.current ? { left: p.left, right: p.right, top: box.bottom - box.height / 2, bottom: box.bottom } : p;
    return { box, hidden: coverFrom(box, at) };
  };
  /** Slide a pin out from under the list; never zoom, and never move for one they can see. */
  const reveal = (lng: number, lat: number) => window.requestAnimationFrame(() => {
    const map = mapRef.current, c = cover();
    if (!map || !c) return;
    if (!inView(map.project([lng, lat]), c.box.width, c.box.height, { ...c.hidden, top: 56 }, 24)) map.easeTo({ center: [lng, lat], offset: centreOffset(c.hidden), duration: 600 });
  });
  const hitOf = (id: string) => rows.find((r) => r.hit.placeId === id)?.hit;
  /** Show which pin it is: it grows and rings, the map comes to it if it is hidden, and the list stays. */
  const pick = useRef<(id: string, fromMap?: boolean) => void>(() => undefined);
  pick.current = (id, fromMap = false) => {
    const h = hitOf(id);
    if (!h) return;
    setPickId(id); setOpenId((o) => (o ? id : null)); setTall(false); setTyping(false);
    reveal(h.lng, h.lat);
    ringAt(mbRef.current, mapRef.current, h.lng, h.lat, RING[kindOf(h).type], 1);
    if (fromMap) window.requestAnimationFrame(() => scroller.current?.querySelector(`[data-gid="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  };
  const openRow = (id: string) => {
    if (!openId && scroller.current) keep.current = scroller.current.scrollTop;
    setPickId(id); setOpenId(id); setTall(false); setTyping(false);
    const h = hitOf(id);
    if (h) reveal(h.lng, h.lat);
  };

  useEffect(() => {
    const map = mapRef.current, mb = mbRef.current, held = pins.current;
    if (!map || !mb) return;
    const seen = new Set<string>();
    for (const { hit: h } of rows) {
      const card = cardOf(h), planned = card?.day_id ? "in_itinerary" : "interested";
      const kind = card?.place ? { type: card.place.type, sub_type: card.place.sub_type } : kindOf(h);
      const face = [kind.type, kind.sub_type, planned].join();
      seen.add(h.placeId);
      if (held.get(h.placeId)?.face === face) continue;
      held.get(h.placeId)?.marker.remove();
      const { wrapper, inner } = makeMaterialPinElement(kind.type, kind.sub_type, planned, false);
      wrapper.dataset.result = "1";
      inner.title = h.title ?? h.name;
      inner.style.transition = "transform 150ms ease, scale 300ms cubic-bezier(.3,1.6,.5,1)";
      wrapper.addEventListener("click", (e) => { e.stopPropagation(); pick.current(h.placeId, true); });
      held.set(h.placeId, { marker: new mb.Marker({ element: wrapper, anchor: "center" }).setLngLat([h.lng, h.lat]).addTo(map), wrapper, inner, face });
    }
    held.forEach((p, id) => { if (!seen.has(id)) { p.marker.remove(); held.delete(id); } });
  }, [rows, cardOf, mapRef, mbRef, ready]);
  // Small until it is saved; the open one biggest.
  useEffect(() => {
    for (const { hit: h } of rows) {
      const p = pins.current.get(h.placeId);
      if (!p) continue;
      const on = h.placeId === (openId ?? pickId), has = busy.has(h.placeId) || !!cardOf(h);
      p.inner.style.setProperty("scale", on ? "1.4" : has ? "1" : "0.68");
      p.wrapper.style.zIndex = on ? "9" : has ? "6" : "4";
    }
  }, [rows, openId, pickId, busy, cardOf, ready]);
  // The place distances are measured from stays whole on the map; everything else of theirs is put away (globals.css).
  useEffect(() => {
    const map = mapRef.current, mb = mbRef.current;
    homePin.current?.remove(); homePin.current = null;
    const el = map?.getContainer?.() as HTMLElement | undefined;
    if (!run || !map || !mb) { el?.removeAttribute("data-search"); return; }
    el?.setAttribute("data-search", shape);
    const c = pinned.find((x) => x.place!.lat === run.from.lat && x.place!.lng === run.from.lng);
    if (!c) return;
    const { wrapper } = makeMaterialPinElement(c.place!.type, c.place!.sub_type, "in_itinerary", false);
    wrapper.dataset.result = "1"; wrapper.style.pointerEvents = "none"; wrapper.style.zIndex = "3";
    homePin.current = new mb.Marker({ element: wrapper, anchor: "center" }).setLngLat([run.from.lng, run.from.lat]).addTo(map);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run?.id, shape, ready]);
  useEffect(() => {
    const held = pins.current, map = mapRef;
    return () => { held.forEach((p) => p.marker.remove()); held.clear(); homePin.current?.remove(); map.current?.getContainer?.()?.removeAttribute("data-search"); };
  }, [mapRef]);

  // One glide to the results, when they first arrive; again only if the screen changes shape.
  const fitted = useRef("");
  const rest = useRef<{ lng: number; lat: number; zoom: number } | null>(null);
  useEffect(() => {
    const map = mapRef.current, mb = mbRef.current;
    if (!run || !rows.length || !map || !mb) return;
    const what = `${run.id}|${shape}`;
    if (fitted.current === what) return;
    const turned = fitted.current.startsWith(`${run.id}|`);
    fitted.current = what;
    // "Search here" keeps the map where they put it.
    if (run.box && !turned) { const c = map.getCenter(); rest.current = { lng: c.lng, lat: c.lat, zoom: map.getZoom() }; return; }
    window.setTimeout(() => {
      if (fitted.current !== what) return;
      map.resize?.();
      const c = cover();
      if (!c) return;
      const b = new mb.LngLatBounds([rows[0].hit.lng, rows[0].hit.lat], [rows[0].hit.lng, rows[0].hit.lat]);
      rows.forEach((r) => b.extend([r.hit.lng, r.hit.lat]));
      if (run.from.title && Math.min(...rows.map((r) => km(run.from, r.hit))) <= 8) b.extend([run.from.lng, run.from.lat]);
      const room = Math.min(40, c.box.height / 10);
      const padding = { top: (shape === "left" ? 0 : 60) + room, bottom: c.hidden.bottom + room, left: c.hidden.left + room, right: c.hidden.right + room };
      // Only the zoom is taken from cameraForBounds: its centre leaves the padding out, and the villa sat under the list.
      const cam = map.cameraForBounds(b, { padding, maxZoom: rows.length > 1 ? 15.5 : 13 });
      if (cam) map.easeTo({ center: b.getCenter(), zoom: cam.zoom, offset: centreOffset(padding), duration: turned ? 0 : 800 });
    }, turned ? 150 : 30);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run?.id, rows, shape, ready]);
  // Whether the map is where they put it, or where a search did.
  const byHand = useRef(false);
  useEffect(() => {
    const map = mapRef.current;
    if (!map?.on) return;
    const hand = (e: { originalEvent?: unknown }) => { byHand.current = !!e?.originalEvent; };
    map.on("moveend", hand);
    return () => { map.off("moveend", hand); };
  }, [phase, mapRef, ready]);
  // Moved by hand, far enough to mean it: offer to search there.
  useEffect(() => {
    const map = mapRef.current;
    if (!map?.on || !run || run.find === "event") return;
    const settle = (e: { originalEvent?: unknown }) => {
      const c = map.getCenter(), zoom = map.getZoom();
      if (!e?.originalEvent || !rest.current) { rest.current = { lng: c.lng, lat: c.lat, zoom }; return; }
      const a = map.project([rest.current.lng, rest.current.lat]), b = map.project([c.lng, c.lat]);
      if (Math.abs(zoom - rest.current.zoom) > 0.35 || Math.hypot(a.x - b.x, a.y - b.y) > 70) setMoved(true);
    };
    map.on("moveend", settle);
    return () => { map.off("moveend", settle); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run?.id, ready]);
  const searchHere = () => {
    const map = mapRef.current, c = cover();
    if (!run || !map || !c) return;
    const nw = map.unproject([c.hidden.left, c.hidden.top]), se = map.unproject([c.box.width - c.hidden.right, c.box.height - c.hidden.bottom]);
    const box = { s: se.lat, n: nw.lat, w: nw.lng, e: se.lng };
    go({ ...run, text: run.text ?? "things to do", find: undefined, at: { title: "", lat: (box.s + box.n) / 2, lng: (box.w + box.e) / 2 }, radius: 15000, box });
  };

  // ── saving ─────────────────────────────────────────────────
  const toggle = async (h: Hit) => {
    const id = h.placeId, card = cardOf(h);
    if (busy.has(id)) return;
    if (card) {
      // Only what was just added comes off with a tap; one saved before is opened, not lost.
      if (mine[id] !== card.id) { openRow(id); return; }
      const { error } = await queuedDelete("cards", { id: card.id });
      if (error) { toast({ message: "Couldn’t take it off. Try again." }); return; }
      setMine((p) => { const n = { ...p }; delete n[id]; return n; });
      onRemoved(card.id);
      return;
    }
    const first = firstPlaceLine({ hadPlaces: hadPlaces || Object.keys(mine).length > 0, destination: trip.destination });
    setBusy((p) => new Set(p).add(id));
    // Its pin grows and rings at once, on the part of the map they can see.
    setTall(false);
    reveal(h.lng, h.lat);
    ringAt(mbRef.current, mapRef.current, h.lng, h.lat, RING[kindOf(h).type]);
    try {
      const made = await saveHit(trip.id, h);
      setMine((p) => ({ ...p, [id]: made.id }));
      onSaved(made);
      if (first) toast({ message: first });
    } catch {
      toast({ message: "Couldn’t save it. Try again." });
    }
    setBusy((p) => { const n = new Set(p); n.delete(id); return n; });
  };

  // ── opening, stepping back ─────────────────────────────────
  const start = () => { if (typing) return; token.current = crypto.randomUUID(); setTyping(true); };
  const wipe = () => { setRun(null); setPickId(null); setOpenId(null); setQ(""); setTall(false); setMoved(false); setNames([]); fitted.current = ""; rest.current = null; };
  const end = () => { wipe(); setTyping(false); settlePage(); };
  const closePlace = () => { setOpenId(null); window.requestAnimationFrame(() => { if (scroller.current) scroller.current.scrollTop = keep.current; }); };
  const back = () => {
    if (typing && run) { setTyping(false); setQ(run.label); settlePage(); } else if (openId) closePlace(); else end();
  };
  useImperativeHandle(ref, () => ({ open: () => { wipe(); start(); input.current?.focus(); }, back }));
  useEscapeKey(back, phase !== "idle");
  // A tap anywhere else puts the list away.
  const leave = useRef(back); leave.current = back;
  useEffect(() => {
    if (!typing) return;
    const out = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      // The back disc steps back by itself; twice would leave the search.
      if (!root.current?.contains(t) && !drop.current?.contains(t) && !t.closest?.('[aria-label="Back"]')) leave.current();
    };
    document.addEventListener("pointerdown", out);
    return () => document.removeEventListener("pointerdown", out);
  }, [typing]);

  // Swipe down puts it away (23 Dec 2026: "Need a way to close this by downswiping it"): a place's details go back to the
  // list, a raised list to half, the list to the map. From the handle, or from the list itself when it is at its top. Up raises it.
  const pull = useRef<{ y: number; top: boolean; dy: number } | null>(null);
  const touchedAt = useRef(0);
  const slide = (to: string, ms: number) => { const el = panel.current; if (el) { el.style.transition = ms ? `transform ${ms}ms ease-out` : "none"; el.style.transform = to; } };
  const pullStart = (e: React.TouchEvent) => {
    const t = e.target as HTMLElement;
    const scroll = t.closest<HTMLElement>("[data-pull-scroll]");
    // The photos swipe sideways; only a clearly downward pull is ours.
    pull.current = { y: e.touches[0].clientY, top: !scroll || scroll.scrollTop <= 0, dy: 0 };
  };
  const pullMove = (e: React.TouchEvent) => {
    const p = pull.current;
    if (!p) return;
    p.dy = e.touches[0].clientY - p.y;
    if (p.top && p.dy > 6) slide(`translateY(${p.dy}px)`, 0);
  };
  const pullEnd = () => {
    const p = pull.current; pull.current = null;
    touchedAt.current = Date.now();
    if (!p) return;
    if (p.top && p.dy > 70) {
      if (openId) { slide("", 0); closePlace(); } else if (tall) { slide("", 200); setTall(false); } else { slide("translateY(100%)", 180); window.setTimeout(() => { slide("", 0); end(); }, 170); }
    } else slide("", 180);
  };
  const swipe = shape === "sheet" ? { onTouchStart: pullStart, onTouchMove: pullMove, onTouchEnd: pullEnd, onTouchCancel: () => { pull.current = null; slide("", 180); } } : {};

  const row = (r: Row, i: number) => {
    const h = r.hit as Shown, picked = h.placeId === pickId, card = cardOf(h), date = card ? dayOf(card) : null, on = !!card || busy.has(h.placeId), name = h.title ?? h.name, link = picked ? linkFor(h, dates[0] ?? null) : null;
    return (
      <div key={h.placeId} data-testid="search-row" data-gid={h.placeId} className="flex items-center" style={picked ? { background: "#F8F6F0" } : undefined}>
        <div className="flex-1 min-w-0">
        <button type="button" onClick={() => (picked ? openRow(h.placeId) : pick.current(h.placeId))} aria-label={picked ? `${name}, details` : `${name}, show on the map`} className={`w-full min-w-0 flex items-center gap-3 pl-2.5 pt-2.5 text-left ${picked ? "pb-0" : "pb-2.5 hover:bg-gray-50"} active:opacity-70`}>
          <RowPhoto gid={h.placeId} searchKey={answer?.key ?? null} given={h.photo} food={kindOf(h).type === "food"} buy={i < LIST_PHOTOS} />
          <span className="flex-1 min-w-0">
            <span className="block truncate text-[14px] font-semibold text-[#1A1A2E]">{name}</span>
            {(r.why || r.miss) && <span className="text-[12.5px] leading-snug font-medium text-[#0F766E] line-clamp-2">{r.why}{r.miss && <span className="font-normal text-activity/60">{r.why ? " · " : ""}{r.miss}</span>}</span>}
            <span className="block truncate text-[12px] text-activity/60">{r.sub}</span>
          </span>
        </button>
        {picked && (
          <div className="ml-[70px] flex gap-5 text-[13px] font-medium text-[#B0541F]">
            <button type="button" onClick={() => openRow(h.placeId)} className="min-h-[38px]">Details ›</button>
            {link && <a href={link.url} target="_blank" rel="noreferrer" className="min-h-[38px] min-w-0 inline-flex items-center"><span className="truncate">{link.label}</span><span className="flex-shrink-0">&nbsp;↗</span></a>}
          </div>
        )}
        </div>
        {date ? (
          <span className="flex-shrink-0 mx-2.5 px-2.5 h-7 grid place-items-center rounded-full text-[12px] font-semibold whitespace-nowrap" style={{ background: "#E7F3EC", color: "#1D7A55" }}>{dayChip(date, months)}</span>
        ) : (
          <button type="button" onClick={() => void toggle(h)} aria-pressed={on} aria-label={on ? `${name} is saved` : `Save ${name}`} className="flex-shrink-0 w-[50px] self-stretch min-h-[48px] grid place-items-center">
            <span className="w-[30px] h-[30px] rounded-full grid place-items-center" style={on ? { background: "#1D7A55", color: "#fff" } : { background: "#fff", color: "#1A1A2E", boxShadow: "inset 0 0 0 1px rgba(26,26,46,0.18)" }}><Glyph d={on ? TICK : PLUS} w={on ? 3 : 2} /></span>
          </button>
        )}
      </div>
    );
  };

  /** Nothing opens until you type (23 Dec 2026): a page of ideas "blocks the whole map", and a line of buttons under the
   *  box was "those little things underneath … I thought we vetoed that". Do not offer ideas here again.
   *  Only an iPhone's empty box says something: Paste a link, its way to share from TikTok (5 Oct 2026). */
  const paste = iphone && !typed;
  const list = typing && (typed.length >= 2 || paste) && (
    <div ref={phone ? drop : undefined} data-testid="search-list" style={{ boxShadow: "0 4px 20px rgba(0,0,0,0.14)" }}
      className={phone ? "absolute z-[64] top-[56px] inset-x-3 max-h-[46dvh] overflow-y-auto overscroll-contain rounded-2xl bg-white" : "mt-1.5 max-h-[calc(100dvh-160px)] overflow-y-auto rounded-2xl"}>
      {own.length > 0 && (
        <div data-testid="search-own" className={`${BOX} rounded-b-none`} style={EDGE}>
          {own.map((c) => {
            const d = dayOf(c);
            return (
              <button key={c.id} type="button" className={LINE} onClick={() => { end(); onPickOwn(c); }}>
                <span className="flex-1 min-w-0 truncate">{c.place!.title}</span>
                <span className="flex-shrink-0 text-[13px] text-activity/60">{d ? dayChip(d, months) : "Saved"}</span>
              </button>
            );
          })}
        </div>
      )}
      <div className={`${BOX} ${own.length ? "rounded-t-none border-t-0" : ""}`} style={EDGE}>
        {paste && (
          <button type="button" data-testid="paste-link-row" className={LINE} onMouseDown={(e) => e.preventDefault()} onClick={async () => {
            const miss = () => toast({ message: "In TikTok or Instagram, tap Share, then Copy link, and try again." });
            // On iPhone this shows the system Paste button first.
            try { if (!goShare(await navigator.clipboard.readText())) miss(); } catch { miss(); }
          }}>Paste a TikTok or Instagram link</button>
        )}
        {typed.length >= 2 && (
          <>
            <button type="button" data-testid="search-go" className={LINE} onClick={() => void goTyped()}>
              <span className="flex-shrink-0 text-activity/50"><Glyph d={LENS} size={15} /></span>
              <span className="flex-1 min-w-0 truncate">{typed}</span>
              <span className="flex-shrink-0 text-[13px] text-activity/60">Search</span>
            </button>
            {names.map((p) => (
              <button key={p.place_id} type="button" data-testid="search-name" className={LINE} onClick={() => {
                const c = savedCardForPlace(cards, p.place_id), t = token.current;
                end();
                if (c) onPickOwn(c); else onPickName(p.place_id, t);
              }}>
                <span className="flex-shrink-0 text-activity/50"><Glyph d={PIN} size={15} /></span>
                <span className="flex-1 min-w-0 py-1.5">
                  <span className="block truncate">{predMain(p)}</span>
                  {predSecondary(p) && <span className="block truncate text-[12px] text-activity/60">{predSecondary(p)}</span>}
                </span>
              </button>
            ))}
          </>
        )}
      </div>
    </div>
  );

  const week = host === "week";
  const place = {
    sheet: { left: 0, right: 0, bottom: 0, // An opened place is as tall as what it says, so nothing of it is cut off.
      ...(opened ? { height: "auto", maxHeight: "calc(100% - 60px)" } : { height: tall ? "calc(100% - 60px)" : "50%", transition: "height 220ms ease" }), boxShadow: "0 -8px 24px rgba(26,26,46,0.18)" },
    // The panels end where their content does, and scroll once it is longer than the map.
    side: { left: 12, top: 56, maxHeight: "calc(100% - 68px)", width: "46%", boxShadow: "0 8px 24px rgba(26,26,46,0.18)" },
    left: { left: week ? 12 : 24, top: week ? 60 : 66, maxHeight: "calc(100% - 82px)", width: week ? 360 : 400, maxWidth: "calc(100% - 48px)", boxShadow: "0 12px 32px rgba(26,26,46,0.22)" },
  }[shape];
  const shown = opened ? cardOf(opened.hit) : null;
  const shownDay = shown ? dayOf(shown) : null;
  /** A search for somewhere to sleep: Roam's own answer is the first row. */
  const stays = !!run?.ask.stay && !run.box;
  const saving = !!opened && busy.has(opened.hit.placeId);

  return (
    <>
      <div ref={root} className={className} style={{ zIndex: phase === "idle" ? 20 : 66 }}>
        <form role="search" onSubmit={(e) => { e.preventDefault(); void goTyped(); }}
          className="flex items-center gap-2 bg-white rounded-full md:rounded-xl pl-3 h-9 md:h-10 border border-gray-100" style={{ boxShadow: "0 2px 8px rgba(0,0,0,0.12)" }}>
          <span className="flex-shrink-0 text-gray-400"><Glyph d={LENS} size={15} w={2.5} /></span>
          <input
            ref={input}
            value={q}
            enterKeyHint="search"
            autoComplete="off"
            // All of the last search is picked, so typing replaces it.
            onFocus={(e) => { start(); if (run) e.currentTarget.select(); }}
            onClick={start}
            onChange={(e) => { setQ(e.target.value); start(); }}
            onPaste={(e) => { if (goShare(e.clipboardData.getData("text"))) e.preventDefault(); }}
            placeholder={trip.destination ? `Search places in ${trip.destination}…` : "Search places…"}
            className="flex-1 min-w-0 self-stretch bg-transparent text-[13px] text-gray-900 placeholder:text-gray-400 outline-none text-ellipsis"
          />
          {locating && <span role="status" className="flex-shrink-0 pr-3 text-[12px] text-activity/60">Finding you…</span>}
          {!locating && (q || run) && (
            <button type="button" aria-label="Clear search" className="relative flex-shrink-0 w-9 self-stretch grid place-items-center text-gray-400 hover:text-gray-600"
              onMouseDown={(e) => e.preventDefault()}
              // While typing it clears for another go; over results it is the way out.
              onClick={() => { if (typing) { wipe(); start(); input.current?.focus(); } else end(); }}>
              <span aria-hidden="true" className="absolute -inset-y-1 inset-x-0" />
              <Glyph d={CROSS} size={13} w={2.5} />
            </button>
          )}
        </form>
        {!phone && list}
      </div>
      {phone && list}
      {run && !typing && moved && !openId && (
        <button type="button" onClick={searchHere} className="absolute z-[24] top-[60px] h-[34px] px-4 rounded-full text-[13px] font-medium text-white -translate-x-1/2 whitespace-nowrap"
          style={{ background: "#1A1A2E", boxShadow: "0 2px 8px rgba(0,0,0,0.25)", left: shape === "side" ? "calc(73% + 6px)" : shape === "left" ? (week ? "calc(50% + 180px)" : "calc(50% + 206px)") : "50%" }}>
          <span aria-hidden="true" className="absolute -inset-1.5" />Search here
        </button>
      )}
      {run && (
        <div ref={panel} role="dialog" aria-label="Search results" style={place} {...swipe}
          className={`absolute z-[62] bg-white flex flex-col overflow-hidden ${shape === "sheet" ? "rounded-t-2xl" : "rounded-2xl"}`}>
          {shape === "sheet" && !opened && (
            <button type="button" aria-label={tall ? "Show more map" : "Show more results"} className="flex-shrink-0 flex justify-center pt-3 pb-2.5" style={{ touchAction: "none" }}
              onTouchEnd={() => { const d = pull.current?.dy ?? 0; if (d < -40) setTall(true); else if (Math.abs(d) < 12) setTall((t) => !t); }}
              onClick={() => { if (Date.now() - touchedAt.current > 700) setTall((t) => !t); }}>
              <span className="w-10 h-1 rounded-full bg-gray-300" />
            </button>
          )}
          {opened ? (
            <PlacePanel key={opened.hit.placeId} row={opened} searchKey={answer?.key ?? null} date={run.ask.date} dates={dates}
              label={shownDay ? `On ${dayChip(shownDay, months)}` : null} saved={!!shown || saving} short={shape === "side"}
              busy={saving || (!!shown && mine[opened.hit.placeId] !== shown.id)} onSave={() => void toggle(opened.hit)} onBack={closePlace} />
          ) : (
            <div ref={scroller} data-pull-scroll data-testid="search-scroll" className={`flex-1 min-h-0 overflow-y-auto overscroll-contain ${shape === "sheet" ? "" : "pt-2.5"}`}>
              <div className="px-2.5 pb-4" aria-live="polite">
                {head && <p className="px-1 pb-2.5 text-[14px] font-medium text-[#1A1A2E]">{head}</p>}
                {answer?.failed ? (answer.failed === FAILED
                  ? <button type="button" onClick={() => go(run)} className="px-1 py-3 text-left text-[14px] text-[#B0541F] underline underline-offset-2">{FAILED}</button>
                  : <p className="px-1 py-3 text-[14px] text-[#B0541F]">{answer.failed}</p>)
                  : !rows.length && <p className="px-1 py-3 text-[14px] text-activity/60">{!answer?.done ? "Looking…" : run.box ? "Nothing here. Try another part of the map." : "Nothing found. Try other words."}</p>}
                {(rows.length > 0 || stays) && (
                  <div className={BOX} style={EDGE}>
                    {stays && (
                      <button type="button" data-testid="search-stays" className={LINE} onClick={() => { end(); onStays(); }}>
                        <span className="flex-1 min-w-0 truncate font-semibold">Where to stay</span>
                        <span className="flex-shrink-0 text-activity/50"><Glyph d={NEXT} size={13} w={2.5} /></span>
                      </button>
                    )}
                    {rows.map(row)}
                  </div>
                )}
                {answer?.partial && <p className="px-1 pt-3 text-[12.5px] text-activity/60">Couldn’t load everything just now.</p>}
                {answer?.reading && <p className="px-1 pt-3 text-[12.5px] text-activity/60">Adding what travellers recommend…</p>}
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
});

export default MapSearch;
