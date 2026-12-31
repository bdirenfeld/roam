"use client";

import Image from "next/image";
import { HERO_PHOTOS } from "@/lib/landing/heroPhotos";
import { openConnect, useAi } from "./aiStore";

/**
 * The first thing on an empty Journeys for someone whose AI isn't connected (30 Dec 2026):
 * one of his trip photos, a different one each opening, and one button. It is a single action,
 * never set against "Plan a journey" ("It's not plan a trip OR connect your AI").
 */
export function AiHeroCard() {
  const photo = HERO_PHOTOS[useAi().photo];
  return (
    <button type="button" onClick={openConnect} data-testid="ai-hero" className="relative block w-full h-[232px] rounded-2xl overflow-hidden text-left text-white bg-[#2C3E57] active:scale-[0.99] transition-transform">
      {photo && <Image src={photo.src} alt="" fill sizes="(min-width: 768px) 560px, 100vw" className="object-cover" style={{ objectPosition: "center 40%" }} />}
      <span aria-hidden="true" className="absolute inset-0" style={{ background: "linear-gradient(to top, rgba(12,12,20,0.9) 0%, rgba(12,12,20,0.55) 50%, rgba(12,12,20,0.05) 100%)" }} />
      <span className="absolute left-[18px] right-[18px] bottom-[78px] block">
        <span className="block text-[21px] font-medium leading-[1.2]">Plan your trip with your AI</span>
        <span className="block mt-[3px] text-[13.5px]" style={{ color: "rgba(255,255,255,0.9)" }}>Works with Claude, ChatGPT, Muse and others.</span>
      </span>
      <span className="absolute left-4 right-4 bottom-4 h-12 rounded-xl bg-white text-[#1A1A2E] text-[15px] font-semibold flex items-center justify-center gap-[11px]">
        <span className="ai-beacon" aria-hidden="true" />
        Connect your AI
      </span>
    </button>
  );
}

/** The same ask once there are journeys: a slim bar above them, not a photo ("just give it as a bar"). */
export function AiBar() {
  return (
    <button type="button" onClick={openConnect} data-testid="ai-bar" className="w-full md:max-w-[420px] flex items-center gap-[14px] h-[54px] mb-[14px] md:mb-7 pl-[18px] pr-4 rounded-[14px] border border-[rgba(26,26,46,0.14)] bg-white text-[15px] font-semibold text-[#1A1A2E] text-left active:opacity-70">
      <span className="ai-beacon" aria-hidden="true" />
      <span className="flex-1">Connect your AI</span>
      <span aria-hidden="true" className="text-[18px] font-normal text-[rgba(26,26,46,0.4)]">›</span>
    </button>
  );
}
