"use client";

// ── Home country, chosen where it is needed (When to go, 23 Dec 2026) ─────
// The same field as Profile's Home country, as a list to tap. The two whose
// long weekends we know come first; typing finds any other.

import { useState } from "react";
import Overlay from "@/components/ui/Overlay";
import { BOXED_ROWS } from "@/components/ui/boxedRows";
import { COUNTRIES, suggestCountries } from "@/lib/countries";

const FIRST = ["Canada", "United States"];

export default function CountrySheet({ onPick, onClose }: { onPick: (country: string) => void; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const names = query.trim()
    ? suggestCountries(query, 8).map((c) => c.name)
    : [...FIRST, ...COUNTRIES.map((c) => c.name).filter((n) => !FIRST.includes(n))];
  return (
    <Overlay label="Home country" onClose={onClose} widthClassName="md:w-[420px]">
      <div className="flex flex-shrink-0 items-center px-5 pt-3 pb-2.5 text-activity">
        <h2 className="min-w-0 flex-1 truncate text-[17px] font-semibold">Home country</h2>
        <button type="button" aria-label="Close" onClick={onClose} className="relative grid h-7 w-7 flex-none place-items-center rounded-full bg-gray-100 transition-colors hover:bg-gray-200">
          <span aria-hidden="true" className="absolute -inset-2" />
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#6B7280" strokeWidth="2.5" strokeLinecap="round" aria-hidden><path d="M18 6L6 18M6 6l12 12" /></svg>
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-8 text-activity">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search"
          aria-label="Search countries"
          autoComplete="off"
          className="mb-3 w-full rounded-xl border border-[rgba(26,26,46,0.14)] px-3.5 py-2.5 text-[16px] outline-none focus:border-activity placeholder:text-[rgba(26,26,46,0.5)]"
        />
        {names.length > 0 && (
          <div className={`${BOXED_ROWS} overflow-hidden`}>
            {names.map((n) => (
              <button key={n} type="button" onClick={() => onPick(n)} className="block min-h-[46px] w-full px-[15px] text-left text-[15px] font-medium transition-colors hover:bg-activity/[0.03]">{n}</button>
            ))}
          </div>
        )}
      </div>
    </Overlay>
  );
}
