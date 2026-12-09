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
import { iconSubType } from "@/lib/travel/leg";
import { hourLabel } from "@/lib/day/dayGrid";
import { fmt12, toMin } from "@/lib/week/layout";

// The computer week's colours (WeekBoard): ship blue and its ink, the flight grey and its ink.
const SHIP_BLUE = "#EAF2FB";
const SHIP_INK = "#4A6F9E";
const AIR_GREY = "#F5F5F7";
const AIR_INK = "#5E6070";
const INK = "#1A1A2E";
const HEAD_H = 36;
const GUTTER_W = 42; // the day view's rail: "10 AM" fits
const LINE = 16;
/** Days on screen at once; the rest are a sideways scroll away. Four left side-by-side stops at
 * 90 px ("Vernazz…"), 9 Dec 2026. */
const DAYS_ON_SCREEN = 3.5; // the half day showing says "there is more this way"
/** Hours never squeeze below this; the week scrolls up and down instead. */
const MIN_PPH = 40;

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
  const pph = Math.max(MIN_PPH, (h - HEAD_H) / (to - from));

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

  const cpl = Math.max(8, Math.floor((colW - 36) / 6.4));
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
              const date = new Date(g.day.date + "T00:00:00");
              const port = g.subtitleKind === "port" || g.subtitleKind === "sea";
              return (
                <div key={g.day.id} className="flex-none px-1.5 pt-1 border-l" style={{ width: colW, borderColor: "rgba(26,26,46,0.08)", background: g.day.id === dayId ? "#F3EFE4" : undefined }}>
                  <div className="flex items-baseline gap-1 leading-[16px] whitespace-nowrap">
                    <span className="text-[9.5px] font-semibold uppercase tracking-[0.06em]" style={{ color: "#8A8A99" }}>{date.toLocaleDateString("en-GB", { weekday: "short" })}</span>
                    <span
                      className="text-[14px] font-semibold tabular-nums inline-flex items-center justify-center"
                      style={g.day.date === today ? { background: INK, color: "#fff", borderRadius: 999, minWidth: 20, height: 18, padding: "0 4px" } : undefined}
                    >{date.getDate()}</span>
                    <span className="text-[9.5px] font-medium" style={{ color: "#8A8A99" }}>{date.toLocaleDateString("en-GB", { month: "short" })}</span>
                  </div>
                  {g.subtitle && (
                    <div className="text-[9.5px] font-semibold leading-[13px] truncate" style={{ color: port ? SHIP_INK : "#8A8A99" }}>
                      {g.subtitleKind === "port" ? "⚓ " : ""}{g.subtitle}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {!glance ? (
            <div className="flex items-center justify-center text-[12px]" style={{ height: h - HEAD_H, width: w, color: "#8A8A99" }}>Loading the week…</div>
          ) : (
            <div className="flex" style={{ height: gridH + 8 }}>
              {/* The hours stick to the left while the days scroll past. */}
              <div className="sticky left-0 z-[3] flex-none relative bg-white" style={{ width: GUTTER_W }}>
                {hours.map((hr) => (
                  <div key={hr} className="absolute right-2 text-[10.5px] font-medium tabular-nums leading-none whitespace-nowrap" style={{ top: y(hr * 60), transform: "translateY(-50%)", color: "rgba(26,26,46,0.38)" }}>{hourLabel(hr)}</div>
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
    <div className="h-full relative border-l overflow-hidden" style={{ borderColor: "rgba(26,26,46,0.06)" }}>
      {/* On the ship, pale blue; "Sails 6pm" where the port ends. */}
      {g.ship.map((b) => (
        <div key={`s${b.start}`} className="absolute left-0 right-0" style={{ ...clip(b.start, b.end), background: SHIP_BLUE }}>
          {b.label && (
            <button type="button" onClick={() => onOpen(b.card)} className="absolute left-2 top-[3px] text-[10.5px] font-medium leading-[13px] text-left" style={{ color: SHIP_INK }}>⚓ {b.label}</button>
          )}
        </div>
      ))}
      {hours.map((hr) => <div key={hr} className="absolute left-0 right-0 h-px" style={{ top: y(hr * 60), background: "rgba(26,26,46,0.07)" }} />)}
      {hours.map((hr) => <div key={`h${hr}`} aria-hidden="true" className="absolute left-0 right-0" style={{ top: y(hr * 60 - 30), borderTop: "1px dashed rgba(26,26,46,0.05)" }} />)}
      {/* In the air: the day view's grey band and its pill. */}
      {g.air.map((b) => (
        <button type="button" key={`a${b.start}`} onClick={() => onOpen(b.card)} className="absolute left-0 right-0 text-left" style={{ ...clip(b.start, b.end), background: AIR_GREY }}>
          {b.label && clip(b.start, b.end).height >= 16 && (
            <span className="absolute left-1.5 top-[3px] flex items-center gap-1 max-w-[calc(100%-12px)] text-[10.5px] font-medium leading-[13px]" style={{ color: AIR_INK }}>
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
            <span className="absolute left-[4px] top-0" style={{ height: ht, borderLeft: "2px dashed rgba(26,26,46,0.22)" }} />
            {l.label && lt !== null && (
              <span className="absolute left-3 right-0.5 flex gap-1 items-center text-[10.5px] font-medium leading-[14px] text-left" style={{ top: lt! - top, color: "rgba(26,26,46,0.5)" }}>
                <span className="flex-none flex items-center" style={{ color: "rgba(26,26,46,0.45)" }} dangerouslySetInnerHTML={{ __html: getMaterialIconHTML(l.icon, 12) }} />
                <span className="truncate">{l.label}</span>
              </span>
            )}
          </button>
        );
      })}
      {/* Stops, as the day view's blocks. */}
      {placed.map(({ stop: s, top, height, lines, showTime }) => {
        const booked = s.card.confirmed === true;
        const covered = !s.inset && placed.some((p) => p.stop.inset && p.stop.start >= s.start && p.stop.start < s.end);
        const picked = pickedId === s.card.id;
        return (
          <button
            type="button"
            key={s.card.id}
            onClick={() => onOpen(s.card)}
            className="absolute rounded-[4px] overflow-hidden text-left pl-2 pr-1.5 active:brightness-95"
            style={{
              top: top + 1, height: height - 2,
              left: s.inset ? "50%" : 12, right: 3,
              zIndex: s.inset ? 2 : 1,
              background: booked ? "#E7E5DE" : "#F3F2EE",
              boxShadow: [booked ? "inset 3px 0 0 rgba(26,26,46,0.45)" : "inset 3px 0 0 rgba(26,26,46,0.16)", picked ? `0 0 0 2px ${INK}` : s.inset ? "0 0 0 2px #fff" : null].filter(Boolean).join(", ") || undefined,
              paddingTop: lines > 1 || showTime ? 3 : 0,
              paddingRight: covered ? "52%" : undefined,
              color: INK,
              display: lines > 1 || showTime ? "block" : "flex",
              alignItems: "center",
            }}
          >
            <span className="flex items-start gap-[4px] min-w-0 text-[12px] leading-[16px]" style={{ fontWeight: booked ? 600 : 500 }}>
              <span aria-hidden="true" className="flex-none flex items-center h-4" style={{ color: "rgba(26,26,46,0.45)" }} dangerouslySetInnerHTML={{ __html: getMaterialIconHTML(iconSubType(s.card), 13) }} />
              <span
                className="min-w-0"
                style={lines > 1 ? { display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: lines, overflow: "hidden" } : { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}
              >
                {s.name}
              </span>
            </span>
            {showTime && <span className="block truncate text-[11px] leading-[15px] pl-[17px]" style={{ color: "rgba(26,26,46,0.55)" }}>{s.end > s.start ? `${fmt12(s.start)} – ${fmt12(s.end)}` : fmt12(s.start)}</span>}
          </button>
        );
      })}
    </div>
  );
}
