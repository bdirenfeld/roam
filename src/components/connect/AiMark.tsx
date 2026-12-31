"use client";

import { aiWord } from "@/lib/connect/ai";
import { openConnect, useAi } from "./aiStore";

/**
 * The small sparkle at the top right of the word Journeys (31 Dec 2026, his idea): there only
 * while an AI is connected, in the title's own ink; green and twinkling for the few seconds
 * after it connects. Not connected, nothing is drawn. Tapping it says which AI.
 */
export default function AiMark() {
  const ai = useAi();
  if (!ai.status?.connected) return null;
  const label = `Connected to ${aiWord(ai.status.name)}`;
  return (
    <button type="button" onClick={openConnect} title={label} aria-label={label} data-testid="ai-mark" data-state={ai.fresh ? "fresh" : "on"} className="ai-spark relative self-start flex-shrink-0 -ml-2 mt-[1px]">
      <span aria-hidden="true" data-testid="ai-mark-target" className="absolute -left-1 -right-[26px] -inset-y-[15px]" />
      <svg width="14" height="14" viewBox="1 1 22 21" fill={ai.fresh ? "#1D7A55" : "#1A1A2E"} aria-hidden="true" className="block transition-[fill] duration-700">
        <path className="s1" d="M10 4c.7 5 2 6.3 7 7-5 .7-6.3 2-7 7-.7-5-2-6.3-7-7 5-.7 6.3-2 7-7z" />
        <path className="s2" d="M18.5 2.5c.3 2.2.8 2.7 3 3-2.2.3-2.7.8-3 3-.3-2.2-.8-2.7-3-3 2.2-.3 2.7-.8 3-3z" />
      </svg>
    </button>
  );
}
