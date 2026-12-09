"use client";

/**
 * The week at a glance on a phone turned sideways (8 Dec 2026, mocks D–F approved).
 *
 * Turn the phone on its side on a day and the whole week covers the screen: days across, 8 am to
 * 10 pm down, every stop readable, drives as dotted lines, ship time pale blue, flights grey. It is
 * a view, not a planner: a tap opens that card (on its own day) and turning back upright returns.
 * The rules live in lib/week/glance; this only measures the phone and draws.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Card, Day } from "@/types/database";
import { createClient } from "@/lib/supabase/client";
import { glanceDays, glanceHours, stackStops, type GlanceDay } from "@/lib/week/glance";
import { cardTimes } from "@/lib/cardTime";
import { cardTitle } from "@/lib/cardTitle";
import { PIN_COLORS, getMaterialIconHTML, getGlyphHTML } from "@/lib/mapPins";
import { fmt12, toMin } from "@/lib/week/layout";

// The computer week's colours (WeekBoard): ship blue and its ink, the flight grey and its ink.
const SHIP_BLUE = "#EAF2FB";
const SHIP_INK = "#4A6F9E";
const AIR_GREY = "#F5F5F7";
const AIR_INK = "#5E6070";
const INK = "#1A1A2E";
const HEAD_H = 22;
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

const CARD_SELECT = `*, place:places ( id, title, type, sub_type, lat, lng, address, google_place_id, cover_image_url, rating, price_level, website, phone, hours, loved, loved_at )`;

export interface WeekGlanceProps {
  tripId: string;
  tripEnd: string;
  days: Day[];
  dayId: string;
  /** This day's cards as edited on the screen underneath; they win over what was fetched. */
  dayCards: Card[];
  /** Open a card: the screen underneath opens it, or goes to its day. */
  onOpenCard: (card: Card) => void;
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

export default function WeekGlance({ tripId, tripEnd, days, dayId, dayCards, onOpenCard, enabled, cards: given, forceOpen = false }: WeekGlanceProps) {
  const sideways = useSideways(enabled && !forceOpen);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const open = forceOpen || (enabled && sideways);

  // A tap shows the card's details beside the week (9 Dec 2026, Brennan: the full card sheet
  // "looks super weird in horizontal view"). Turning upright with one showing opens it in full.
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

  const all = useMemo(() => {
    const base = given ?? fetched;
    if (!base) return null;
    return [...base.filter((c) => c.day_id !== dayId), ...dayCards.filter((c) => c.status !== "cut")];
  }, [given, fetched, dayCards, dayId]);

  const vp = useViewport(open);
  const glance = useMemo(() => (all ? glanceDays(days, all, tripEnd) : null), [all, days, tripEnd]);

  const w = vp.w || (typeof window !== "undefined" ? window.innerWidth : 800);
  const h = vp.h || (typeof window !== "undefined" ? window.innerHeight : 380);
  // Four days on screen (9 Dec 2026: seven was too tight; "I don't mind scrolling up and down if it
  // means things are more zoomed in"). Every day of the journey is in one strip that scrolls sideways.
  const colW = Math.max(150, (w - GUTTER_W - 12) / DAYS_ON_SCREEN);
  const { from, to } = glanceHours(glance ?? []);
  const topH = HEAD_H + (glance?.some((g) => g.allDay.length) ? ALLDAY_H : 0);
  const pph = Math.max(MIN_PPH, (h - topH) / (to - from));

  // Open on the day you were on.
  const scroller = useRef<HTMLDivElement | null>(null);
  const placedOnce = useRef(false);
  useEffect(() => { if (!open) placedOnce.current = false; }, [open]);
  useEffect(() => {
    if (!open || !mounted || !glance || placedOnce.current || !scroller.current) return;
    placedOnce.current = true;
    const i = glance.findIndex((g) => g.day.id === dayId);
    scroller.current.scrollLeft = Math.max(0, i) * colW;
  }, [open, mounted, glance, dayId, colW]);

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
        <div className="relative" style={{ width: GUTTER_W + (glance?.length ?? days.length) * colW, minHeight: "100%" }}>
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
              {glance.map((g) => (
                <div key={g.day.id} className="flex-none relative" style={{ width: colW }}>
                  <Column g={g} pph={pph} from={from} to={to} hours={hours} y={y} cpl={cpl} onOpen={pick(g)} pickedId={picked?.card.id ?? null} />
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
        </div>
      </div>

      {picked && <Details p={picked} onClose={() => setPicked(null)} />}
    </div>,
    document.body,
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

/** The card beside the week: what it is, when, where, and the way there. Full editing is upright. */
function Details({ p, onClose }: { p: { card: Card; label: string; date: string; start: number | null; end: number | null }; onClose: () => void }) {
  const c = p.card;
  const kind = c.place?.type;
  const color = kind === "activity" || kind === "food" || kind === "logistics" ? PIN_COLORS[kind] : "rgba(26,26,46,0.4)";
  const date = new Date(p.date + "T00:00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  const when = p.start === null ? null : p.end !== null && p.end > p.start ? `${fmt12(p.start)} – ${fmt12(p.end)}` : fmt12(p.start);
  const notes = typeof (c.details as { notes?: unknown } | null)?.notes === "string" ? ((c.details as { notes: string }).notes) : null;
  const lat = c.place?.lat, lng = c.place?.lng;
  const directions = lat != null && lng != null ? `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}` : null;
  return (
    <div data-testid="glance-details" className="absolute top-0 bottom-0 right-0 z-[6] bg-white flex flex-col" style={{ width: "min(340px, 46%)", boxShadow: "-8px 0 24px rgba(26,26,46,0.12)", paddingRight: "env(safe-area-inset-right)" }}>
      <div className="flex items-start gap-2 px-4 pt-3 pb-2" style={{ borderLeft: `4px solid ${color}` }}>
        <div className="flex-1 min-w-0">
          <div className="text-[15px] font-semibold leading-[19px]">{p.label}</div>
          <div className="text-[12px] mt-1" style={{ color: "#6B6B7B" }}>{date}{when ? ` · ${when}` : ""}</div>
        </div>
        <button type="button" aria-label="Close" onClick={onClose} className="relative flex-none text-[18px] leading-none px-1" style={{ color: "#6B6B7B" }}>×<span className="absolute -inset-3" /></button>
      </div>
      <div className="flex-1 overflow-y-auto px-4 pb-3 text-[12.5px] leading-[17px]">
        {c.place?.address && <div style={{ color: "#4A4A5A" }}>{c.place.address}</div>}
        {notes && <div className="mt-2 whitespace-pre-line" style={{ color: "#4A4A5A" }}>{notes}</div>}
        {directions && (
          <a href={directions} target="_blank" rel="noreferrer" className="inline-flex items-center mt-3 h-9 px-3 rounded-full text-[12.5px] font-medium" style={{ background: "rgba(26,26,46,0.06)" }}>Directions</a>
        )}
      </div>
      <div className="px-4 py-2 text-[11px] border-t" style={{ color: "#8A8A99", borderColor: "rgba(26,26,46,0.08)" }}>Turn your phone upright to open the full card.</div>
    </div>
  );
}



function Column({ g, pph, from, to, hours, y, cpl, onOpen, pickedId }: { g: GlanceDay; pph: number; from: number; to: number; hours: number[]; y: (m: number) => number; cpl: number; onOpen: (c: Card | null) => void; pickedId: string | null }) {
  const placed = stackStops(g.stops, pph, from, { line: LINE, charsPerLine: cpl });
  const clip = (a: number, z: number) => { const t = y(Math.max(a, from * 60)); return { top: t, height: Math.max(0, y(Math.min(z, to * 60)) - t) }; };
  const flow = placed.filter((p) => !p.stop.inset);
  // A label never sits under a stop: it moves below the stop it would hide behind, or is left off.
  const labelTop = (want: number, h: number): number | null => {
    let t = want;
    for (let n = 0; n < 3; n++) {
      const hit = flow.find((p) => t < p.top + p.height && p.top < t + h);
      if (!hit) return t;
      t = hit.top + hit.height + 1;
    }
    return null;
  };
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
            onClick={() => onOpen(s.card)}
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
    </div>
  );
}
