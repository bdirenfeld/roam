"use client";
import { useEffect, useRef, useState } from "react";
import type { Row } from "@/lib/search/judge";
import { weekdayOf } from "@/lib/search/ask";
import { kindOf } from "@/lib/search/hits";
import { subTypeLabel } from "@/lib/subTypeLabel";
import { getMaterialIconHTML } from "@/lib/mapPins";
import { closedOnTrip, placeBlurb } from "@/lib/find/detail";

type Extra = { hours: string[] | null; website: string | null; blurb: string | null };
const CHIP = {
  food: { background: "#F3EEFE", color: "#7C3AED" },
  activity: { background: "#E9F9F5", color: "#0F766E" },
  logistics: { background: "#F3F4F6", color: "#1A1A2E" },
} as const;
const DISC = "relative w-8 h-8 rounded-full bg-gray-100 grid place-items-center text-[#4B5563] active:opacity-70";
const STROKE = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/**
 * One result, opened, in the look of Roam's own place card (cards/CardBottomSheet):
 * the photo across the top, what it is, its name, then the details, with Save
 * held at the foot. The first cut was loose text over cropped photos, unlike
 * anything else here ("horrendous", 23 Dec 2026).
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
  const [photos, setPhotos] = useState<string[] | null>(null);
  const [at, setAt] = useState(0);
  const strip = useRef<HTMLDivElement>(null), body = useRef<HTMLDivElement>(null);
  const [extra, setExtra] = useState<Extra | null>(null);
  const real = !h.placeId.startsWith("tm:");
  const complete = searchKey !== null;
  useEffect(() => {
    if (!real) { setPhotos([]); return; }
    let live = true;
    const id = encodeURIComponent(h.placeId);
    void fetch(`/api/places/photos?count=3&google_place_id=${id}${searchKey ? `&search=${encodeURIComponent(searchKey)}` : ""}`).then((r) => r.json())
      .then((j: { urls?: string[] }) => { if (live) setPhotos(j.urls ?? []); }).catch(() => { if (live) setPhotos([]); });
    // Find's picks come without hours or a website; a search's results have them already.
    if (!complete) void fetch(`/api/places/details?place_id=${id}`).then((r) => r.json())
      .then((j: { result?: { opening_hours?: { weekday_text?: string[] }; website?: string; editorial_summary?: { overview?: string } } }) => {
        if (live) setExtra({ hours: j.result?.opening_hours?.weekday_text ?? null, website: j.result?.website ?? null, blurb: j.result?.editorial_summary?.overview ?? null });
      }).catch(() => undefined);
    return () => { live = false; };
  }, [h.placeId, real, searchKey, complete]);

  const kind = kindOf(h);
  const hours = h.hours ?? extra?.hours ?? null;
  const website = h.website ?? extra?.website ?? null;
  const blurb = placeBlurb(null, h.blurb ?? extra?.blurb);
  // Google's list starts on Monday.
  const own = date ? (weekdayOf(date) + 6) % 7 : -1;
  const time = (l: string) => l.replace(/^[^:]+:\s*/, "");
  const closed = date ? [] : closedOnTrip(hours, dates);
  const go = `https://www.google.com/maps/dir/?api=1&destination=${h.lat},${h.lng}${real ? `&destination_place_id=${encodeURIComponent(h.placeId)}` : ""}`;
  const away = row.sub.replace(/^★ [\d.]+(?: · )?/, "");
  const none = photos?.length === 0;
  const tall = short ? 104 : 168;
  const back = (
    <button type="button" onClick={onBack} aria-label="Back to results" className={`${none ? "relative -ml-1" : "absolute left-3 top-3 z-10"} w-9 h-9 rounded-full bg-white grid place-items-center text-[#1A1A2E]`} style={{ boxShadow: "0 1px 4px rgba(0,0,0,0.2)" }}>
      <span aria-hidden="true" className="absolute -inset-1" />
      <svg width="17" height="17" viewBox="0 0 24 24" {...STROKE} strokeWidth={2.5} aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
    </button>
  );
  return (
    <div role="region" aria-label={h.title ?? h.name} className="flex-1 min-h-0 flex flex-col">
      {/* Pinned, as on the place card: it is how you know the place, and it holds the way back. */}
      {!none && (
        <div className="relative flex-shrink-0 bg-gray-100" style={{ height: tall }}>
          <div className="flex h-full overflow-x-auto snap-x snap-mandatory no-scrollbar" ref={strip}
            // A swipe, or a tap for the next one: with a mouse a strip can't be swiped.
            onClick={() => { const el = strip.current, n = photos?.length ?? 0; if (el && n > 1) el.scrollTo({ left: ((at + 1) % n) * el.clientWidth, behavior: "smooth" }); }}
            onScroll={(e) => setAt(Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth)))}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {(photos ?? []).map((u) => <img key={u} src={u} alt="" className="w-full h-full flex-shrink-0 snap-center object-cover" />)}
          </div>
          {back}
          {(photos?.length ?? 0) > 1 && (
            <div aria-hidden="true" className="absolute bottom-2.5 inset-x-0 flex justify-center gap-1.5">
              {photos!.map((u, i) => <span key={u} className="w-1.5 h-1.5 rounded-full bg-white" style={{ opacity: i === at ? 1 : 0.55, boxShadow: "0 0 3px rgba(0,0,0,0.5)" }} />)}
            </div>
          )}
        </div>
      )}
      <div ref={body} className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
        <div className={`px-5 pb-4 ${none ? "pt-3" : "pt-3.5"}`}>
          <div className="flex items-center gap-2">
            {none && back}
            <span className="flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] font-semibold" style={CHIP[kind.type]}>
              {/* eslint-disable-next-line react/no-danger */}
              <span aria-hidden="true" className="flex items-center" dangerouslySetInnerHTML={{ __html: getMaterialIconHTML(kind.sub_type, 14) }} />
              {subTypeLabel(kind.sub_type) ?? h.kind}
            </span>
            <span className="flex-1" />
            {website && (
              <a href={website} target="_blank" rel="noreferrer" aria-label="Website" className={DISC}>
                <span aria-hidden="true" className="absolute -inset-1.5" />
                <svg width="15" height="15" viewBox="0 0 24 24" {...STROKE} aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" /></svg>
              </a>
            )}
            <a href={go} target="_blank" rel="noreferrer" aria-label="Directions" className={DISC}>
              <span aria-hidden="true" className="absolute -inset-1.5" />
              <svg width="15" height="15" viewBox="0 0 24 24" {...STROKE} aria-hidden="true"><path d="M3 11l18-8-8 18-2-8-8-2z" /></svg>
            </a>
          </div>
          <h2 className="mt-2.5 text-[20px] font-bold leading-tight text-[#1A1A2E]">{h.title ?? h.name}</h2>
          <p className="mt-1 text-[13px] leading-snug text-activity/60">
            {h.title ? `${h.name} · ` : ""}{h.address.split(",").slice(0, 2).join(",")}
            {h.rating != null && <span className="font-semibold text-[#B0541F]"> · ★ {h.rating.toFixed(1)}</span>}
          </p>
          {(row.why || row.miss) && <p className="mt-2 text-[14px] font-medium leading-snug text-[#0F766E]">{row.why}{row.miss && <span className="font-normal text-activity/60">{row.why ? " · " : ""}{row.miss}</span>}</p>}
          {away && <p className="mt-0.5 text-[13px] text-activity/60">{away}</p>}
          {closed.length > 0 && closed.length <= 3 && <p className="mt-1.5 text-[13px] font-medium text-[#B0541F]">Closed {closed.join(", ")}</p>}
          {(blurb || h.source) && (
            <div className="mt-3.5 pt-3.5 border-t border-gray-100">
              {blurb && <p className="text-[14px] leading-snug text-[#1A1A2E]">{blurb}</p>}
              {h.source && <a href={h.source.url} target="_blank" rel="noreferrer" className="mt-1.5 inline-block text-[13px] text-activity/60 underline underline-offset-2">{h.source.name}</a>}
            </div>
          )}
          {hours && (
            <details className="group mt-3.5 pt-1.5 border-t border-gray-100" onToggle={(e) => { if (e.currentTarget.open) body.current?.scrollTo?.({ top: 9999, behavior: "smooth" }); }}>
              <summary className="min-h-[44px] flex items-center gap-2.5 cursor-pointer list-none [&::-webkit-details-marker]:hidden text-[13px]">
                <svg className="flex-shrink-0 text-activity/60" width="15" height="15" viewBox="0 0 24 24" {...STROKE} aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
                <span className="font-semibold text-[#1A1A2E]">Hours</span>
                <span className="flex-1 min-w-0 truncate text-activity/60">{own >= 0 && hours[own] ? time(hours[own]) : ""}</span>
                <svg className="flex-shrink-0 text-activity/50 transition-transform group-open:rotate-180" width="14" height="14" viewBox="0 0 24 24" {...STROKE} aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
              </summary>
              <ul className="pl-[25px] pb-1 text-[13px]">
                {hours.map((l, i) => <li key={l} className={`flex justify-between gap-4 py-1 ${i === own ? "font-semibold text-[#1A1A2E]" : "text-activity/60"}`}><span>{l.slice(0, 3)}</span><span className="text-right">{time(l)}</span></li>)}
              </ul>
            </details>
          )}
        </div>
      </div>
      <div className="flex-shrink-0 px-5 pt-3 border-t border-gray-100 bg-white" style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}>
        <button type="button" onClick={onSave} disabled={!!label || busy} className="w-full h-[46px] rounded-full text-[15px] font-medium" style={label || saved ? { background: "#E7F3EC", color: "#1D7A55" } : { background: "#1A1A2E", color: "#fff" }}>
          {label ?? (saved ? "Saved ✓" : "Save to map")}
        </button>
      </div>
    </div>
  );
}
