"use client";

/**
 * The week at a glance on a phone turned sideways (8 Dec 2026, mocks D–F approved).
 *
 * Turn the phone on its side on a day and the whole week covers the screen: days across, 8 am to
 * 10 pm down, every stop readable, drives as dotted lines, ship time pale blue, flights grey. It is
 * a view first: a tap opens that card (on its own day) and turning back upright returns.
 * Since 20 Dec 2026 it edits too, for anyone who can change the trip: hold a stop half a second and
 * it lifts and follows the finger, across days; the open card's top and bottom edges carry handles
 * that change when it starts and ends (lib/week/glanceDrag). A quick swipe that starts on a stop
 * still scrolls the week. The rules live in lib/week/glance; this only measures the phone and draws.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Card, Day } from "@/types/database";
import { createClient } from "@/lib/supabase/client";
import { glanceDays, glanceHours, stackStops, type GlanceDay } from "@/lib/week/glance";
import { cardTimes } from "@/lib/cardTime";
import { cardTitle } from "@/lib/cardTitle";
import { getMaterialIconHTML, getGlyphHTML } from "@/lib/mapPins";
import CardBottomSheet from "@/components/cards/CardBottomSheet";
import { fmt12, toMin } from "@/lib/week/layout";
import { homeBands, homeRole, savedDrive } from "@/lib/flights/homeLegs";
import { measureHomeDrive, type useHome } from "@/components/cards/HomeLeg";
import { queuedUpdate } from "@/lib/offline/queuedWrite";
import { dayForCard, onlyOnLine } from "@/lib/plan/eventDays";
import { pointAt, glanceMoved, glanceResized, glanceWrite, glanceLine, HOLD_MS, SLOP_PX, type GlanceGeometry } from "@/lib/week/glanceDrag";
import type { GlanceStop } from "@/lib/week/glance";

// The computer week's colours (WeekBoard): ship blue and its ink, the flight grey and its ink.
const SHIP_BLUE = "#EAF2FB";
const SHIP_INK = "#4A6F9E";
const AIR_GREY = "#F5F5F7";
const AIR_INK = "#5E6070";
const INK = "#1A1A2E";
const HEAD_H = 22;
/** The card beside the week (CardBottomSheet side): its width, and the room left to scroll the last days clear of it. */
const SIDE_W = 300;
/** The all-day row under the dates: one line. */
const ALLDAY_H = 18;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const GUTTER_W = 42; // the day view's rail: "10 AM" fits
// A text line is 12 px; the stacking counts 13 so a clamped name never touches the block's bottom
// (9 Dec 2026: "the font kind of overlaps the bottom of the square").
const LINE = 13;
/** Days on screen at once; the rest are a sideways scroll away. Four left side-by-side stops at
 * 90 px ("Vernazz…"), 9 Dec 2026. */
const DAYS_ON_SCREEN = 4.5; // 3.5 was "a little too zoomed in" (9 Dec 2026); 5 squeezed side-by-side stops to 70 px
/** Hours never squeeze below this; the week scrolls up and down instead. */
const MIN_PPH = 30;

/** A phone on its side: landscape and short. A tablet or a computer window never qualifies. */
const SIDEWAYS = "(orientation: landscape) and (max-height: 520px)";

function useSideways(enabled: boolean): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!enabled || typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia(SIDEWAYS);
    const update = () => setOn(mq.matches);
    update();
    mq.addEventListener?.("change", update);
    return () => mq.removeEventListener?.("change", update);
  }, [enabled]);
  return on;
}

function useViewport(on: boolean): { w: number; h: number } {
  const [vp, setVp] = useState({ w: 0, h: 0 });
  useEffect(() => {
    if (!on) return;
    const read = () => setVp({ w: window.innerWidth, h: window.innerHeight });
    read();
    window.addEventListener("resize", read);
    return () => window.removeEventListener("resize", read);
  }, [on]);
  return vp;
}

const CARD_SELECT = `*, place:places ( id, title, type, sub_type, lat, lng, address, google_place_id, cover_image_url, rating, price_level, website, phone, hours, loved, loved_at, photo_t0:photo_cache->t0 )`;

export interface WeekGlanceProps {
  tripId: string;
  tripEnd: string;
  days: Day[];
  dayId: string;
  /** This day's cards as edited on the screen underneath; they win over what was fetched. */
  dayCards: Card[];
  /** Open a card upright: the screen underneath opens it, or goes to its day. */
  onOpenCard: (card: Card) => void;
  /** The card beside the week is the Day view's own card sheet; what it changes on this day goes back to the Day view. */
  onDayCardUpdate?: (card: Card) => void;
  onDayCardDelete?: (cardId: string) => void;
  tripDestination?: string;
  partySize?: number | null;
  readOnly?: boolean;
  /** Home and its airport, yours only: "Leave home 12:10 PM" before a flight, as on the day (21 Dec 2026). */
  home?: ReturnType<typeof useHome>;
  /** The phone's Day view only. */
  enabled: boolean;
  /** Preview and tests: the journey's cards, and shown without turning anything. */
  cards?: Card[];
  forceOpen?: boolean;
}

// The look (9 Dec 2026, Brennan picked B of three directions drawn after Google Calendar, Apple
// Calendar and Outlook, keeping C's travel labels): a pale fill, a bar and text in the kind's colour,
// no icons, hours as plain numbers, travel a hairline that says where to.
const SOFT: Record<string, string> = { activity: "#0D9488", food: "#7C3AED", logistics: "#475569", note: "#A16207" };

type Strip = NonNullable<ReturnType<ReturnType<typeof homeBands<Card>>["get"]>>[number];
type Edge = "move" | "top" | "bottom";
/** A stop being moved or resized: where it started, and where it is now. */
interface Drag { card: Card; name: string; kind: string; booked: boolean; edge: Edge; stop: { start: number; end: number }; open: boolean; grab: number; day: number; t: { start: number; end: number }; x: number; y: number }

export default function WeekGlance({ tripId, tripEnd, days, dayId, dayCards, onOpenCard, onDayCardUpdate, onDayCardDelete, tripDestination, partySize = null, readOnly = false, home = null, enabled, cards: given, forceOpen = false }: WeekGlanceProps) {
  const sideways = useSideways(enabled && !forceOpen);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const open = forceOpen || (enabled && sideways);

  // A tap opens the card beside the week: the same card as upright, docked on the right and narrower
  // (9 Dec 2026, Brennan: "Why aren't you just using the same format that's an existing card and just
  // putting it on the right side of the screen?"). Turning upright with one open opens it in full.
  const [picked, setPicked] = useState<{ card: Card; label: string; date: string; start: number | null; end: number | null } | null>(null);
  const pickedRef = useRef(picked);
  pickedRef.current = picked;
  const wasSideways = useRef(false);
  useEffect(() => {
    if (sideways) { wasSideways.current = true; return; }
    if (!wasSideways.current) return;
    wasSideways.current = false;
    const p = pickedRef.current;
    setPicked(null);
    if (p) onOpenCard(p.card);
  }, [sideways, onOpenCard]);

  // The journey's cards, fetched the first time the phone turns: the Day view only loads today's.
  const [fetched, setFetched] = useState<Card[] | null>(null);
  const asked = useRef(false);
  useEffect(() => {
    if (!open || given || asked.current) return;
    asked.current = true;
    createClient()
      .from("cards")
      .select(CARD_SELECT)
      .eq("trip_id", tripId)
      .eq("status", "in_itinerary") // what the phone's Day view shows
      .not("archived", "is", true)
      .not("day_id", "is", null)
      .then(({ data }) => setFetched((data as Card[] | null) ?? []));
  }, [open, given, tripId]);

  const [edits, setEdits] = useState<Record<string, Card | null>>({});
  const all = useMemo(() => {
    const base = given ?? fetched;
    if (!base) return null;
    const onDay = dayCards.filter((c) => c.status !== "cut" && !(c.id in edits && edits[c.id]?.day_id !== dayId));
    const here = new Set(onDay.map((c) => c.id));
    // A card moved off this day leaves the Day view's list, and one moved onto it may not have
    // joined it yet: either way the edit is what to draw.
    const edited = Object.values(edits).filter((c): c is Card => !!c && !here.has(c.id));
    return [...base.filter((c) => c.day_id !== dayId && !(c.id in edits) && !here.has(c.id)), ...onDay, ...edited];
  }, [given, fetched, dayCards, dayId, edits]);
  const cardUpdated = (c: Card, wasOn: string | null) => {
    setEdits((e) => ({ ...e, [c.id]: c }));
    setPicked((p) => (p && p.card.id === c.id ? { ...p, card: c } : p));
    if (onDayCardUpdate && (wasOn === dayId || c.day_id === dayId)) onDayCardUpdate(c);
  };
  const cardDeleted = (id: string, wasOn: string | null) => {
    setEdits((e) => ({ ...e, [id]: null }));
    setPicked(null);
    if (onDayCardDelete && wasOn === dayId) onDayCardDelete(id);
  };

  const vp = useViewport(open);
  const glance = useMemo(() => (all ? glanceDays(days, all, tripEnd) : null), [all, days, tripEnd]);

  // Before each flight: the drive from home, then the time at the airport (lib/flights/homeLegs, the Day view's strips).
  const strips = useMemo(() => homeBands(days, all ?? [], home?.airport ?? null, home?.key ?? null, 0, 23), [days, all, home]);
  // A flight whose day has not been opened yet has no drive saved: worked out here once, as the Day view does for its own.
  const drivesAsked = useRef(new Set<string>());
  useEffect(() => {
    if (!open || !home || readOnly || given) return;
    for (const c of all ?? []) {
      if (c.day_id === dayId || drivesAsked.current.has(c.id)) continue;
      if (homeRole(c.details, home.airport) !== "leaving" || savedDrive(c.details, home.key) != null) continue;
      const date = days.find((d) => d.id === c.day_id)?.date;
      if (!date) continue;
      drivesAsked.current.add(c.id);
      void measureHomeDrive(c, home, date).then(async (d) => {
        if (!d) return;
        const details = { ...(c.details as Record<string, unknown>), home_drive: d };
        const { error } = await queuedUpdate("cards", { id: c.id }, { details });
        if (!error) setEdits((e) => (c.id in e ? e : { ...e, [c.id]: { ...c, details: details as Card["details"] } }));
      });
    }
  }, [open, home, readOnly, given, all, days, dayId]);

  const w = vp.w || (typeof window !== "undefined" ? window.innerWidth : 800);
  const h = vp.h || (typeof window !== "undefined" ? window.innerHeight : 380);
  // Four days on screen (9 Dec 2026: seven was too tight; "I don't mind scrolling up and down if it
  // means things are more zoomed in"). Every day of the journey is in one strip that scrolls sideways.
  const colW = Math.max(150, (w - GUTTER_W - 12) / DAYS_ON_SCREEN);
  const shown = glanceHours(glance ?? []);
  const from = Math.min(shown.from, ...Array.from(strips.values()).flat().map((s) => Math.floor(s.from / 60))), to = shown.to;
  const topH = HEAD_H + (glance?.some((g) => g.allDay.length) ? ALLDAY_H : 0);
  const pph = Math.max(MIN_PPH, (h - topH) / (to - from));

  // ── moving and resizing (20 Dec 2026) ───────────────────────────
  const editable = !readOnly;
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  dragRef.current = drag;
  const press = useRef<{ timer: number; x: number; y: number; lastX: number; lastY: number; pan: boolean } | null>(null);
  const eatClick = useRef(false);
  const [note, setNote] = useState<{ text: string; undo?: () => void } | null>(null);
  // As long as the app's own toasts stay (ui/Toast): 6 s with Undo, 3 s without.
  useEffect(() => { if (!note) return; const t = window.setTimeout(() => setNote(null), note.undo ? 6000 : 3000); return () => window.clearTimeout(t); }, [note]);
  const live = useRef({ colW, pph, from, to, topH, n: 0, glance: glance as GlanceDay[] | null, days, cardUpdated });
  live.current = { colW, pph, from, to, topH, n: glance?.length ?? 0, glance, days, cardUpdated };
  const scroller = useRef<HTMLDivElement | null>(null);
  const geo = (): GlanceGeometry => {
    const L = live.current, sc = scroller.current;
    const r = sc?.getBoundingClientRect();
    return { left: r?.left ?? 0, top: r?.top ?? 0, scrollLeft: sc?.scrollLeft ?? 0, scrollTop: sc?.scrollTop ?? 0, gutter: GUTTER_W, topH: L.topH, colW: L.colW, pph: L.pph, from: L.from, days: L.n };
  };
  const follow = (x: number, y: number) => {
    const d = dragRef.current;
    if (!d) return;
    const at = pointAt(x, y, geo());
    const { from: f, to: z } = live.current;
    const t = d.edge === "move" ? glanceMoved(d.stop, d.grab, at.min, f, z) : glanceResized(d.edge, d.stop, at.min, f, z);
    const next = { ...d, t, day: d.edge === "move" ? at.day : d.day, x, y };
    dragRef.current = next;
    setDrag(next);
  };
  const drop = async (d: Drag) => {
    const L = live.current;
    const g = L.glance?.[d.day];
    if (!g) return;
    let target = g.day, moved = false, dates: string[] = [];
    if (d.edge === "move") ({ day: target, moved, dates } = dayForCard(d.card, L.days, g.day));
    const next = glanceWrite(target.id, d.t, d.open, d.edge);
    const was = cardTimes(d.card);
    const same = next.day_id === d.card.day_id && toMin(next.start_time) === (was.start ? toMin(was.start) : -1)
      && (next.end_time ? toMin(next.end_time) : null) === (was.end ? toMin(was.end) : null);
    if (same) return;
    const before = { day_id: d.card.day_id, start_time: d.card.start_time, end_time: d.card.end_time };
    L.cardUpdated({ ...d.card, ...next }, d.card.day_id);
    const { error } = await queuedUpdate("cards", { id: d.card.id }, next);
    if (error) { live.current.cardUpdated(d.card, next.day_id); setNote({ text: "Couldn't move it. Try again." }); return; }
    setNote({
      text: moved ? onlyOnLine(cardTitle(d.card), target.date, dates) : glanceLine(d.edge, d.name, target.date, L.days.map((x) => x.date), d.t),
      undo: async () => {
        setNote(null);
        live.current.cardUpdated(d.card, next.day_id);
        const r = await queuedUpdate("cards", { id: d.card.id }, before);
        if (r.error) setNote({ text: "Couldn't undo. Try again." });
      },
    });
  };
  const startDrag = (s: GlanceStop, dayIdx: number, edge: Edge, x: number, y: number) => {
    const at = pointAt(x, y, geo());
    const d: Drag = { card: s.card, name: s.name, kind: s.kind, booked: s.card.confirmed === true, edge, stop: { start: s.start, end: s.end }, open: s.open, grab: at.min - s.start, day: dayIdx, t: { start: s.start, end: s.end }, x, y };
    dragRef.current = d;
    setDrag(d);
  };
  // A finger on a stop: held still, it lifts; moved first, it scrolls the week by hand (the stop
  // takes the touch so the browser can't, or the hold never comes: the first mock, 20 Dec 2026).
  const onStopDown = (e: React.PointerEvent, s: GlanceStop, dayIdx: number) => {
    eatClick.current = false;
    if (!editable || e.button !== 0) return;
    const x = e.clientX, y = e.clientY;
    const timer = window.setTimeout(() => {
      const p = press.current;
      if (!p || p.pan) return;
      press.current = null;
      eatClick.current = true;
      navigator.vibrate?.(15);
      startDrag(s, dayIdx, "move", p.lastX, p.lastY);
    }, HOLD_MS);
    press.current = { timer, x, y, lastX: x, lastY: y, pan: false };
  };
  const onHandleDown = (e: React.PointerEvent, s: GlanceStop, dayIdx: number, edge: "top" | "bottom") => {
    if (!editable) return;
    e.stopPropagation();
    e.preventDefault();
    eatClick.current = true;
    startDrag(s, dayIdx, edge, e.clientX, e.clientY);
  };
  useEffect(() => {
    if (!open) return;
    const move = (e: PointerEvent) => {
      const p = press.current;
      if (p) {
        if (!p.pan && Math.hypot(e.clientX - p.x, e.clientY - p.y) > SLOP_PX) { window.clearTimeout(p.timer); p.pan = true; eatClick.current = true; }
        if (p.pan && scroller.current) { scroller.current.scrollLeft -= e.clientX - p.lastX; scroller.current.scrollTop -= e.clientY - p.lastY; }
        p.lastX = e.clientX; p.lastY = e.clientY;
        return;
      }
      if (dragRef.current) { e.preventDefault(); follow(e.clientX, e.clientY); }
    };
    const up = (e: PointerEvent) => {
      const p = press.current;
      if (p) { window.clearTimeout(p.timer); press.current = null; }
      const d = dragRef.current;
      if (!d) return;
      dragRef.current = null;
      setDrag(null);
      if (e.type === "pointerup") void drop(d);
    };
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up); };
    // follow/drop read refs only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  // Held at the edge of the screen, the week scrolls on so a stop can go to a day out of sight.
  const dragging = !!drag;
  useEffect(() => {
    if (!dragging) return;
    let raf = 0;
    const tick = () => {
      const d = dragRef.current, sc = scroller.current;
      if (d && sc && d.edge === "move") {
        const step = d.x > window.innerWidth - 36 ? 10 : d.x < GUTTER_W + 24 ? -10 : 0;
        if (step && sc.scrollLeft + step >= 0 && sc.scrollLeft + step <= sc.scrollWidth - sc.clientWidth) { sc.scrollLeft += step; follow(d.x, d.y); }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dragging]);

  // Open on the day you were on.
  const placedOnce = useRef(false);
  useEffect(() => { if (!open) placedOnce.current = false; }, [open]);
  useEffect(() => {
    if (!open || !mounted || !glance || placedOnce.current || !scroller.current) return;
    placedOnce.current = true;
    const i = glance.findIndex((g) => g.day.id === dayId);
    scroller.current.scrollLeft = Math.max(0, i) * colW;
  }, [open, mounted, glance, dayId, colW]);

  useEffect(() => {
    const sc = scroller.current;
    if (!picked || !sc) return;
    const el = sc.querySelector(`[data-glance-card="${picked.card.id}"]`) as HTMLElement | null;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const room = window.innerWidth - Math.min(SIDE_W, window.innerWidth * 0.4) - 8;
    if (r.right > room || r.left < GUTTER_W) sc.scrollLeft += r.left - GUTTER_W - 4;
  }, [picked]);

  if (!open || !mounted) return null;

  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const nowMin = now.getHours() * 60 + now.getMinutes();

  const cpl = Math.max(8, Math.floor((colW - 28) / 5.2));
  const y = (m: number) => (m / 60 - from) * pph;
  const hours: number[] = []; for (let hr = from + 1; hr < to; hr++) hours.push(hr);
  const gridH = (to - from) * pph;
  const pick = (g: GlanceDay) => (c: Card | null, label?: string) => {
    if (!c) return;
    const s = g.stops.find((x) => x.card.id === c.id) ?? g.legs.find((x) => x.card.id === c.id);
    const t = cardTimes(c);
    setPicked({ card: c, label: label ?? (s && "name" in s ? s.name : cardTitle(c)), date: g.day.date, start: t.start ? toMin(t.start) : null, end: t.end ? toMin(t.end) : null });
  };

  return createPortal(
    <div
      data-testid="week-glance"
      role="dialog"
      aria-label="This week"
      className="fixed inset-0 z-[95] bg-white select-none"
      style={{ color: INK, paddingLeft: "env(safe-area-inset-left)", paddingRight: "env(safe-area-inset-right)" }}
    >
      <div ref={scroller} data-glance-scroll="1" className="absolute inset-0 overflow-auto overscroll-contain" style={{ WebkitOverflowScrolling: "touch" }}>
        <div className="relative" style={{ width: GUTTER_W + (glance?.length ?? days.length) * colW + (picked ? SIDE_W : 0), minHeight: "100%" }}>
          {/* Day headers stick to the top: date, then the port, "At sea" or the day's name. */}
          <div className="sticky top-0 z-[4] flex bg-white border-b" style={{ height: HEAD_H, borderColor: "rgba(26,26,46,0.10)" }}>
            <div className="sticky left-0 z-[5] flex-none bg-white" style={{ width: GUTTER_W }} />
            {(glance ?? []).map((g) => {
              // One quiet line (9 Dec 2026, Brennan: the header "takes up too much space at the top";
              // "you don't need to make a huge number"): "Wed 1", then the day's name, grey.
              const date = new Date(g.day.date + "T00:00:00");
              const isToday = g.day.date === today;
              const here = g.day.id === dayId;
              return (
                <div key={g.day.id} className="relative flex-none flex items-center gap-1 pl-2 pr-1.5 min-w-0 whitespace-nowrap" style={{ width: colW }}>
                  <span className="flex-none text-[10.5px] font-semibold" style={{ color: isToday ? "#D93F3F" : INK }}>
                    {WEEKDAYS[date.getDay()]} {date.getDate()}
                  </span>
                  {here && <span aria-hidden="true" className="absolute left-2 right-2 bottom-0 h-[2px] rounded-full" style={{ background: INK }} />}
                </div>
              );
            })}
          </div>

          {glance && topH > HEAD_H && <AllDayRow glance={glance} colW={colW} onOpen={(g, c) => pick(g)(c)} />}

          {!glance ? (
            <div className="flex items-center justify-center text-[12px]" style={{ height: h - topH, width: w, color: "#8A8A99" }}>Loading the week…</div>
          ) : (
            <div className="flex" style={{ height: gridH + 8 }}>
              {/* The hours stick to the left while the days scroll past. */}
              <div className="sticky left-0 z-[3] flex-none relative bg-white" style={{ width: GUTTER_W }}>
                {hours.map((hr) => (
                  <div key={hr} className="absolute right-2 text-[9.5px] font-medium tabular-nums leading-none whitespace-nowrap" style={{ top: y(hr * 60), transform: "translateY(-50%)", color: "rgba(26,26,46,0.38)" }}>{hr % 12 || 12}</div>
                ))}
              </div>
              {glance.map((g, di) => (
                <div key={g.day.id} className="flex-none relative" style={{ width: colW }}>
                  <Column g={g} strips={strips.get(g.day.id)} pph={pph} from={from} to={to} hours={hours} y={y} cpl={cpl} onOpen={pick(g)} pickedId={picked?.card.id ?? null}
                    editable={editable} draggingId={drag?.card.id ?? null} eatClick={eatClick}
                    onStopDown={(e, s) => onStopDown(e, s, di)} onHandleDown={(e, s, edge) => onHandleDown(e, s, di, edge)} />
                  {g.day.date === today && nowMin >= from * 60 && nowMin <= to * 60 && (
                    <div data-testid="glance-now" aria-hidden="true" className="absolute left-0 right-0 z-[3] pointer-events-none" style={{ top: y(nowMin) }}>
                      <span className="absolute -left-[4px] -top-[4px] w-2 h-2 rounded-full" style={{ background: "#D93F3F" }} />
                      <span className="absolute left-0 right-0 h-[1.5px]" style={{ background: "#D93F3F" }} />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {drag && glance && <Lifted drag={drag} left={GUTTER_W + drag.day * colW} top={topH} colW={colW} y={y} pph={pph} glance={glance} />}
        </div>
      </div>

      {note && (
        <div role="status" className="absolute left-1/2 -translate-x-1/2 bottom-3 z-[7] flex items-center gap-3 rounded-full px-3.5 py-2 text-[12px] text-white whitespace-nowrap shadow-lg" style={{ background: INK }}>
          <span>{note.text}</span>
          {note.undo && <button type="button" onClick={note.undo} className="font-semibold opacity-90">Undo</button>}
        </div>
      )}

      {picked && (
        <CardBottomSheet
          key={picked.card.id}
          side
          card={picked.card}
          days={days}
          readOnly={readOnly}
          tripDestination={tripDestination}
          partySize={partySize}
          onClose={() => setPicked(null)}
          onCardUpdate={(c) => cardUpdated(c, picked.card.day_id)}
          onCardDelete={(id) => cardDeleted(id, picked.card.day_id)}
          onOpenCard={(c) => setPicked((p) => (p ? { ...p, card: c } : p))}
        />
      )}
    </div>,
    document.body,
  );
}

/** The stop under the finger: where it will land, with the day and time it will get. */
function Lifted({ drag, left, top, colW, y, pph, glance }: { drag: Drag; left: number; top: number; colW: number; y: (m: number) => number; pph: number; glance: GlanceDay[] }) {
  const colour = SOFT[drag.kind] ?? SOFT.note;
  const t = top + y(drag.t.start);
  const ht = Math.max(14, ((drag.t.end - drag.t.start) / 60) * pph - 2);
  const date = new Date(glance[drag.day].day.date + "T00:00:00");
  const tip = drag.edge === "move" ? `${WEEKDAYS[date.getDay()]} ${date.getDate()} · ${fmt12(drag.t.start)}` : `${fmt12(drag.t.start)} – ${fmt12(drag.t.end)}`;
  return (
    <>
      <div data-testid="glance-lifted" aria-hidden="true" className="absolute z-[6] rounded-[2px] overflow-hidden pl-[7px] pr-1 pt-[2px] text-[10px] leading-[12px] pointer-events-none"
        style={{
          left: left + 12, width: colW - 15, top: t + 1, height: ht,
          background: `color-mix(in srgb, ${colour} ${drag.booked ? 19 : 13}%, white)`,
          color: `color-mix(in srgb, ${colour} 75%, black)`,
          fontWeight: drag.booked ? 600 : 500,
          boxShadow: [`inset 3px 0 0 ${colour}`, drag.edge === "move" ? "0 8px 22px rgba(0,0,0,0.25)" : `0 0 0 2px ${INK}`].join(", "),
          transform: drag.edge === "move" ? "scale(1.04)" : undefined,
        }}>
        <span className="block truncate">{drag.name}</span>
      </div>
      <div className="absolute z-[7] rounded-full px-2 py-[3px] text-[11px] text-white whitespace-nowrap pointer-events-none" style={{ left: left + 12, top: Math.max(top + 2, t - 22), background: INK }}>{tip}</div>
    </>
  );
}

/**
 * The all-day row (9 Dec 2026): one bar per stay, spanning its nights the way a calendar draws a
 * multi-day event, its name held at the left edge while the days scroll; a port or "At sea" on each
 * cruise day; then anything untimed. A tap opens it beside the week.
 */
function AllDayRow({ glance, colW, onOpen }: { glance: GlanceDay[]; colW: number; onOpen: (g: GlanceDay, c: Card | null) => void }) {
  type Bar = { from: number; to: number; label: string; kind: string; card: Card | null; g: GlanceDay };
  const bars: Bar[] = [];
  glance.forEach((g, i) => {
    g.allDay.forEach((a, k) => {
      const prev = bars[bars.length - 1];
      if (k === 0 && a.kind === "stay" && prev && prev.kind === "stay" && prev.label === a.label && prev.to === i - 1) { prev.to = i; return; }
      if (k === 0 && a.kind !== "untimed") bars.push({ from: i, to: i, label: a.label, kind: a.kind, card: a.card, g });
    });
  });
  // What the bars leave: the untimed cards, and a second port on a two-port day.
  const extra = (g: GlanceDay) => g.allDay.filter((a, k) => k > 0 || a.kind === "untimed");
  return (
    <div className="sticky z-[4] flex bg-white border-b" style={{ top: HEAD_H, height: ALLDAY_H, borderColor: "rgba(26,26,46,0.08)" }}>
      <div className="sticky left-0 z-[5] flex-none bg-white" style={{ width: GUTTER_W }} />
      <div className="relative flex-none" style={{ width: glance.length * colW }}>
        {bars.map((b) => {
          const ship = b.kind === "port" || b.kind === "sea";
          return (
            <button type="button" key={`${b.kind}${b.from}`} onClick={() => onOpen(b.g, b.card)} disabled={!b.card}
              className="absolute top-[2px] bottom-[2px] rounded-[2px] text-left"
              style={{ left: b.from * colW + 3, width: (b.to - b.from + 1) * colW - 6, background: ship ? SHIP_BLUE : "color-mix(in srgb, #475569 10%, white)", color: ship ? SHIP_INK : "#334155" }}>
              <span className="sticky inline-block max-w-full truncate px-1.5 text-[9.5px] font-medium leading-[14px]" style={{ left: GUTTER_W + 4 }}>
                {b.kind === "port" ? "⚓ " : ""}{b.label}
              </span>
            </button>
          );
        })}
        {glance.map((g, i) => {
          const more = extra(g);
          if (!more.length) return null;
          return (
            <button type="button" key={`u${g.day.id}`} onClick={() => onOpen(g, more[0].card)}
              className="absolute top-[2px] bottom-[2px] rounded-[2px] text-[9.5px] leading-[14px] px-1.5 truncate"
              style={{ right: (glance.length - 1 - i) * colW + 3, maxWidth: colW / 2, background: "#fff", border: "1px solid rgba(26,26,46,0.12)", color: "#4A4A5A" }}>
              {more.length === 1 ? more[0].label : `${more.length} more`}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Column({ g, strips = [], pph, from, to, hours, y, cpl, onOpen, pickedId, editable = false, draggingId = null, eatClick, onStopDown, onHandleDown }: {
  g: GlanceDay; strips?: Strip[]; pph: number; from: number; to: number; hours: number[]; y: (m: number) => number; cpl: number; onOpen: (c: Card | null) => void; pickedId: string | null;
  editable?: boolean; draggingId?: string | null; eatClick?: { current: boolean };
  onStopDown?: (e: React.PointerEvent, s: GlanceStop) => void; onHandleDown?: (e: React.PointerEvent, s: GlanceStop, edge: "top" | "bottom") => void;
}) {
  const placed = stackStops(g.stops, pph, from, { line: LINE, charsPerLine: cpl });
  const clip = (a: number, z: number) => { const t = y(Math.max(a, from * 60)); return { top: t, height: Math.max(0, y(Math.min(z, to * 60)) - t) }; };
  const flow = placed.filter((p) => !p.stop.inset);
  // A label never sits under a stop: it moves below the stop it would hide behind, or is left off.
  // Nor on the "Leave home" and airport lines, which are placed first.
  const taken: { top: number; height: number }[] = [];
  const labelTop = (want: number, h: number): number | null => {
    let t = want;
    for (let n = 0; n < 4; n++) {
      const hit = [...flow, ...taken].find((p) => t < p.top + p.height && p.top < t + h);
      if (!hit) return t;
      t = hit.top + hit.height + 1;
    }
    return null;
  };
  const flightLines = [...strips].sort((a, b) => a.from - b.from).map((s) => {
    const box = clip(s.from, s.to);
    const lt = s.label ? labelTop(box.top + 1, 13) : null;
    if (lt !== null) taken.push({ top: lt, height: 13 });
    return { s, box, lt };
  });
  // The day calendar's look (9 Dec 2026, Brennan: "turning it sideways should kind of have a similar
  // look and feel" to the phone's day view, DayGrid): filled blocks with no outlines, booked a shade
  // deeper with a slim bar, the card's icon before its name, travel a slim dashed strip, hour lines
  // with a faint half-hour line between.
  return (
    <div className="h-full relative overflow-hidden">
      {/* On the ship, pale blue; "On board" or "At sea" down it, clear of the plans, as on the computer. */}
      {g.ship.map((b) => {
        const box = clip(b.start, b.end);
        // "At sea" is already in the all-day row; the blue says "On board" only.
        const lt = b.label === "On board" && box.height >= 16 ? labelTop(box.top + 3, 13) : null;
        return (
          <div key={`s${b.start}`} className="absolute left-0 right-0" style={{ ...box, background: SHIP_BLUE }}>
            {b.label && lt !== null && lt + 13 <= box.top + box.height && (
              <button type="button" onClick={() => onOpen(b.card)} disabled={!b.card} className="absolute left-2 flex items-center gap-1 text-[9.5px] font-medium leading-[12px] text-left" style={{ top: lt - box.top, color: SHIP_INK }}>
                <span aria-hidden="true" className="inline-flex" dangerouslySetInnerHTML={{ __html: getGlyphHTML("directions_boat", 10) }} />{b.label}
              </button>
            )}
          </div>
        );
      })}
      {hours.map((hr) => <div key={hr} className="absolute left-0 right-0 h-px" style={{ top: y(hr * 60), background: "rgba(26,26,46,0.07)" }} />)}
      {/* In the air: the day view's grey band and its pill. */}
      {g.air.map((b) => (
        <button type="button" key={`a${b.start}`} onClick={() => onOpen(b.card)} className="absolute left-0 right-0 text-left" style={{ ...clip(b.start, b.end), background: AIR_GREY }}>
          {b.label && clip(b.start, b.end).height >= 16 && (
            <span className="absolute left-1.5 top-[3px] flex items-center gap-1 max-w-[calc(100%-12px)] text-[9.5px] font-medium leading-[12px]" style={{ color: AIR_INK }}>
              <span aria-hidden="true" className="inline-flex flex-none" dangerouslySetInnerHTML={{ __html: getGlyphHTML("flight", 11) }} />
              <span className="truncate">{b.label}</span>
            </span>
          )}
        </button>
      ))}
      {/* Before a flight: "Leave home 12:10 PM", then the time at the airport, in the day view's colours. */}
      {flightLines.map(({ s, box }) => {
        return (
          <button type="button" key={`h${s.card.id}${s.kind}${s.from}`} data-testid="glance-strip" data-kind={s.kind} onClick={() => onOpen(s.card)} aria-label={s.label ?? undefined}
            className="absolute left-0 right-0 text-left"
            style={{ ...box, height: Math.max(box.height, 14), ...(s.kind === "drive" ? { background: "#EEF3F8", boxShadow: "inset 3px 0 0 #9DB5D3" } : { background: "repeating-linear-gradient(135deg, #F7F7F9 0 6px, #EFEFF3 6px 8px)" }) }}>
          </button>
        );
      })}
      {/* Their words go over both, so a line moved clear of a stop is not under the next stripe. */}
      {flightLines.map(({ s, lt }) => s.label && lt !== null && (
        <span key={`l${s.card.id}${s.kind}${s.from}`} data-testid="glance-strip-label" className="absolute left-2 right-0.5 truncate text-[9.5px] font-medium leading-[12px] pointer-events-none" style={{ top: lt, color: "rgba(26,26,46,0.6)" }}>{s.kind === "drive" ? "🚗 " : ""}{s.label}</span>
      ))}
      {/* Travel: the day view's slim dashed strip; a label only when long or going home. */}
      {g.legs.map((l) => {
        const top = y(l.start), ht = Math.max(4, y(l.end) - top);
        const want = l.label && l.end - l.start >= 45 ? top + Math.max(1, ht / 2 - 7) : top + 1;
        const lt = l.label ? labelTop(want, 15) : null;
        return (
          <button type="button" key={l.card.id} onClick={() => onOpen(l.card)} aria-label={l.label ?? "Travel"} className="absolute left-0 right-0" style={{ top, height: Math.max(ht, 10) }}>
            <span className="absolute left-[4px] top-0" style={{ height: ht, borderLeft: "1px dotted rgba(26,26,46,0.3)" }} />
            {l.label && lt !== null && (
              <span className="absolute left-3 right-0.5 flex gap-1 items-center text-[9.5px] font-medium leading-[12px] text-left" style={{ top: lt! - top, color: "rgba(26,26,46,0.5)" }}>
                <span className="flex-none flex items-center" style={{ color: "rgba(26,26,46,0.45)" }} dangerouslySetInnerHTML={{ __html: getMaterialIconHTML(l.icon, 12) }} />
                <span className="truncate">{l.label}</span>
              </span>
            )}
          </button>
        );
      })}
      {/* "Docked in Castries · 7am" where the time ashore starts, as on the computer. */}
      {g.docks.map((d) => {
        if (d.min < from * 60 || d.min > to * 60) return null;
        const lt = labelTop(y(d.min) + 2, 13);
        if (lt === null) return null;
        return (
          <button type="button" key={`d${d.card.id}`} onClick={() => onOpen(d.card)} className="absolute left-2 right-1 z-[1] flex items-center gap-1 text-[9.5px] font-medium leading-[12px] text-left" style={{ top: lt, color: SHIP_INK }}>
            <span aria-hidden="true" className="inline-flex flex-none" dangerouslySetInnerHTML={{ __html: getMaterialIconHTML("port", 10) }} /><span className="truncate">{d.label}</span>
          </button>
        );
      })}
      {/* Stops, as the day view's blocks. */}
      {placed.map(({ stop: s, top, height, lines, showTime: roomForTime, kids }) => {
        const booked = s.card.confirmed === true;
        const picked = pickedId === s.card.id;
        const timeText = s.end > s.start ? `${fmt12(s.start)} – ${fmt12(s.end)}` : fmt12(s.start);
        const showTime = roomForTime && !s.inset && timeText.length <= cpl - 2;
        const nameLines = showTime || !roomForTime ? lines : lines + 1; // a dropped time gives its line back
        return (
          <button
            type="button"
            key={s.card.id}
            data-glance-card={s.card.id}
            onPointerDown={editable ? (e) => onStopDown?.(e, s) : undefined}
            onClick={() => { if (eatClick?.current) { eatClick.current = false; return; } onOpen(s.card); }}
            onContextMenu={editable ? (e) => e.preventDefault() : undefined}
            className="absolute rounded-[2px] overflow-hidden text-left pl-[7px] pr-1 active:brightness-95"
            style={{
              top: top + 1, height: height - 2,
              left: s.inset ? 22 : 12, right: s.inset ? 7 : 3,
              zIndex: s.inset ? 2 : 1,
              background: `color-mix(in srgb, ${SOFT[s.kind] ?? SOFT.note} ${booked ? 19 : 13}%, white)`,
              boxShadow: [`inset 3px 0 0 ${SOFT[s.kind] ?? SOFT.note}`, picked ? `0 0 0 2px ${INK}` : s.inset ? "0 0 0 2px #fff" : null].filter(Boolean).join(", ") || undefined,
              paddingTop: kids ? 1 : nameLines > 1 || showTime ? 2 : 0,
              color: `color-mix(in srgb, ${SOFT[s.kind] ?? SOFT.note} 75%, black)`,
              display: nameLines > 1 || showTime ? "block" : "flex",
              alignItems: kids ? "flex-start" : "center",
              opacity: draggingId === s.card.id ? 0.35 : undefined,
              ...(editable ? { touchAction: "none", WebkitTouchCallout: "none" } as React.CSSProperties : null),
            }}
          >
            <span className="flex items-start gap-[4px] min-w-0 text-[10px] leading-[12px]" style={{ fontWeight: booked ? 600 : 500 }}>
              <span
                className="min-w-0"
                style={nameLines > 1 ? { display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: nameLines, overflow: "hidden" } : { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}
              >
                {booked && <span aria-label="Booked" className="font-semibold">✓ </span>}{s.name}
              </span>
            </span>
            {showTime && <span className="block whitespace-nowrap text-[9px] leading-[12px]" style={{ opacity: 0.75 }}>{timeText}</span>}
          </button>
        );
      })}
      {editable && placed.filter((p) => p.stop.card.id === pickedId && draggingId !== pickedId).map(({ stop: s, top, height }) => (
        (["top", "bottom"] as const).map((edge) => (
          <div key={`${s.card.id}${edge}`} data-glance-handle={edge} role="presentation"
            onPointerDown={(e) => onHandleDown?.(e, s, edge)}
            className="absolute z-[4] flex justify-center"
            style={{ left: s.inset ? 22 : 12, right: s.inset ? 7 : 3, top: (edge === "top" ? top + 1 : top + height - 1) - 11, height: 22, touchAction: "none" }}>
            <span className="relative" style={{ width: 44, height: 22 }}>
              <span className="absolute left-[9px] right-[9px] top-[8px] h-[6px] rounded-[3px]" style={{ background: INK }} />
            </span>
          </div>
        ))
      ))}
    </div>
  );
}
