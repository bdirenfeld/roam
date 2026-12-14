"use client";

/**
 * The phone day laid out like Outlook (28 Nov 2026, Brennan; clickable mock approved:
 * https://claude.ai/artifact/LbFYCDN84q6wCu3xMMHhHL).
 *
 * Round 2, the same day ("This looks super cluttered. Has Outlook kind of solved this?"):
 * filled blocks with no outlines, small quiet text, the address only on a long block, and
 * travel as a slim dashed strip rather than a box — the way Outlook and Google Calendar keep a
 * busy day calm. He kept the icon and the map pin's number on every block ("I still think you
 * need the numbers and the icon"). Empty time stays empty: no "free" labels. Booked blocks are a
 * shade deeper with a slim bar; the rest a pale fill.
 *
 * Round 3 (mock approved the same day): press and hold a block, drag, let go — it moves in
 * 15-minute steps and the toast offers Undo (the time sheet's own save). A tap on empty time
 * opens the regular Add sheet at that time. A travel strip opens the one travel card.
 */
import { useEffect, useRef, useState } from "react";
import { travelHeading } from "@/lib/day/dayFlow";
import type { Card } from "@/types/database";
import { layoutDay, hourLabel, canMove, movedTimes, minAt } from "@/lib/day/dayGrid";
import { formatTimeValue } from "@/lib/formatTime";
import { gridTimes } from "@/lib/cardTime";
import { getGlyphHTML } from "@/lib/mapPins";
import { getMaterialIconHTML } from "@/lib/mapPins";
import { cardTitle } from "@/lib/cardTitle";
import { isTravelLeg, legTitle, legSubtitle, iconSubType, legModeWord } from "@/lib/travel/leg";
import { streetAndTown } from "@/lib/week/cardText";
import { noteLead } from "@/lib/noteLead";

/** One hour's height (the mock's 40 px). */
const HOUR = 40;
/** The air band's label sits under the flight's half-hour card, which now starts the band (5 Dec 2026). */
const LABEL_BELOW_CARD = HOUR / 2 + 4;
/** The time rail's width, labels included. */
// 42, was 52 (28 Nov 2026, Brennan: "does the hour view need to be shifted to the left?"): the
// labels sat 17 px in from the map's edge; now the widest, "10 AM", lines up with it.
const RAIL = 42;
/** A block this tall (90 min) or more shows where under its name. */
const TWO_LINES = 60;
const INK = "#1A1A2E";

/** "At the airport · 2 h before" and "Leave home 12:10 PM" (lib/flights/homeLegs homeBands), minutes of the day. */
export interface AirStrip { from: number; to: number; kind: "drive" | "airport" | "bags"; label: string | null; card: Card }

/** A flight in the air on this day, minutes of the day (lib/week/flightTime flightBands). */
export interface AirBand { from: number; to: number; takeoff: boolean; card: Card; dest: string; via?: string }

/** A run of travel legs, as the list joins them ("Leave for Florence", "Back to Villa"). */
export interface GridTravel { cards: Card[]; startMin: number; endMin: number | null; dest: string; leave: boolean; back?: boolean }

const hhmm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}:00`;

function subLine(card: Card): string | null {
  const det = (card.details ?? {}) as Record<string, unknown>;
  if (isTravelLeg(card)) return legSubtitle(card);
  const from = typeof det.origin_airport === "string" ? det.origin_airport : null;
  const to = typeof det.arriving_at === "string" ? det.arriving_at : null;
  if (from && to) return `${from} → ${to}`;
  if (card.place) return streetAndTown(card.place.address) || null;
  return noteLead(typeof det.notes === "string" ? det.notes : null);
}

const icon = (sub: string | null, size: number) => (
  <span
    aria-hidden="true"
    className="flex-none flex items-center"
    style={{ color: "rgba(26,26,46,0.45)" }}
    // eslint-disable-next-line react/no-danger
    dangerouslySetInnerHTML={{ __html: getMaterialIconHTML(sub, size) }}
  />
);

type Slot = { kind: "card"; card: Card } | { kind: "travel"; travel: GridTravel };

/** Hold this long before a block lifts to move (Outlook's press-and-hold). */
const LIFT_MS = 380;
/** A finger that travels this far before the lift is scrolling, not holding. */
const SLOP = 8;

export default function DayGrid({ cards, travel = [], cardNumberById, onCardTap, onTravelTap, onMove, onEmptyTap, strips = [], air = [] }: {
  cards: Card[];
  /** Flights as the desktop week draws them (28 Nov 2026, "the phone view [doesn't have] the shaded
   *  in the air time"): a grey band takeoff to landing, the flight's card at its takeoff (5 Dec 2026). */
  air?: AirBand[];
  /** Before a flight, as the desktop week draws it (28 Nov 2026, Brennan: "you can't see the drive
   *  and all that stuff that you see on the desktop view on the mobile"). */
  strips?: AirStrip[];
  travel?: GridTravel[];
  cardNumberById?: Map<string, number>;
  /** Omit (guest read-only) to draw the blocks as plain surfaces. */
  onCardTap?: (card: Card) => void;
  /** A tap on a travel strip: the one travel card for the run (TravelSheet). */
  onTravelTap?: (t: GridTravel) => void;
  /** Press, hold and drag a block (28 Nov 2026, mock approved): its new "HH:MM" times. */
  onMove?: (card: Card, start: string, end: string | null) => void;
  /** A tap on empty time: the quarter hour under the finger, in minutes from midnight. */
  onEmptyTap?: (min: number) => void;
}) {
  // Press-and-drag: the block lifts after a hold, follows the finger, snaps to 15 minutes.
  const [drag, setDrag] = useState<{ id: string; dy: number } | null>(null);
  const press = useRef<{ id: string; y: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  const lifted = useRef(false);
  const swallowClick = useRef(false);
  const box = useRef<HTMLDivElement>(null);
  // While a block is lifted the page must not scroll under it: a non-passive touchmove.
  useEffect(() => {
    const el = box.current;
    if (!el || !onMove) return;
    const stop = (e: TouchEvent) => { if (lifted.current) e.preventDefault(); };
    el.addEventListener("touchmove", stop, { passive: false });
    return () => el.removeEventListener("touchmove", stop);
  }, [onMove]);
  const endPress = () => { if (press.current) clearTimeout(press.current.timer); press.current = null; };
  // Travel runs go through the same layout as stops, as cards with the run's times.
  const slots = new Map<string, Slot>();
  const timed: (Card | (Card & { __travel: true }))[] = [];
  // A flight with a band sits at its TAKEOFF for half an hour, as on the week (5 Dec 2026, Brennan: "2:45 ... but that's when you land"). The band's label moves below it.
  const banded = new Set(air.map((b) => b.card.id));
  for (const c of cards) {
    slots.set(c.id, { kind: "card", card: c });
    const land = banded.has(c.id) ? gridTimes(c).start : null;
    if (land) {
      const m = Number(land.slice(0, 2)) * 60 + Number(land.slice(3, 5));
      timed.push({ ...c, start_time: land, end_time: hhmm(Math.min(m + 30, 24 * 60 - 1)) });
    } else timed.push(c);
  }
  travel.forEach((t, i) => {
    const id = `travel-${i}`;
    slots.set(id, { kind: "travel", travel: t });
    timed.push({ ...t.cards[0], id, start_time: hhmm(t.startMin), end_time: t.endMin !== null ? hhmm(t.endMin) : null, details: {}, place: null } as unknown as Card);
  });
  const laid = layoutDay(timed);
  // The day reaches back to the start of the airport time or the drive, when that is earlier.
  const fromHour = Math.min(laid.fromHour, ...strips.map((s) => Math.floor(s.from / 60)), ...air.map((b) => Math.floor(b.from / 60)));
  // ...and on to the end of the time in the air (13 Dec 2026, his phone): a red-eye's band ran to midnight
  // past an 11 PM grid and covered what came after it, the "Night in transit" line included.
  const toHour = Math.max(laid.toHour, ...air.map((b) => Math.min(24, Math.ceil(b.to / 60))));
  const grid = { ...laid, fromHour, toHour };
  const hours: number[] = [];
  for (let h = grid.fromHour; h <= grid.toHour; h++) hours.push(h);
  const top = (m: number) => (m / 60 - grid.fromHour) * HOUR;
  const place = (col: number, of: number) => ({
    left: `calc(${RAIL + 4}px + (100% - ${RAIL + 4}px) * ${col / of})`,
    width: `calc((100% - ${RAIL + 4}px) / ${of} - ${of > 1 ? 3 : 0}px)`,
  });

  return (
    <div
      ref={box}
      data-testid="day-grid"
      className="relative mt-2.5 mb-4"
      style={{ height: (grid.toHour - grid.fromHour) * HOUR + 6 }}
      // A tap on empty time opens the regular Add sheet at that quarter hour (28 Nov 2026:
      // "should be the same one we've been using for everything else").
      onClick={onEmptyTap ? (e) => {
        if ((e.target as Element).closest("[data-testid=day-grid-block],[data-testid=day-grid-travel],[data-testid=day-grid-air]")) return;
        const r = e.currentTarget.getBoundingClientRect();
        if (e.clientX - r.left < RAIL) return;
        onEmptyTap(minAt(e.clientY - r.top, grid.fromHour, HOUR));
      } : undefined}
    >
      {/* Every line sits exactly on its time, the label centred on it. */}
      {hours.map((h) => (
        <div key={h} data-testid="day-grid-hour" style={{ top: (h - grid.fromHour) * HOUR }} className="absolute left-0 right-0">
          <span className="absolute left-0 text-right text-[10.5px] font-medium tabular-nums leading-none" style={{ width: RAIL - 8, color: "rgba(26,26,46,0.38)", transform: "translateY(-50%)" }}>{hourLabel(h)}</span>
          <span className="absolute right-0 h-px" style={{ left: RAIL, background: "rgba(26,26,46,0.07)" }} />
        </div>
      ))}
      {air.map((b) => {
        // The whole band opens the flight (13 Dec 2026, Brennan: "you should be able to click on the 'in the
        // air' or 'lands' in order to open up the flight card"). A tap here once also opened the Add sheet.
        const openFlight = onCardTap ? (e: { stopPropagation(): void }) => { e.stopPropagation(); onCardTap(b.card); } : undefined;
        return (
        <div key={`air-${b.card.id}-${b.from}`} data-testid="day-grid-air" className={`absolute right-0${openFlight ? " cursor-pointer" : ""}`}
          onClick={openFlight}
          style={{ left: RAIL + 4, top: top(b.from), height: Math.max(top(b.to) - top(b.from), 14), background: "#F5F5F7" }}>
          {(() => {
            const Tag = (onCardTap ? "button" : "span") as "button";
            return (
              <Tag type={onCardTap ? "button" : undefined} onClick={openFlight}
                style={{ color: "#5E6070", top: LABEL_BELOW_CARD }} data-air-label="1"
                className="absolute left-1.5 flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10.5px] font-medium max-w-[calc(100%-12px)] truncate"
                >
                <span aria-hidden="true" className="inline-flex flex-shrink-0" dangerouslySetInnerHTML={{ __html: getGlyphHTML("flight", 11) }} />
                <span className="truncate">In the air · to {b.dest}{b.via ? ` · via ${b.via}` : ""}</span>
              </Tag>
            );
          })()}
          {/* When you land (13 Dec 2026, his phone): the red-eye's Sunday was a grey band to 6:30 AM that
              never said so. At the band's foot, once there is room under the "In the air" label. */}
          {b.to < 24 * 60 && top(b.to) - top(b.from) >= 56 && (
            <span data-testid="day-grid-lands" role={openFlight ? "button" : undefined} className="absolute left-1.5 bottom-1 flex items-center gap-1 px-1.5 py-0.5 text-[10.5px] font-semibold max-w-[calc(100%-12px)] truncate" style={{ color: "#5E6070" }}>
              <span aria-hidden="true" className="inline-flex flex-shrink-0" dangerouslySetInnerHTML={{ __html: getGlyphHTML("flight_land", 11) }} />
              <span className="truncate">Lands {b.dest} · {formatTimeValue(hhmm(b.to))}</span>
            </span>
          )}
        </div>
        );
      })}
      {strips.map((s) => (
        <div key={`strip-${s.card.id}-${s.kind}-${s.from}`} data-testid="day-grid-strip" data-kind={s.kind} aria-hidden={!s.label || undefined}
          className="absolute right-0 rounded-[6px] overflow-hidden"
          style={{
            left: RAIL + 4, top: top(s.from) + 1, height: Math.max(top(s.to) - top(s.from), 14) - 2,
            ...(s.kind === "drive"
              ? { background: "#EEF3F8", boxShadow: "inset 3px 0 0 #9DB5D3" }
              : { background: "repeating-linear-gradient(135deg, #F7F7F9 0 6px, #EFEFF3 6px 8px)" }),
          }}>
          {s.label && (
            <span className="absolute left-2 top-0.5 text-[10.5px] font-medium truncate max-w-[calc(100%-12px)]" style={{ color: "rgba(26,26,46,0.55)" }}>
              {s.kind === "drive" ? "🚗 " : ""}{s.label}
            </span>
          )}
        </div>
      ))}
      {hours.slice(0, -1).map((h) => (
        <div key={`half-${h}`} data-testid="day-grid-half" aria-hidden="true" className="absolute right-0" style={{ left: RAIL, top: (h - grid.fromHour + 0.5) * HOUR, borderTop: "1px dashed rgba(26,26,46,0.05)" }} />
      ))}
      {grid.items.map(({ card: item, start, end, col, of }) => {
        const slot = slots.get(item.id)!;
        const y = top(start);
        if (slot.kind === "travel") {
          // Travel: a slim dashed strip down the left edge, one quiet line of text.
          const t = slot.travel;
          const modes = Array.from(new Set(t.cards.map((c) => legModeWord(c.details).toLowerCase()).filter(Boolean))).join(" + ");
          const label = `${travelHeading(t.leave, t.back ?? false, t.dest)}${modes ? ` · ${modes}` : ""}`;
          const open = onTravelTap ? () => onTravelTap(t) : onCardTap ? () => onCardTap(t.cards[0]) : undefined;
          const Tag = (open ? "button" : "div") as "button";
          return (
            <Tag key={item.id} type={open ? "button" : undefined} data-testid="day-grid-travel"
              onClick={open}
              className="absolute text-left overflow-hidden flex items-start gap-1 pl-2.5"
              style={{ top: y + 1, height: Math.max(top(end) - y, 16) - 2, ...place(col, of), borderLeft: "2px dashed rgba(26,26,46,0.22)" }}>
              {icon(iconSubType(t.cards[0]), 13)}
              <span className="truncate text-[11px] font-medium leading-[1.3] pt-px" style={{ color: "rgba(26,26,46,0.5)" }}>{label}</span>
            </Tag>
          );
        }
        const card = slot.card;
        const height = Math.max(top(end) - y, 18);
        const two = height >= TWO_LINES;
        const booked = card.confirmed === true;
        const num = cardNumberById?.get(card.id);
        const title = isTravelLeg(card) ? legTitle(card) : cardTitle(card);
        const sub = two ? subLine(card) : null;
        const Tag = (onCardTap ? "button" : "div") as "button";
        const movable = !!onMove && canMove(card);
        const dragging = drag?.id === card.id;
        const moved = dragging ? movedTimes(card, (drag.dy / HOUR) * 60) : null;
        return (
          <Tag
            key={card.id}
            type={onCardTap ? "button" : undefined}
            data-testid="day-grid-block"
            data-card-id={card.id}
            data-booked={booked ? "1" : "0"}
            data-lifted={dragging ? "1" : undefined}
            onClick={onCardTap ? () => { if (swallowClick.current) { swallowClick.current = false; return; } onCardTap(card); } : undefined}
            onContextMenu={movable ? (e) => e.preventDefault() : undefined}
            onPointerDown={movable ? (e) => {
              if (e.button !== 0) return;
              const target = e.currentTarget;
              const pid = e.pointerId;
              endPress();
              press.current = { id: card.id, y: e.clientY, timer: setTimeout(() => {
                lifted.current = true;
                swallowClick.current = true;
                try { target.setPointerCapture(pid); } catch { /* the pointer is gone */ }
                navigator.vibrate?.(10);
                setDrag({ id: card.id, dy: 0 });
              }, LIFT_MS) };
            } : undefined}
            onPointerMove={movable ? (e) => {
              const p = press.current;
              if (!p || p.id !== card.id) return;
              const dy = e.clientY - p.y;
              if (!lifted.current) { if (Math.abs(dy) > SLOP) endPress(); return; }
              setDrag({ id: card.id, dy });
            } : undefined}
            onPointerUp={movable ? (e) => {
              const p = press.current;
              endPress();
              if (!lifted.current || !p) return;
              lifted.current = false;
              // The click that follows a drop is swallowed; never the next real tap.
              setTimeout(() => { swallowClick.current = false; }, 60);
              setDrag(null);
              const to = movedTimes(card, ((e.clientY - p.y) / HOUR) * 60);
              if (to) onMove!(card, to.start, to.end);
            } : undefined}
            onPointerCancel={movable ? () => { endPress(); lifted.current = false; swallowClick.current = false; setDrag(null); } : undefined}
            // 4 px corners, was 7 (9 Dec 2026, Brennan: "the corners seem a bit too rounded").
            className={`absolute text-left overflow-hidden rounded-[4px] flex ${two ? "flex-col gap-px pt-1 pb-1" : "items-center"} pl-2 pr-2 active:brightness-95`}
            style={{
              top: y + 1, height: height - 2, ...place(col, of),
              background: booked ? "#E7E5DE" : "#F3F2EE",
              boxShadow: dragging ? "0 6px 18px rgba(26,26,46,0.22)" : booked ? "inset 3px 0 0 rgba(26,26,46,0.35)" : "none",
              color: INK,
              ...(movable ? { WebkitTouchCallout: "none", userSelect: "none" } as const : {}),
              ...(dragging ? { transform: `translateY(${drag.dy}px) scale(1.02)`, zIndex: 5, overflow: "visible" } : {}),
            }}
          >
            {dragging && (
              <span data-testid="day-grid-drag-time" className="absolute -top-[18px] left-1 text-[11px] font-semibold px-1.5 rounded-md tabular-nums"
                style={{ background: INK, color: "#fff" }}>
                {formatTimeValue(moved ? `${moved.start}:00` : card.start_time!)}
              </span>
            )}
            <span className="flex items-center gap-[5px] min-w-0 text-[12px] leading-[1.3]" style={{ fontWeight: booked ? 600 : 500 }}>
              {icon(iconSubType(card), 14)}
              {num != null && <span className="flex-none font-medium" style={{ color: "rgba(26,26,46,0.45)" }}>{num} ·</span>}
              <span className="truncate">{title}</span>
            </span>
            {sub && <span className="truncate text-[11px] pl-[19px]" style={{ color: "rgba(26,26,46,0.55)" }}>{sub}</span>}
          </Tag>
        );
      })}
    </div>
  );
}
