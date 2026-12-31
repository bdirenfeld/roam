"use client";

import { aiWord } from "@/lib/connect/ai";
import { openConnect, useAi } from "./aiStore";

/**
 * The sparkle in the computer's ink bar: there only while an AI is connected (31 Dec 2026,
 * the same rule as the phone's mark beside "Journeys": "when it isn't it's maybe just not" there).
 * Green and twinkling for a few seconds after it connects, then white on ink like the globe
 * beside it. Tapping it says which AI.
 */
export default function AiSpark() {
  const ai = useAi();
  if (!ai.status?.connected) return null;
  const mode = ai.fresh ? "fresh" : "on";
  const label = `Connected to ${aiWord(ai.status.name)}`;
  const disc = mode === "fresh" ? { background: "#1D7A55", boxShadow: "0 0 0 3px rgba(29,122,85,0.18)" } : { background: "rgba(255,255,255,0.14)" };
  return (
    <button type="button" onClick={openConnect} title={label} aria-label={label} data-testid="ai-spark" data-state={mode} className="ai-spark relative flex-shrink-0" style={{ marginRight: 10 }}>
      <span aria-hidden="true" data-testid="ai-spark-target" className="absolute -inset-x-1 -inset-y-1.5" />
      <span className="w-8 h-8 rounded-full flex items-center justify-center transition-[background-color,box-shadow] duration-700" style={disc}>
        <svg width="20" height="20" viewBox="1 1 22 21" fill="#FFFFFF" aria-hidden="true">
          <path className="s1" d="M10 4c.7 5 2 6.3 7 7-5 .7-6.3 2-7 7-.7-5-2-6.3-7-7 5-.7 6.3-2 7-7z" />
          <path className="s2" d="M18.5 2.5c.3 2.2.8 2.7 3 3-2.2.3-2.7.8-3 3-.3-2.2-.8-2.7-3-3 2.2-.3 2.7-.8 3-3z" />
          <path className="s3" d="M18 15.5c.25 1.8.7 2.25 2.5 2.5-1.8.25-2.25.7-2.5 2.5-.25-1.8-.7-2.25-2.5-2.5 1.8-.25 2.25-.7 2.5-2.5z" />
        </svg>
      </span>
    </button>
  );
}
