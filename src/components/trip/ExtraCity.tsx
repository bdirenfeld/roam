"use client";

/**
 * One more city on a new journey (20 Dec 2026, Brennan's multi-city mock):
 * the same Destination and Dates rows as the first city. Its dates open the
 * same calendar, which starts it the day the city before ends (lib/trip/cities).
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import SettingsGlyph from "./SettingsGlyph";
import { dropdownPlacement, DROPDOWN_GAP } from "@/lib/ui/dropdownPlacement";

export interface ExtraCityValue { name: string; lat: number; lng: number; end: string }

interface Prediction { description: string; place_id: string; structured_formatting?: { main_text?: string; secondary_text?: string } }

const fmt = (iso: string) => new Date(iso + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" });

export default function ExtraCity({
  index, start, value, onPlace, onDates, onRemove,
}: {
  index: number;
  /** The day this city starts: the day the one before ends. */
  start: string;
  value: { name: string; lat: number | null; lng: number | null; end: string };
  onPlace: (p: { name: string; lat: number; lng: number } | null) => void;
  onDates: () => void;
  onRemove: () => void;
}) {
  const [input, setInput] = useState(value.name);
  const [list, setList] = useState<Prediction[]>([]);
  const [busy, setBusy] = useState(false);
  const picked = useRef(value.name);
  const token = useRef(typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Math.random()));
  const placed = value.lat != null && value.lng != null && value.name === input;
  // Brennan, 20 Dec 2026: the suggestions under this row were hidden behind the
  // keyboard and the sheet's bottom bar. Like the first city's list, it is
  // placed in what is actually visible (above the field if need be) and drawn
  // over the sheet, so nothing in the sheet can cover it.
  const row = useRef<HTMLDivElement>(null);
  const [spot, setSpot] = useState<{ left: number; width: number; top?: number; bottom?: number; maxHeight: number } | null>(null);
  useLayoutEffect(() => {
    if (list.length === 0) { setSpot(null); return; }
    const measure = () => {
      const r = row.current?.getBoundingClientRect();
      if (!r) return;
      const vv = window.visualViewport;
      const view = vv ? { offsetTop: vv.offsetTop, height: vv.height } : { offsetTop: 0, height: window.innerHeight };
      const p = dropdownPlacement({ top: r.top, bottom: r.bottom }, view);
      setSpot(p.side === "below"
        ? { left: r.left + 12, width: r.width - 24, top: r.bottom + DROPDOWN_GAP, maxHeight: p.maxHeight }
        : { left: r.left + 12, width: r.width - 24, bottom: window.innerHeight - r.top + DROPDOWN_GAP, maxHeight: p.maxHeight });
    };
    measure();
    const vv = window.visualViewport;
    vv?.addEventListener("resize", measure);
    vv?.addEventListener("scroll", measure);
    window.addEventListener("resize", measure);
    document.addEventListener("scroll", measure, true);
    return () => {
      vv?.removeEventListener("resize", measure);
      vv?.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
      document.removeEventListener("scroll", measure, true);
    };
  }, [list.length]);

  useEffect(() => {
    if (input.length < 2 || input === picked.current) { setList([]); return; }
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/places/autocomplete?input=${encodeURIComponent(input)}&sessiontoken=${token.current}&types=(cities)`);
        const j = await r.json() as { predictions?: Prediction[] };
        setList((j.predictions ?? []).slice(0, 5));
      } catch { setList([]); }
    }, 300);
    return () => clearTimeout(t);
  }, [input]);

  const choose = async (p: Prediction) => {
    picked.current = p.description;
    setInput(p.description);
    setList([]);
    setBusy(true);
    try {
      const r = await fetch(`/api/places/details?place_id=${encodeURIComponent(p.place_id)}&sessiontoken=${token.current}`);
      const j = await r.json() as { result?: { geometry?: { location?: { lat: number; lng: number } } } };
      const loc = j.result?.geometry?.location;
      if (loc) onPlace({ name: p.description, lat: loc.lat, lng: loc.lng });
      token.current = crypto.randomUUID();
    } catch { /* ignore */ } finally { setBusy(false); }
  };

  const nights = value.end ? Math.round((Date.parse(value.end) - Date.parse(start)) / 86400000) : null;

  return (
    <div data-testid={`city-${index + 2}`} className="divide-y divide-[rgba(26,26,46,0.07)]">
      <div ref={row} className="flex items-center px-4 min-h-[52px] py-2 relative">
        <SettingsGlyph name="pin" />
        <input
          type="text"
          value={input}
          onChange={(e) => { setInput(e.target.value); if (value.lat != null) onPlace(null); }}
          onBlur={() => { if (!placed && !busy && list[0]) void choose(list[0]); }}
          onKeyDown={(e) => { if (e.key === "Enter" && list[0]) { e.preventDefault(); void choose(list[0]); } }}
          placeholder="Next city"
          aria-label={`City ${index + 2}`}
          autoComplete="off"
          className="flex-1 min-w-0 text-[15px] text-[#1A1A2E] bg-transparent outline-none placeholder:text-[rgba(26,26,46,0.5)]"
        />
        <button type="button" onClick={onRemove} aria-label={`Remove city ${index + 2}`} className="ml-2 w-6 h-6 flex items-center justify-center text-[16px] leading-none flex-shrink-0" style={{ color: "rgba(26,26,46,0.5)" }}>×</button>
        {list.length > 0 && spot && createPortal(
          <div
            data-testid="city-suggestions"
            className="fixed z-[95] bg-white rounded-xl shadow-sheet border border-gray-100 overflow-y-auto overscroll-contain"
            style={{ left: spot.left, width: spot.width, top: spot.top, bottom: spot.bottom, maxHeight: spot.maxHeight }}
          >
            {list.map((s) => (
              <button
                key={s.place_id}
                type="button"
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => void choose(s)}
                className="w-full text-left px-4 py-3 border-b border-gray-50 last:border-0"
              >
                <p className="text-[13px] font-semibold text-gray-900 leading-tight">{s.structured_formatting?.main_text ?? s.description.split(",")[0]}</p>
                {s.structured_formatting?.secondary_text && <p className="text-[11px] text-gray-400 mt-0.5">{s.structured_formatting.secondary_text}</p>}
              </button>
            ))}
          </div>,
          document.body,
        )}
      </div>
      <button
        type="button"
        onClick={onDates}
        disabled={!placed}
        aria-label={`Dates in city ${index + 2}`}
        className="w-full flex items-center px-4 min-h-[52px] py-2 text-left disabled:opacity-50"
      >
        <SettingsGlyph name="calendar" />
        <span className={`flex-1 text-[15px] ${value.end ? "text-[#1A1A2E]" : "text-[rgba(26,26,46,0.5)]"}`}>
          {value.end ? `${fmt(start)} → ${fmt(value.end)}` : "Select dates"}
        </span>
        {nights !== null && <span className="flex-shrink-0 text-[15px]" style={{ color: "rgba(26,26,46,0.5)" }}>{nights} night{nights !== 1 ? "s" : ""}</span>}
        <span aria-hidden="true" className="text-[14px] flex-shrink-0 ml-2" style={{ color: "rgba(26,26,46,0.5)" }}>›</span>
      </button>
    </div>
  );
}
