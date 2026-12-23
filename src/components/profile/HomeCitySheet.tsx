"use client";

// ── Pick your home city (23 Dec 2026) ─────────────────────────────────────
// One picker for Profile and When to go. Google's cities, so two Torontos are
// told apart by the line under the name. Drawn on <body>: Profile is itself a
// sheet, and a swipe or Escape here must close only this one.

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Overlay, { NESTED_SHEET_ATTR } from "@/components/ui/Overlay";
import { BOXED_ROWS } from "@/components/ui/boxedRows";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { fetchPlaceDetails, fetchPredictions, predMain, predSecondary, type Prediction } from "@/lib/places/predictions";
import { homeCityFrom, type HomeCity } from "@/lib/homeCity";

export default function HomeCitySheet({ onPick, onClose }: { onPick: (city: HomeCity) => void; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Prediction[]>([]);
  const [state, setState] = useState<"idle" | "searching" | "done" | "saving" | "failed">("idle");
  const token = useRef(crypto.randomUUID());
  useEscapeKey(onClose);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) { setResults([]); setState("idle"); return; }
    setState("searching");
    let cancelled = false;
    const t = setTimeout(async () => {
      const found = await fetchPredictions(q, token.current, "(cities)").catch(() => [] as Prediction[]);
      if (!cancelled) { setResults(found); setState("done"); }
    }, 300);
    return () => { cancelled = true; clearTimeout(t); };
  }, [query]);

  const pick = async (p: Prediction) => {
    if (state === "saving") return;
    setState("saving");
    const place = await fetchPlaceDetails(p.place_id, token.current).catch(() => null);
    token.current = crypto.randomUUID();
    if (!place) { setState("failed"); return; }
    onPick(homeCityFrom({ ...place, city: place.city || predMain(p) }));
  };

  if (typeof document === "undefined") return null;
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  const line = state === "searching" ? "Searching…" : state === "saving" ? "Loading…" : state === "failed" ? "Couldn’t get that city. Try again." : state === "done" && results.length === 0 ? "Nothing found" : null;
  return createPortal(
    <div {...NESTED_SHEET_ATTR} className="relative z-[90]" onClick={stop} onTouchStart={stop} onTouchMove={stop} onTouchEnd={stop} onTouchCancel={stop}>
      <Overlay label="Home city" onClose={onClose} widthClassName="md:w-[420px]">
        <div className="flex flex-shrink-0 items-center px-5 pt-3 pb-2.5 text-activity">
          <h2 className="min-w-0 flex-1 truncate text-[17px] font-semibold">Home city</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="relative grid h-7 w-7 flex-none place-items-center rounded-full bg-gray-100 transition-colors hover:bg-gray-200">
            <span aria-hidden="true" className="absolute -inset-2" />
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#6B7280" strokeWidth="2.5" strokeLinecap="round" aria-hidden><path d="M18 6L6 18M6 6l12 12" /></svg>
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-8 text-[15px] text-activity">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search a city"
            aria-label="Search a city"
            autoComplete="off"
            autoFocus
            className="w-full rounded-xl border border-[rgba(26,26,46,0.14)] px-3.5 py-2.5 text-[16px] outline-none focus:border-activity placeholder:text-[rgba(26,26,46,0.5)]"
          />
          {line && <p role="status" className="px-2 pt-3 text-[13px] text-activity/65">{line}</p>}
          {results.length > 0 && state !== "searching" && (
            <div className={`${BOXED_ROWS} mt-3 overflow-hidden`}>
              {results.map((p) => (
                <button key={p.place_id} type="button" onClick={() => void pick(p)} className="block min-h-[54px] w-full px-[15px] py-2 text-left transition-colors hover:bg-activity/[0.03]">
                  <span className="block truncate font-medium">{predMain(p)}</span>
                  {predSecondary(p) && <span className="block truncate text-[13px] text-activity/65">{predSecondary(p)}</span>}
                </button>
              ))}
            </div>
          )}
        </div>
      </Overlay>
    </div>,
    document.body,
  );
}
