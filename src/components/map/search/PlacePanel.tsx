"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { usePlacePhotos } from "@/hooks/usePlacePhotos";
import type { Row } from "@/lib/search/judge";
import { weekdayOf } from "@/lib/search/ask";
import { kindOf } from "@/lib/search/hits";
import { linkFor } from "@/lib/search/link";
import { keepRowPhoto, rowPhoto } from "./PlacePhoto";
import { subTypeLabel } from "@/lib/subTypeLabel";
import { closedOnTrip, placeBlurb } from "@/lib/find/detail";

type Extra = { hours: string[] | null; website: string | null; blurb: string | null };
const STROKE = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const PILL = "relative h-9 px-3.5 rounded-full inline-flex items-center text-[13px] font-medium whitespace-nowrap text-[#1A1A2E] active:opacity-70";
const OUTLINE = { boxShadow: "inset 0 0 0 1px rgba(26,26,46,0.18)" } as const;

/**
 * One result's details, no taller than the list it came from (23 Dec 2026,
 * "the card itself seems to be way too tall"): a photo with the place card's
 * own ‹ › arrows, what it is in one line, hours, its links, and Save.
 */
export default function PlacePanel({ row, searchKey, date, dates, label, saved, busy, short, onSave, onBack }: {
  row: Row;
  searchKey: string | null;
  /** The day searched for, whose hours show. */
  date: string | null;
  dates: string[];
  /** "On Sat 4" for one already on a day. */
  label: string | null;
  saved: boolean;
  busy: boolean;
  /** A phone on its side: a shallower photo. */
  short: boolean;
  onSave: () => void;
  onBack: () => void;
}) {
  const h = row.hit;
  /** Null until they are in; none at all takes the photo's space away. */
  const [at, setAt] = useState(0);
  const strip = useRef<HTMLDivElement>(null), body = useRef<HTMLDivElement>(null);
  const [extra, setExtra] = useState<Extra | null>(null);
  const real = !h.placeId.startsWith("tm:");
  const complete = searchKey !== null;
  const poster = (h as { photo?: string | null }).photo ?? null;
  // The cover is bought now, on opening; the second and third only when swiped to (1 Jan 2027, the Google bill).
  const held = useMemo(() => { const p = rowPhoto(h.placeId); return p ? [p] : null; }, [h.placeId]);
  const bought = usePlacePhotos(real ? h.placeId : null, { searchKey, given: held });
  /** Null until they are in; none at all takes the photo's space away. A null slide is one not bought yet. */
  const photos: (string | null)[] | null = real ? bought.slides : poster ? [poster] : [];
  const { show, thumb } = bought;
  useEffect(() => { show(at); }, [at, show]);
  useEffect(() => { keepRowPhoto(h.placeId, thumb); }, [h.placeId, thumb]);
  useEffect(() => {
    if (!real) return;
    let live = true;
    const id = encodeURIComponent(h.placeId);
    // Find's picks come without hours or a website; a search's results have them already.
    if (!complete) void fetch(`/api/places/details?place_id=${id}`).then((r) => r.json())
      .then((j: { result?: { opening_hours?: { weekday_text?: string[] }; website?: string; editorial_summary?: { overview?: string } } }) => {
        if (live) setExtra({ hours: j.result?.opening_hours?.weekday_text ?? null, website: j.result?.website ?? null, blurb: j.result?.editorial_summary?.overview ?? null });
      }).catch(() => undefined);
    return () => { live = false; };
  }, [h.placeId, real, complete]);

  const event = !!h.title;
  // An event is not its venue: the venue's opening hours would only mislead.
  const hours = event ? null : h.hours ?? extra?.hours ?? null;
  const blurb = placeBlurb(null, h.blurb ?? extra?.blurb);
  const link = linkFor(h, dates[0] ?? null);
  const website = !event ? h.website ?? extra?.website ?? null : null;
  // Google's list starts on Monday.
  const own = date ? (weekdayOf(date) + 6) % 7 : -1;
  const time = (l: string) => l.replace(/^[^:]+:\s*/, "");
  const closed = date ? [] : closedOnTrip(hours, dates);
  const go = `https://www.google.com/maps/dir/?api=1&destination=${h.lat},${h.lng}${real ? `&destination_place_id=${encodeURIComponent(h.placeId)}` : ""}`;
  const kind = kindOf(h);
  const what = event ? `At ${h.name}` : subTypeLabel(kind.sub_type) ?? h.kind;
  const count = photos?.length ?? 0;
  const none = photos?.length === 0;
  const slide = (d: number) => { const el = strip.current; if (el) el.scrollTo({ left: Math.max(0, Math.min(count - 1, at + d)) * el.clientWidth, behavior: "smooth" }); };
  const arrow = (d: number) => (
    <button type="button" onClick={() => slide(d)} aria-label={d < 0 ? "Previous photo" : "Next photo"} className={`absolute ${d < 0 ? "left-2.5" : "right-2.5"} top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/35 backdrop-blur-sm grid place-items-center text-white`}>
      <span aria-hidden="true" className="absolute -inset-1.5" />
      <svg width="14" height="14" viewBox="0 0 24 24" {...STROKE} strokeWidth={2.5} aria-hidden="true"><path d={d < 0 ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"} /></svg>
    </button>
  );
  const back = (
    <button type="button" onClick={onBack} aria-label="Back to results" className={`${none ? "relative flex-shrink-0 -ml-1" : "absolute left-2.5 top-2 z-10"} w-8 h-8 rounded-full bg-white grid place-items-center text-[#1A1A2E]`} style={{ boxShadow: "0 1px 4px rgba(0,0,0,0.2)" }}>
      <span aria-hidden="true" className="absolute -inset-1.5" />
      <svg width="15" height="15" viewBox="0 0 24 24" {...STROKE} strokeWidth={2.5} aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
    </button>
  );
  return (
    <div role="region" aria-label={h.title ?? h.name} className="flex-1 min-h-0 flex flex-col">
      {/* Pinned: it is how you know the place, and it holds the way back. */}
      {!none && (
        <div className="relative flex-shrink-0 bg-gray-100" style={{ height: short ? 96 : 128 }}>
          <div ref={strip} className="flex h-full overflow-x-auto snap-x snap-mandatory no-scrollbar" onScroll={(e) => setAt(Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth)))}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {(photos ?? []).map((u, i) => u ? <img key={u} src={u} alt="" draggable={false} className="w-full h-full flex-shrink-0 snap-center object-cover" /> : <span key={i} data-testid="photo-wait" className="w-full h-full flex-shrink-0 snap-center bg-gray-100" />)}
          </div>
          {back}
          {at > 0 && arrow(-1)}
          {at < count - 1 && arrow(1)}
        </div>
      )}
      <div ref={body} data-pull-scroll className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 pt-2.5 pb-1.5">
        <div className="flex items-center gap-2.5">
          {none && back}
          <h2 className="min-w-0 text-[17px] font-bold leading-tight text-[#1A1A2E]">{h.title ?? h.name}</h2>
        </div>
        <p className="mt-1 text-[12.5px] leading-snug text-activity/60">{[what, row.sub].filter(Boolean).join(" · ")}</p>
        {(row.why || row.miss) && <p className="mt-1 text-[13px] font-medium leading-snug text-[#0F766E]">{row.why}{row.miss && <span className="font-normal text-activity/60">{row.why ? " · " : ""}{row.miss}</span>}</p>}
        {closed.length > 0 && closed.length <= 3 && <p className="mt-1 text-[12.5px] font-medium text-[#B0541F]">Closed {closed.join(", ")}</p>}
        {blurb && !event && <p className="mt-1.5 text-[13px] leading-snug text-[#1A1A2E]">{blurb}</p>}
        {hours && (
          <details className="group" onToggle={(e) => { if (e.currentTarget.open) body.current?.scrollTo?.({ top: 9999, behavior: "smooth" }); }}>
            <summary className="min-h-[40px] flex items-center gap-2 cursor-pointer list-none [&::-webkit-details-marker]:hidden text-[13px]">
              <span className="font-semibold text-[#1A1A2E]">Hours</span>
              <span className="flex-1 min-w-0 truncate text-activity/60">{own >= 0 && hours[own] ? time(hours[own]) : ""}</span>
              <svg className="flex-shrink-0 text-activity/50 transition-transform group-open:rotate-180" width="14" height="14" viewBox="0 0 24 24" {...STROKE} aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
            </summary>
            <ul className="pb-1 text-[13px]">
              {hours.map((l, i) => <li key={l} className={`flex justify-between gap-4 py-1 ${i === own ? "font-semibold text-[#1A1A2E]" : "text-activity/60"}`}><span>{l.slice(0, 3)}</span><span className="text-right">{time(l)}</span></li>)}
            </ul>
          </details>
        )}
        <div className={`flex gap-2 overflow-x-auto no-scrollbar -mx-4 px-4 py-1 ${hours ? "" : "mt-2"}`}>
          {link && <a href={link.url} target="_blank" rel="noreferrer" className={PILL} style={OUTLINE}>{link.label} ↗</a>}
          {website && website !== link?.url && <a href={website} target="_blank" rel="noreferrer" className={PILL} style={OUTLINE}>Website ↗</a>}
          <a href={go} target="_blank" rel="noreferrer" className={PILL} style={OUTLINE}>Directions ↗</a>
        </div>
      </div>
      <div className="flex-shrink-0 px-4 pt-2 bg-white" style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}>
        <button type="button" onClick={onSave} disabled={!!label || busy} className="w-full h-11 rounded-full text-[14.5px] font-medium" style={label || saved ? { background: "#E7F3EC", color: "#1D7A55" } : { background: "#1A1A2E", color: "#fff" }}>
          {label ?? (saved ? "Saved ✓" : "Save to map")}
        </button>
      </div>
    </div>
  );
}
