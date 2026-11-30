"use client";

// Shown in place of the Plan-a-journey form when the traveller has used their free journey and has
// nothing left (lib/paywall/allowance), and on /pass, the page the connector hands the AI (30 Nov 2026,
// mock approved). The year pass leads with "Best value" ($70 against $29.95 pays for itself by the
// third journey); one more journey is the second choice. Each button is a plain link to /checkout,
// which makes the Stripe session and sends them to Stripe's own page.

import { PLANS } from "@/lib/paywall/allowance";

export default function JourneyPaywall({ onDismiss }: { onDismiss?: () => void }) {
  return (
    <div className="px-6 pt-10 pb-8 text-center" data-testid="journey-paywall">
      <p className="text-[22px] font-display italic text-gray-900 leading-snug">
        Your first journey was on us
      </p>
      <p className="mt-3 text-[14px] text-gray-600 leading-relaxed">Guests are always free.</p>
      <a
        href="/checkout?plan=year"
        className="relative mt-7 block w-full py-3 bg-[#1A1A2E] text-white text-[14px] font-semibold rounded-full active:scale-[0.99] transition-all"
      >
        {PLANS.year.button}
        <span className="absolute -top-2.5 right-5 rounded-full bg-[#B0541F] px-2.5 py-0.5 text-[11px] font-semibold text-white">Best value</span>
      </a>
      <a
        href="/checkout?plan=trip"
        className="mt-2.5 block w-full py-3 border border-[#1A1A2E]/25 text-[#1A1A2E] text-[14px] font-semibold rounded-full active:scale-[0.99] transition-all"
      >
        {PLANS.trip.button}
      </a>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="mt-2 w-full min-h-[44px] text-[13px] text-gray-500"
        >
          Not now
        </button>
      )}
    </div>
  );
}
