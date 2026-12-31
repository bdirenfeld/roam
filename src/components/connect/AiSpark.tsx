"use client";

import { aiWord } from "@/lib/connect/ai";
import { openConnect, useAi } from "./aiStore";

/**
 * The sparkle in the top bar (30 Dec 2026, his idea): grey when no AI is connected, green and
 * twinkling for a few seconds after one connects, then the bar's own colour. A lost connection
 * is plain grey again, never a warning ("I'd rather just be grey"). Tapping it opens the box:
 * the steps when not connected, "Connected to Claude" when it is.
 *
 * `bar` is the computer's ink bar, where a disc is white-on-ink like the globe beside it.
 */
export default function AiSpark({ bar = false }: { bar?: boolean }) {
  const ai = useAi();
  const on = !!ai.status?.connected;
  const mode = on ? (ai.fresh ? "fresh" : "on") : "off";
  const label = on ? `Connected to ${aiWord(ai.status?.name)}` : "Connect your AI";
  const disc = mode === "fresh"
    ? { background: "#1D7A55", boxShadow: "0 0 0 3px rgba(29,122,85,0.18)" }
    : bar
      ? { background: on ? "rgba(255,255,255,0.14)" : "rgba(255,255,255,0.08)" }
      : { background: on ? "#1A1A2E" : "#F0EFEB" };
  const stars = mode === "off" ? (bar ? "rgba(255,255,255,0.45)" : "#9CA3AF") : "#FFFFFF";
  return (
    <button type="button" onClick={openConnect} title={label} aria-label={label} data-testid="ai-spark" data-state={mode} className="ai-spark relative flex-shrink-0" style={bar ? { marginRight: 10 } : undefined}>
      {/* Finger-sized, like the header's other discs: half the 8px gap sideways. */}
      <span aria-hidden="true" data-testid="ai-spark-target" className="absolute -inset-x-1 -inset-y-1.5" />
      <span className="w-8 h-8 rounded-full flex items-center justify-center transition-[background-color,box-shadow] duration-700" style={disc}>
        <svg width="20" height="20" viewBox="1 1 22 21" fill={stars} aria-hidden="true" className="transition-[fill] duration-700">
          <path className="s1" d="M10 4c.7 5 2 6.3 7 7-5 .7-6.3 2-7 7-.7-5-2-6.3-7-7 5-.7 6.3-2 7-7z" />
          <path className="s2" d="M18.5 2.5c.3 2.2.8 2.7 3 3-2.2.3-2.7.8-3 3-.3-2.2-.8-2.7-3-3 2.2-.3 2.7-.8 3-3z" />
          <path className="s3" d="M18 15.5c.25 1.8.7 2.25 2.5 2.5-1.8.25-2.25.7-2.5 2.5-.25-1.8-.7-2.25-2.5-2.5 1.8-.25 2.25-.7 2.5-2.5z" />
        </svg>
      </span>
    </button>
  );
}
