"use client";

import { aiWord } from "@/lib/connect/ai";
import { BOXED_ROWS } from "@/components/ui/boxedRows";
import { openConnect, useAi } from "./aiStore";

/**
 * Profile's "Connected AI" row (31 Dec 2026): one plain row in its own box above Sign out, as
 * other apps keep their connections. No colour, no button: the name in grey once one is
 * connected, and an arrow. He turned down a row among the facts, a bar, a badge under his name
 * and a sparkle beside it. The place to connect once the window at sign-in has stopped asking.
 * `onOpen` closes the Profile window first, as Help does, so the box is not opened behind it.
 */
export default function AiProfileRow({ onOpen }: { onOpen?: () => void }) {
  const ai = useAi();
  const on = !!ai.status?.connected;
  const who = aiWord(ai.status?.name);
  return (
    <div className={`${BOXED_ROWS} bg-white mt-3.5`}>
      <button type="button" onClick={() => { onOpen?.(); openConnect(); }} data-testid="profile-ai" className="w-full flex items-center justify-between gap-3 min-h-[50px] px-4 text-left text-[15px] text-[#1A1A2E] active:opacity-70">
        <span>Connected AI</span>
        <span className="inline-flex items-center gap-2 min-w-0">
          {on && who !== "your AI" && <span data-testid="profile-ai-name" className="truncate text-[rgba(26,26,46,0.62)]">{who}</span>}
          <span aria-hidden="true" className="text-[18px] text-[rgba(26,26,46,0.4)]">›</span>
        </span>
      </button>
    </div>
  );
}
