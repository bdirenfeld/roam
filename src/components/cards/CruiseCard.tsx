"use client";

/**
 * The cruise cards (5 Dec 2026, Brennan approved mock v2): boarding shows the
 * voyage at a glance, getting off shows the last morning step by step. Same
 * family as the flight's boarding pass (FlightPass) and the car voucher.
 * Logic: lib/cruise/voyage; the ship's photo: lib/cruise/shipPhoto.
 */

import { useEffect, useState } from "react";
import type { Card } from "@/types/database";
import { createClient } from "@/lib/supabase/client";
import { formatTimeValue } from "@/lib/formatTime";
import { passDate } from "@/lib/flights/pass";
import { morningOf, placeLabels, routeArrows, routeView, voyageOf, type MorningStep } from "@/lib/cruise/voyage";
import { PassText } from "./FlightPass";
import { BookedTag } from "./CardBadges";

const INK = "#1A1A2E";
const CAP = "rgba(26,26,46,0.55)";
const BLUE = "#2E6FA8";
const AMBER = "#B0541F";
type D = { id: string; date: string };

/** Every card on the trip, with its place: the voyage is read from them. */
export function useTripCruise(tripId: string | null | undefined, enabled: boolean): Card[] {
  const [cards, setCards] = useState<Card[]>([]);
  useEffect(() => {
    if (!enabled || !tripId) return;
    let off = false;
    createClient().from("cards").select("*, place:places(*)").eq("trip_id", tripId).not("archived", "is", true)
      .then(({ data }) => { if (!off) setCards((data ?? []) as unknown as Card[]); });
    return () => { off = true; };
  }, [tripId, enabled]);
  return cards;
}

const t12 = (t: string | null) => (t ? formatTimeValue(t) : null);
/** Booked, as the other cards say it. No ship photo (5 Dec 2026, Brennan: "do we really need the pic of the ship"). */
const Booked = ({ on }: { on: boolean }) => (on ? <p className="mt-2"><BookedTag size="sheet" /></p> : null);

export function CruiseTop({ line, role }: { line: string | null; role: "board" | "disembark" }) {
  return (
    <p data-testid="cruise-top" className="flex items-center gap-1 text-[12px] font-bold uppercase tracking-wide pr-10" style={{ color: BLUE }}>
      <span aria-hidden="true">⚓</span>{line ? `${line} · ` : "Cruise · "}{role === "board" ? "Boarding" : "Getting off"}
    </p>
  );
}

function Strip({ items, readOnly, onSave, top = true }: { items: [string, string, string | null][]; readOnly: boolean; onSave: (f: string, v: string | null) => void; top?: boolean }) {
  return (
    <div className={top ? "flex mt-3 pt-2.5" : "flex pt-3"} style={top ? { borderTop: "1.5px dashed rgba(26,26,46,0.15)" } : undefined}>
      {items.map(([field, label, value]) => (
        <div key={field} className="flex-1 min-w-0">
          <p className="text-[10.5px] uppercase tracking-wide" style={{ color: CAP }}>{label}</p>
          {field === "confirmation" && readOnly
            ? <p className="text-[13.5px] font-bold mt-0.5 truncate" style={{ color: INK }}>{value ?? "–"}</p>
            : <PassText label={label.toLowerCase()} value={value} placeholder="Add" plain onSave={readOnly ? undefined : (v) => onSave(field, v || null)} className="block text-[13.5px] font-bold py-3 -my-2.5 min-w-[44px] truncate" style={{ color: INK }} />}
        </div>
      ))}
    </div>
  );
}

export function CruiseBoardBody({ card, days, cards, readOnly, onSave, onTime }: { card: Card; days: D[]; cards: Card[]; readOnly: boolean; onSave: (f: string, v: string | null) => void; onTime?: () => void }) {
  const [routeOpen, setRouteOpen] = useState(false);
  const v = voyageOf(card, days, cards.some((c) => c.id === card.id) ? cards.map((c) => (c.id === card.id ? card : c)) : [...cards, card]);
  const d = (card.details ?? {}) as Record<string, unknown>;
  const W = 335, H = 140;
  const view = routeView(v.stops, W, H, 36);
  const pts = view?.pts ?? [];
  const labelPts = v.roundTrip ? pts.slice(0, -1) : pts;
  // The Mapbox logo (bottom left) and its credit (bottom right) stay readable: no label over them.
  const labels = placeLabels(labelPts, W, H, 6, 12, pts, [[0, H - 26, 92, H], [W - 150, H - 14, W, H]]);
  const token = process.env.NEXT_PUBLIC_MAPBOX_TOKEN;
  // A light map (5 Dec 2026, Brennan: the satellite view "doesn't quite seem on brand"; he liked the
  // first, drawn one). 6 Dec 2026: the same colour streets map as the day, week and full maps
  // (Brennan: "the same map with colors as we do elsewhere"), not the grey light one.
  const mapUrl = view && token ? `https://api.mapbox.com/styles/v1/mapbox/streets-v12/static/${view.lng},${view.lat},${view.zoom},0/${W}x${H}@2x?access_token=${token}` : null;
  const endName = v.stops.length ? v.stops[v.stops.length - 1].name : null;
  const sum = [v.ports ? `${v.ports} port${v.ports === 1 ? "" : "s"}` : null, v.seaDays ? `${v.seaDays} at sea` : null].filter(Boolean).join(" · ");
  const Cap = ({ children }: { children: React.ReactNode }) => <p className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: "#9a9aa8" }}>{children}</p>;
  return (
    <div data-testid="cruise-board">
      <Booked on={card.confirmed === true} />
      {/* Laid out like the flight's boarding pass (5 Dec 2026, Brennan: "the layout of the travel card
          at the top portion is better"): where you get on and off, the nights between, then the strip. */}
      <div data-testid="cruise-pass" className="mt-3 rounded-2xl px-3.5 pt-3.5 pb-3" style={{ background: "#F6F7F9" }}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0" style={{ maxWidth: "40%" }}>
            <p className="text-[21px] font-extrabold leading-tight tracking-tight truncate" style={{ color: INK }}>{v.startName ?? "–"}</p>
            {readOnly || !onTime ? <p className="text-[16px] font-bold mt-2" style={{ color: INK }}>{t12(v.boardTime) ?? "–"}</p> : (
              <button type="button" onClick={onTime} aria-label="Change the boarding time" className="block text-left text-[16px] font-bold mt-2" style={{ color: v.boardTime ? INK : "rgba(26,26,46,0.35)" }}>{t12(v.boardTime) ?? "Set time"}</button>
            )}
            <p className="text-[11px]" style={{ color: CAP }}>Board{v.boardDate ? ` · ${passDate(v.boardDate)}` : ""}</p>
          </div>
          <div className="flex-1 pt-1.5 text-center text-[11px] min-w-0" style={{ color: CAP }}>
            <span data-testid="cruise-nights">{v.nights ? `${v.nights} nights` : " "}</span>
            <div className="relative h-3.5 my-1">
              <div className="absolute inset-x-0 top-[7px] border-t-[1.5px] border-dashed" style={{ borderColor: "#b9b9c4" }} />
              <span className="relative px-1 text-[12px]" style={{ background: "#F6F7F9", color: INK }}>⚓</span>
            </div>
            {v.roundTrip && <span>round trip</span>}
          </div>
          <div className="min-w-0 text-right" style={{ maxWidth: "40%" }}>
            <p className="text-[21px] font-extrabold leading-tight tracking-tight truncate" style={{ color: INK }}>{endName ?? "–"}</p>
            <p className="text-[16px] font-bold mt-2" style={{ color: INK }}>{t12(v.offTime) ?? "–"}</p>
            <p className="text-[11px]" style={{ color: CAP }}>Off{v.offDate ? ` · ${passDate(v.offDate)}` : ""}</p>
          </div>
        </div>
        <div className="flex border-t border-dashed mt-3 pt-2.5" style={{ borderColor: "#d8d8e0" }}>
          <div className="flex-1 min-w-0">
            <Cap>Ship sails</Cap>
            {readOnly ? <p className="text-[13.5px] font-bold" style={{ color: AMBER }}>{t12(v.sails) ?? "–"}</p> : (
              <input type="time" aria-label="When the ship sails" value={v.sails ?? ""} onChange={(e) => onSave("sails_at", e.target.value || null)}
                className="block text-[13.5px] font-bold bg-transparent p-0 border-0 w-full appearance-none [&::-webkit-calendar-picker-indicator]:hidden" style={{ color: v.sails ? AMBER : "rgba(26,26,46,0.35)" }} />
            )}
          </div>
          {([["confirmation", "Booking", v.confirmation], ["suite", "Suite", typeof d.suite === "string" && d.suite ? d.suite : null]] as [string, string, string | null][])
            .filter(([f, , val]) => f === "confirmation" || val || !readOnly)
            .map(([f, label, val]) => (
              <div key={f} className="flex-1 min-w-0">
                <Cap>{label}</Cap>
                {readOnly ? <p className="text-[13.5px] font-bold truncate" style={{ color: INK }}>{val ?? "–"}</p>
                  : <PassText label={label.toLowerCase()} value={val} placeholder="Add" plain onSave={(x) => onSave(f, x || null)} className="block text-[13.5px] font-bold truncate max-w-full" style={{ color: INK }} />}
              </div>
            ))}
        </div>
      </div>


      {/* The route folds to one line, like the flight's Airport row (5 Dec 2026). */}
      {(pts.length > 1 || v.days.length > 1) && (
        <div data-testid="cruise-route-fold" className="mt-2.5 rounded-xl" style={{ background: "#F3F6F9" }}>
          <button type="button" onClick={() => setRouteOpen((o) => !o)} aria-expanded={routeOpen} className="w-full flex items-center gap-2 px-3 py-2.5 text-left">
            <span className="text-[11px] font-bold uppercase tracking-wide flex-shrink-0" style={{ color: BLUE }}>Route</span>
            <span className="flex-1 min-w-0 truncate text-[13px]" style={{ color: INK }}>{sum || "The ports"}</span>
            <span aria-hidden="true" className="text-[15px] transition-transform" style={{ color: BLUE, transform: routeOpen ? "rotate(90deg)" : "none" }}>›</span>
          </button>
          {routeOpen && (
            <div className="px-3 pb-3">
              {pts.length > 1 && (
                <div className="relative rounded-xl overflow-hidden" style={{ background: "#EAF3FA", aspectRatio: `${W} / ${H}` }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {mapUrl && <img src={mapUrl} alt="" className="absolute inset-0 w-full h-full" loading="lazy" data-testid="cruise-route-map" />}
                  <svg viewBox={`0 0 ${W} ${H}`} width="100%" className="relative block" role="img" aria-label={`Route: ${v.stops.map((x) => x.name).join(", ")}`} data-testid="cruise-route">
                    <polyline points={pts.map((q) => `${q.x},${q.y}`).join(" ")} fill="none" stroke={BLUE} strokeWidth={2} strokeDasharray="5 4" strokeLinejoin="round" />
                    {routeArrows(pts).map((r, i) => (
                      <path key={`a${i}`} d="M -4 -4 L 4 0 L -4 4 Z" fill={BLUE} transform={`translate(${r.x} ${r.y}) rotate(${r.deg})`} data-testid="cruise-arrow" />
                    ))}
                    {pts.map((q, i) => (q.ends ? null : <circle key={i} cx={q.x} cy={q.y} r={4} fill={BLUE} />))}
                    {pts.filter((q) => q.ends).map((q, i) => <circle key={`e${i}`} cx={q.x} cy={q.y} r={6} fill={INK} stroke="#fff" strokeWidth={2} />)}
                    {labelPts.map((q, i) => {
                      const l = labels[i];
                      if (!l) return null;
                      return <text key={`t${i}`} x={l.x} y={l.y} textAnchor={l.anchor} fontSize={10} fontWeight={700} fill={INK} stroke="#fff" strokeWidth={3} strokeLinejoin="round" style={{ paintOrder: "stroke" }}>{q.name}</text>;
                    })}
                  </svg>
                </div>
              )}
              {v.days.length > 1 && (
                <>
                  <div className="flex gap-[3px] mt-2.5" data-testid="cruise-days">
                    {v.days.map((x) => (
                      <div key={x.date} className="flex-1 text-center" title={x.kind === "sea" ? `${passDate(x.date)} · at sea` : `${passDate(x.date)} · ${x.name ?? ""}`}>
                        <i className="block h-1.5 rounded" style={{ background: x.kind === "sea" ? "#C9D6E2" : x.kind === "port" ? BLUE : INK }} />
                        <b className="block text-[9.5px] font-semibold mt-1" style={{ color: CAP }}>{Number(x.date.slice(8))}</b>
                      </div>
                    ))}
                  </div>
                  <p className="flex items-center gap-3 text-[11px] mt-1.5" style={{ color: CAP }} data-testid="cruise-days-key">
                    <span className="flex items-center gap-1"><i className="inline-block w-3 h-1.5 rounded" style={{ background: BLUE }} />In port</span>
                    <span className="flex items-center gap-1"><i className="inline-block w-3 h-1.5 rounded" style={{ background: "#C9D6E2" }} />At sea</span>
                    <span className="flex items-center gap-1"><i className="inline-block w-3 h-1.5 rounded" style={{ background: INK }} />On / off</span>
                  </p>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** "set time" until there is one; then the time, tap to change. */
function OffBy({ time, onSave }: { time: string | null; onSave: (v: string | null) => void }) {
  const [open, setOpen] = useState(false);
  if (!open) return (
    <button type="button" onClick={() => setOpen(true)} aria-label="Set when you're off the ship" className="font-bold underline py-3 -my-3" style={{ color: time ? INK : "rgba(26,26,46,0.4)" }}>{t12(time) ?? "set time"}</button>
  );
  return (
    <input type="time" autoFocus aria-label="Off the ship by" defaultValue={time ?? ""} onBlur={(e) => { setOpen(false); onSave(e.target.value || null); }}
      className="inline bg-transparent p-0 border-0 font-bold" style={{ color: INK, width: "7em" }} />
  );
}

function Step({ s, onOpen, readOnly, onSave, onTime }: { s: MorningStep; onOpen?: (id: string) => void; readOnly: boolean; onSave: (f: string, v: string | null) => void; onTime?: () => void }) {
  const dot = s.kind === "flight" ? { borderColor: AMBER, background: AMBER } : s.kind === "night" ? { borderColor: "#9aa7b4", background: "#fff" } : { borderColor: BLUE, background: "#fff" };
  const title = (
    <p className="text-[14px] font-bold" style={{ color: INK }}>
      {s.time && s.kind !== "off" ? `${t12(s.time)} · ` : ""}{s.title}
      {s.kind === "off" && (
        <>
          {" by "}
          {readOnly ? <span>{t12(s.time) ?? "–"}</span> : <OffBy time={s.time} onSave={(v) => onSave("off_by", v)} />}
        </>
      )}
    </p>
  );
  return (
    <div className="relative pb-3">
      <span className="absolute rounded-full" style={{ left: -21, top: 4, width: 10, height: 10, border: "2px solid", ...dot }} />
      {s.card_id && onOpen ? <button type="button" className="text-left py-3 -my-3" onClick={() => onOpen(s.card_id!)}>{title}</button>
        : s.kind === "ship" && onTime && !readOnly ? <button type="button" className="text-left py-3 -my-3" aria-label="Change when the ship docks" onClick={onTime}>{title}</button> : title}
      {/* No grey line under each step (5 Dec 2026, Brennan: "do you really need the light grey underneath
          each bolded heading?"): the times and the plan names already say it. */}
      {s.spare && <span className="inline-block mt-1 text-[11.5px] font-bold rounded-full px-2 py-0.5" style={{ color: "#1D7A46", background: "#E3F3EA" }}>{s.spare}</span>}
    </div>
  );
}

export function CruiseOffBody({ card, days, cards, readOnly, onSave, onOpen, onTime }: { card: Card; days: D[]; cards: Card[]; readOnly: boolean; onSave: (f: string, v: string | null) => void; onOpen?: (id: string) => void; onTime?: () => void }) {
  const all = cards.some((c) => c.id === card.id) ? cards.map((c) => (c.id === card.id ? card : c)) : [...cards, card];
  const v = voyageOf(card, days, all);
  const steps = morningOf(card, days, all);
  const d = (card.details ?? {}) as Record<string, unknown>;
  return (
    <div data-testid="cruise-off">
      <Booked on={card.confirmed === true} />
      <p className="mt-3 text-[13px] font-semibold" style={{ color: "rgba(26,26,46,0.7)" }}>{v.offDate ? passDate(v.offDate) : ""} · last day{v.ship ? ` on ${v.ship}` : ""}</p>
      <p className="mt-4 text-[12px] font-bold uppercase tracking-wide" style={{ color: CAP }}>Your morning</p>
      <div className="relative mt-2.5 pl-[22px]">
        <span className="absolute" style={{ left: 6, top: 6, bottom: 14, borderLeft: "2px solid #DCE3EA" }} />
        {steps.map((s) => <Step key={s.key} s={s} onOpen={onOpen} readOnly={readOnly} onSave={onSave} onTime={onTime} />)}
      </div>
      <div className="mt-1 rounded-2xl px-3.5 pb-3" style={{ background: "#F6F7F9" }}>
        <div>
          <Strip top={false} readOnly={readOnly} onSave={onSave} items={[["luggage_tag", "Luggage tag", typeof d.luggage_tag === "string" ? d.luggage_tag : null], ["confirmation", "Booking", v.confirmation]]} />
        </div>
      </div>
    </div>
  );
}
