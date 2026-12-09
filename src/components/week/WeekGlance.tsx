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
import { glanceDays, glanceHours, glanceWindow, stackStops, type GlanceDay } from "@/lib/week/glance";
import { PIN_COLORS, getMaterialIconHTML } from "@/lib/mapPins";
import { fmt12 } from "@/lib/week/layout";

// The computer week's colours (WeekBoard): ship blue and its ink, the flight grey and its ink.
const SHIP_BLUE = "#EAF2FB";
const SHIP_INK = "#4A6F9E";
const AIR_GREY = "#F5F5F7";
const AIR_INK = "#5E6070";
const INK = "#1A1A2E";
const HEAD_H = 34;
const GUTTER_W = 22;
const LINE = 12;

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
  // Opening a card hides the week until the phone is turned upright again.
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => { if (!sideways) setDismissed(false); }, [sideways]);
  const open = forceOpen || (enabled && sideways && !dismissed);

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

  const [page, setPage] = useState(0);
  useEffect(() => { if (!open) setPage(0); }, [open]);
  const vp = useViewport(open);
  const glance = useMemo(() => (all ? glanceDays(days, all, tripEnd) : null), [all, days, tripEnd]);

  // A sideways swipe moves a week.
  const touch = useRef<{ x: number; y: number } | null>(null);

  if (!open || !mounted) return null;

  const win = glanceWindow(days, dayId, page);
  const shown = glance ? win.days.map((d) => glance.find((g) => g.day.id === d.id)!).filter(Boolean) : [];
  const { from, to } = glanceHours(shown);
  const w = vp.w || window.innerWidth, h = vp.h || window.innerHeight;
  const pph = (h - HEAD_H) / (to - from);
  const colW = (w - GUTTER_W - 24) / Math.max(1, win.days.length);
  const cpl = Math.max(8, Math.floor((colW - 18) / 5.6));
  const y = (m: number) => (m / 60 - from) * pph;
  const hours: number[] = []; for (let hr = from + 1; hr < to; hr++) hours.push(hr);
  const openCard = (c: Card | null) => { if (!c) return; setDismissed(true); onOpenCard(c); };
  const step = (n: number) => {
    const target = win.page + n;
    if (target < 0 || target >= win.pages) return;
    setPage((p) => p + n);
  };

  return createPortal(
    <div
      data-testid="week-glance"
      role="dialog"
      aria-label="This week"
      className="fixed inset-0 z-[95] bg-white flex flex-col select-none"
      style={{ color: INK, paddingLeft: "max(env(safe-area-inset-left), 4px)", paddingRight: "max(env(safe-area-inset-right), 8px)" }}
      onTouchStart={(e) => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
      onTouchEnd={(e) => {
        const t0 = touch.current; touch.current = null;
        if (!t0) return;
        const dx = e.changedTouches[0].clientX - t0.x, dy = e.changedTouches[0].clientY - t0.y;
        if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) step(dx < 0 ? 1 : -1);
      }}
    >
      {/* Day headers: date, then the port, "At sea" or the day's name. */}
      <div className="flex flex-none border-b" style={{ height: HEAD_H, borderColor: "rgba(26,26,46,0.10)" }}>
        <div className="flex-none flex flex-col items-center justify-center" style={{ width: GUTTER_W }}>
          {win.pages > 1 && (
            <>
              <button type="button" aria-label="Previous week" disabled={win.page === 0} onClick={() => step(-1)} className="relative text-[13px] leading-none disabled:opacity-20 px-1">‹<span className="absolute -inset-2" /></button>
              <button type="button" aria-label="Next week" disabled={win.page >= win.pages - 1} onClick={() => step(1)} className="relative text-[13px] leading-none disabled:opacity-20 px-1">›<span className="absolute -inset-2" /></button>
            </>
          )}
        </div>
        {win.days.map((d, i) => {
          const g = shown[i];
          const date = new Date(d.date + "T00:00:00");
          const port = g?.subtitleKind === "port" || g?.subtitleKind === "sea";
          return (
            <div key={d.id} className="flex-1 min-w-0 px-1.5 pt-1 border-l" style={{ borderColor: "rgba(26,26,46,0.08)", background: d.id === dayId ? "#F3EFE4" : undefined }}>
              <div className="text-[11px] font-bold leading-[13px] whitespace-nowrap">
                {date.toLocaleDateString("en-GB", { weekday: "short" })} {date.getDate()}
              </div>
              {g?.subtitle && (
                <div className="text-[9.5px] font-semibold leading-[13px] truncate" style={{ color: port ? SHIP_INK : "#8A8A99" }}>
                  {g.subtitleKind === "port" ? "⚓ " : ""}{g.subtitle}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="flex-1 relative flex min-h-0">
        <div className="flex-none relative" style={{ width: GUTTER_W }}>
          {hours.map((hr) => (
            <div key={hr} className="absolute right-1 text-[8.5px]" style={{ top: y(hr * 60) - 5, color: "#A0A0AE" }}>{hr > 12 ? hr - 12 : hr}</div>
          ))}
        </div>
        {!glance ? (
          <div className="flex-1 flex items-center justify-center text-[12px]" style={{ color: "#8A8A99" }}>Loading the week…</div>
        ) : (
          <div className="flex-1 flex relative min-w-0">
            {shown.map((g) => (
              <Column key={g.day.id} g={g} pph={pph} from={from} to={to} hours={hours} y={y} cpl={cpl} onOpen={openCard} />
            ))}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

function tint(c: string, strong: boolean) {
  return `color-mix(in srgb, ${c} ${strong ? 16 : 11}%, white)`;
}

function Column({ g, pph, from, to, hours, y, cpl, onOpen }: { g: GlanceDay; pph: number; from: number; to: number; hours: number[]; y: (m: number) => number; cpl: number; onOpen: (c: Card | null) => void }) {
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
  return (
    <div className="flex-1 min-w-0 relative border-l overflow-hidden" style={{ borderColor: "rgba(26,26,46,0.08)" }}>
      {/* On the ship, pale blue; "Sails 6pm" where the port ends. */}
      {g.ship.map((b) => (
        <div key={`s${b.start}`} className="absolute left-0 right-0" style={{ ...clip(b.start, b.end), background: SHIP_BLUE }}>
          {b.label && (
            <button type="button" onClick={() => onOpen(b.card)} className="absolute left-2 top-[3px] text-[9px] font-semibold leading-[11px] text-left" style={{ color: SHIP_INK }}>⚓ {b.label}</button>
          )}
        </div>
      ))}
      {hours.map((hr) => <div key={hr} className="absolute left-0 right-0 border-t" style={{ top: y(hr * 60), borderColor: "rgba(26,26,46,0.05)" }} />)}
      {/* In the air: the grey band, takeoff and where it lands. */}
      {g.air.map((b) => (
        <button
          type="button"
          key={`a${b.start}`}
          onClick={() => onOpen(b.card)}
          className="absolute left-0 right-0 text-left"
          style={{ ...clip(b.start, b.end), background: `repeating-linear-gradient(135deg, ${AIR_GREY} 0 6px, #ECECF0 6px 8px)`, borderTop: "1px dashed #C9C9D2", borderBottom: "1px dashed #C9C9D2" }}
        >
          {b.label && clip(b.start, b.end).height >= 14 && (
            <span className="absolute left-2 right-1 top-[3px] text-[9.5px] font-semibold leading-[12px]" style={{ color: AIR_INK }}>✈ {b.label}</span>
          )}
        </button>
      ))}
      {/* Travel: a dotted line down the left edge; a label only when long or going home. */}
      {g.legs.map((l) => {
        const top = y(l.start), ht = Math.max(4, y(l.end) - top);
        const twoLines = !!l.label && l.label.length > cpl && ht >= 22;
        const want = l.label && l.end - l.start >= 45 ? top + Math.max(1, ht / 2 - (twoLines ? 10 : 5)) : top + 1;
        const lt = l.label ? labelTop(want, twoLines ? 21 : 11) : null;
        return (
          <button type="button" key={l.card.id} onClick={() => onOpen(l.card)} aria-label={l.label ?? "Travel"} className="absolute left-0 right-0" style={{ top, height: Math.max(ht, 10) }}>
            <span className="absolute left-[3px] top-0" style={{ height: ht, borderLeft: "2px dotted #B8B8C4" }} />
            {l.label && lt !== null && (
              <span className="absolute left-2 right-0.5 flex gap-[3px] items-start text-[8.5px] font-semibold leading-[10px] text-left" style={{ top: lt! - top, color: "#6B6B7B" }}>
                <span className="flex-none" style={{ color: "#A0A0AE" }} dangerouslySetInnerHTML={{ __html: getMaterialIconHTML(l.icon, 10) }} />
                <span className={twoLines ? "" : "truncate"}>{l.label}</span>
              </span>
            )}
          </button>
        );
      })}
      {/* Stops. */}
      {placed.map(({ stop: s, top, height, lines, showTime }) => {
        const c = s.kind === "note" ? null : PIN_COLORS[s.kind];
        const covered = !s.inset && placed.some((p) => p.stop.inset && p.stop.start >= s.start && p.stop.start < s.end);
        return (
          <button
            type="button"
            key={s.card.id}
            onClick={() => onOpen(s.card)}
            className="absolute rounded-[4px] overflow-hidden text-left px-1"
            style={{
              top, height,
              left: s.inset ? "48%" : 11, right: 2,
              zIndex: s.inset ? 2 : 1,
              boxShadow: s.inset ? "0 0 0 2px #fff" : undefined,
              background: c ? tint(c, s.inset || s.end - s.start < 180) : "#F3EFE4",
              border: `1px ${s.open ? "dashed" : "solid"} ${c ? `color-mix(in srgb, ${c} 28%, white)` : "rgba(26,26,46,0.12)"}`,
              borderLeft: `3px solid ${c ?? "rgba(26,26,46,0.4)"}`,
              paddingTop: showTime ? 2 : 1,
              paddingRight: covered ? "54%" : undefined,
            }}
          >
            {showTime && <div className="text-[9px] font-medium leading-[12px]" style={{ color: "#6B6B7B" }}>{fmt12(s.start)}</div>}
            <div
              className="text-[10px] font-semibold leading-[12px]"
              style={lines > 1 ? { display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: lines, overflow: "hidden" } : { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}
            >
              {s.name}
            </div>
          </button>
        );
      })}
    </div>
  );
}
