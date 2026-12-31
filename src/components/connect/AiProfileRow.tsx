"use client";

import { aiWord } from "@/lib/connect/ai";
import { BOXED_ROWS } from "@/components/ui/boxedRows";
import { openConnect, useAi } from "./aiStore";

/**
 * Profile's "Your AI" row (30 Dec 2026): which AI is connected, or the way to connect one.
 * The place to look once the nudge on Journeys has gone. `onOpen` closes the Profile window
 * first, as Help does, so the box is not opened behind it.
 */
export default function AiProfileRow({ onOpen }: { onOpen?: () => void }) {
  const ai = useAi();
  const on = !!ai.status?.connected;
  return (
    <div className={`${BOXED_ROWS} bg-white mb-3.5`}>
      <button type="button" onClick={() => { onOpen?.(); openConnect(); }} data-testid="profile-ai" className="w-full flex items-center justify-between gap-3 min-h-[50px] px-4 text-left text-[15px] active:opacity-70">
        <span className="text-[rgba(26,26,46,0.62)]">Your AI</span>
        {on ? (
          <span className="inline-flex items-center gap-[7px] font-semibold text-[#1D7A55]">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
            {aiWord(ai.status?.name) === "your AI" ? "Connected" : aiWord(ai.status?.name)}
          </span>
        ) : (
          <span className="font-semibold text-[#1A1A2E] underline underline-offset-4">Connect</span>
        )}
      </button>
    </div>
  );
}
