import Link from "next/link";
import Image from "next/image";
import { NewJourneyLink, ProfileLink } from "@/components/overlays/AppOverlays";
import HelpDot from "@/components/help/HelpDot";
import AiSpark from "@/components/connect/AiSpark";

interface AppHeaderProps {
  avatarUrl?: string | null;
  subtitle?: string;
  showNewTrip?: boolean;
  /** The globe to the world map (Journeys only; the landing demo has nowhere for it to go). */
  showWorld?: boolean;
  /** The sparkle that says whether your AI is connected, and connects it (Journeys only). */
  showAi?: boolean;
}

export default function AppHeader({ avatarUrl, subtitle, showNewTrip, showWorld, showAi }: AppHeaderProps) {
  return (
    <header className="flex md:hidden items-center justify-between px-4 py-3 border-b border-gray-100 bg-white sticky top-0 z-30">
      <div className="flex items-baseline gap-2.5 min-w-0">
        {/* No wordmark on a phone. You opened the app from its own icon;
            repeating the name spent about a third of a 360px row. Journeys is
            the page title and the nav at once. */}
        <Link href="/trips">
          <span className="font-display italic text-[20px] text-gray-900">
            Journeys
          </span>
        </Link>
        {subtitle && (
          <p className="text-xs text-gray-500 font-medium -mt-0.5">{subtitle}</p>
        )}
      </div>

      {/* Right side: search + optional + button + profile avatar */}
      <div className="flex items-center gap-2">
        {/* No search on the phone (28 Nov 2026, Brennan: "do we even need it at this point?" — a
            few journeys a year, and you know what is in them). Desktop keeps the masthead's and "/".
            Finger-sized targets (6 Oct 2026, taps audit): each 32px control reaches 44 tall into
            the header's padding and 40 wide — half the 8px gap, so neighbours never overlap. */}

        {/* "+" and the avatar open their screens in place. Both stay real
            links to /trips/new and /profile, so ctrl/cmd-click still opens
            the page — see components/overlays/AppOverlays.tsx. */}
        {showAi && <AiSpark />}
        {showNewTrip && (
          <NewJourneyLink title="Plan a journey" ariaLabel="Plan a journey" className="relative">
            <span aria-hidden="true" data-testid="new-journey-target" className="absolute -inset-x-1 -inset-y-1.5" />
            <div className="w-8 h-8 rounded-full flex items-center justify-center" style={{ background: "#1A1A2E" }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="1.5" strokeLinecap="round">
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
            </div>
          </NewJourneyLink>
        )}

        {/* The world map (9 Dec 2026): where you've been, where you're booked, your wishlist.
            Between Plan a journey and the avatar, his order; a navy disc like the + beside it
            (his ruling, 9 Dec: the outlined globe stood out). */}
        {showWorld && (
          <Link href="/world" title="Your world map" aria-label="Your world map" className="relative" data-testid="world-door">
            <span aria-hidden="true" className="absolute -inset-x-1 -inset-y-1.5" />
            <div className="w-8 h-8 rounded-full flex items-center justify-center" style={{ background: "#1A1A2E" }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9M12 3c-2.5 2.6-3.8 5.6-3.8 9s1.3 6.4 3.8 9" />
              </svg>
            </div>
          </Link>
        )}

        {/* Profile avatar */}
        <ProfileLink title="Profile" ariaLabel="Profile" className="relative">
          {/* Outside the avatar's circle: it clips (overflow-hidden). */}
          <span aria-hidden="true" data-testid="profile-target" className="absolute -inset-x-1 -inset-y-1.5" />
          <div className="w-8 h-8 rounded-full bg-gray-100 overflow-hidden flex items-center justify-center border border-gray-200">
            {avatarUrl ? (
              <Image src={avatarUrl} alt="Profile" width={32} height={32} className="object-cover" />
            ) : (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#9CA3AF" strokeWidth="2">
                <path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2" />
                <circle cx="12" cy="7" r="4" />
              </svg>
            )}
          </div>
          <HelpDot className="-top-0.5 -right-0.5" />
        </ProfileLink>
      </div>
    </header>
  );
}
