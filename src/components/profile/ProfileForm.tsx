"use client";

// ── Profile ───────────────────────────────────────────────────────────────
// The whole Profile screen body — identity block, editable travel profile,
// and the mobile-only guide/sign-out row. /profile renders it as a page with
// server-fetched data; the Profile overlay renders the same component and
// lets it read its own row through the browser client.
//
// Host contract (components/ui/Overlay.tsx): flex column, flex-shrink-0
// header, `flex-1 min-h-0 overflow-y-auto` body carrying every input.

import HelpDot from "@/components/help/HelpDot";
import AdminDoor from "@/components/help/AdminDoor";
import { openHelp } from "@/lib/help/unread";
import { useEffect, useState } from "react";
import Image from "next/image";
import { createClient } from "@/lib/supabase/client";
import ProfileClient from "@/components/profile/ProfileClient";
import AiProfileRow from "@/components/connect/AiProfileRow";
import { signOut } from "@/lib/auth-actions";
import { readHomeCity, type HomeCity } from "@/lib/homeCity";
import { forgetEverything } from "@/lib/offline/tripSync";

export interface ProfileData {
  userId: string;
  email: string | null;
  displayName: string;
  avatarUrl: string | null;
  homeAirport: string | null;
  homeCity?: HomeCity | null;
  homeCountry: string | null;
  passportCountry: string | null;
  /** Private: only the drive times use it (migration 020). */
  homeAddress?: string | null;
}

interface Props {
  /**
   * Server-fetched profile. Omit it (the overlay case) and the component
   * reads the same row client-side behind a small loading state, so opening
   * never waits on a round trip.
   */
  initial?: ProfileData | null;
  /** Chrome only. "overlay" adds the title/close row the page gets from AppHeader. */
  variant?: "page" | "overlay";
  onDismiss?: () => void;
}

/** One row of the phone's list under the travel profile (26 Nov 2026): a settings list, not a scatter of links. */
const PROFILE_ROW = "relative w-full flex items-center justify-between min-h-[50px] text-left text-[15px] font-medium text-[#1A1A2E] border-b border-[rgba(26,26,46,0.08)] active:opacity-70 after:content-['›'] after:text-[20px] after:leading-none after:text-[rgba(26,26,46,0.3)]";

export default function ProfileForm({ initial = null, variant = "page", onDismiss }: Props) {
  const overlay = variant === "overlay";
  const [data, setData] = useState<ProfileData | null>(initial);
  // Only the self-fetching host ever shows a spinner; with `initial` in hand
  // the first paint is already complete.
  const [loading, setLoading] = useState(!initial);

  useEffect(() => {
    if (initial) return;
    let cancelled = false;
    (async () => {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        if (!cancelled) setLoading(false);
        return;
      }
      // RLS scopes this to the signed-in traveller's own row. A missing row is
      // not an error — a first-time traveller has no `users` row yet, and the
      // travel-profile fields simply start empty.
      const { data: profile } = await supabase
        .from("users")
        .select("name, avatar_url, home_airport, home_city, home_country, passport_country, home_address")
        .eq("id", user.id)
        .maybeSingle();
      if (cancelled) return;
      const meta = user.user_metadata ?? {};
      setData({
        userId: user.id,
        email: user.email ?? null,
        displayName:
          profile?.name ??
          (meta.full_name as string | undefined) ??
          user.email ??
          "Guest",
        avatarUrl: profile?.avatar_url ?? (meta.avatar_url as string | undefined) ?? null,
        homeAirport: profile?.home_airport ?? null,
        homeCity: readHomeCity(profile?.home_city),
        homeCountry: profile?.home_country ?? null,
        passportCountry: profile?.passport_country ?? null,
        homeAddress: (profile as { home_address?: string | null } | null)?.home_address ?? null,
      });
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [initial]);

  const body = (
    <div
      className={
        overlay
          ? "px-5 pt-5 pb-24 md:pb-7"
          : "px-4 pt-6 pb-8 md:max-w-[880px] md:mx-auto md:px-10 md:pt-12 md:pb-16"
      }
    >
      {loading || !data ? (
        // Reserve the identity block's height so the arriving data causes no
        // layout shift — the same rule the weather strip follows.
        <div className="flex items-center gap-4 mb-8" aria-busy={loading}>
          <div className="w-16 h-16 rounded-full bg-gray-100 border border-gray-200 flex-shrink-0" />
          <div className="min-w-0">
            <p className="text-[13px] text-gray-400">
              {loading ? "Loading…" : "You're signed out. Sign in and try again."}
            </p>
          </div>
        </div>
      ) : (
        <>
          {/* Avatar + name — display only, pulled from Google OAuth.
              At md:+ the avatar grows to 72×72, name becomes Playfair italic 30,
              and a hairline rule closes the identity block. */}
          <div
            className={
              overlay
                ? "flex items-center gap-4 mb-7 pb-6 border-b border-[rgba(26,26,46,0.12)] md:mb-4 md:pb-0 md:border-b-0"
                : "flex items-center gap-4 mb-8 md:gap-[22px] md:mb-0 md:pb-7 md:border-b md:border-[rgba(26,26,46,0.12)]"
            }
          >
            <div
              className={`rounded-full bg-gray-100 overflow-hidden flex items-center justify-center border border-gray-200 flex-shrink-0 ${
                overlay ? "w-16 h-16" : "w-16 h-16 md:w-[72px] md:h-[72px]"
              }`}
            >
              {data.avatarUrl ? (
                <Image
                  src={data.avatarUrl}
                  alt={data.displayName}
                  width={72}
                  height={72}
                  className="object-cover w-full h-full"
                />
              ) : (
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#9CA3AF" strokeWidth="1.5">
                  <path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2" />
                  <circle cx="12" cy="7" r="4" />
                </svg>
              )}
            </div>
            <div className="min-w-0">
              <p
                className={
                  overlay
                    ? "font-display italic text-[24px] text-[#1A1A2E] leading-tight tracking-[-0.01em] truncate"
                    : "text-base font-bold text-gray-900 md:font-display md:font-medium md:text-[30px] md:font-normal md:text-[#1A1A2E] md:leading-tight md:tracking-[-0.01em]"
                }
              >
                {data.displayName}
              </p>
              <p
                className={
                  overlay
                    ? "text-[13px] text-[rgba(26,26,46,0.62)] mt-1 truncate"
                    : "text-sm text-gray-400 mt-0.5 md:text-[14px] md:text-[rgba(26,26,46,0.62)] md:mt-1 md:tracking-[-0.005em]"
                }
              >
                {data.email}
              </p>
            </div>
          </div>

          <AiProfileRow onOpen={onDismiss} />

          {/* Editable travel profile + save */}
          <ProfileClient
            userId={data.userId}
            initialHomeAirport={data.homeAirport}
            initialHomeCity={data.homeCity ?? null}
            initialHomeCountry={data.homeCountry}
            initialPassportCountry={data.passportCountry}
            initialHomeAddress={data.homeAddress ?? null}
          />

          {/* Sign out and Delete account. They show at every width (26 Nov 2026): the
              computer's Profile window is the phone's screen, by his ruling. Before that
              they were phone-only and a computer had no Delete account on Profile at all. */}
          <div
            data-testid="profile-list"
            className={`flex flex-col ${overlay ? "mt-6" : "mt-8"}`}
          >
            {/* The phone's door to Help outside a journey (24 Nov 2026). The window has the "?";
                the bare /profile page on a computer has Help in the menu under the photo. */}
            <button type="button" onClick={() => { onDismiss?.(); openHelp(); }} className={`${PROFILE_ROW}${overlay ? " hidden" : " md:hidden"}`}>
              <span className="relative">Help<HelpDot className="top-0 -right-3" /></span>
            </button>
            {/* Sign out is an action, so it is a button (26 Nov 2026), not a row that goes somewhere. */}
            <form action={signOut} onSubmit={() => { void forgetEverything(); }} className={overlay ? "mt-2" : "mt-8"}>
              <button type="submit" data-testid="profile-sign-out" className="w-full min-h-[48px] rounded-full text-[15px] font-medium text-[#1A1A2E] active:opacity-70" style={{ boxShadow: "inset 0 0 0 1.5px rgba(26,26,46,0.25)" }}>
                Sign out
              </button>
            </form>
            {/* Small and last: the one thing here that cannot be undone. It has to stay
                reachable from Profile (privacy law, Google's review, and /privacy says so). */}
            <div data-testid="profile-small-links" className="mt-5 flex flex-wrap items-center justify-center gap-x-6 [&>button]:text-[12.5px] [&>button]:font-normal [&>button]:min-h-[44px]">
              <AdminDoor className="text-[12.5px] text-gray-400 min-h-[44px] inline-flex items-center" />
              <DeleteAccount />
            </div>
          </div>
        </>
      )}
    </div>
  );

  if (!overlay) return body;

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-white">
      <div className="flex items-center h-11 border-b border-gray-100 flex-shrink-0 relative bg-white">
        <button
          onClick={onDismiss}
          className="flex items-center justify-center w-11 h-11 text-gray-500 hover:text-gray-800 transition-colors flex-shrink-0"
          aria-label="Close"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
            stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
        <span className="absolute left-0 right-0 text-center text-[16px] font-display italic text-gray-900 pointer-events-none">
          Profile
        </span>
        {/* Help is the "?" in the corner (26 Nov 2026): as a lone row in the list it "just sat there". */}
        <button type="button" data-testid="profile-help" aria-label="Help" onClick={() => { /* Profile stays open underneath: closing Help is the way back (26 Nov 2026) */ openHelp(); }} className="relative ml-auto flex items-center justify-center w-11 h-11 text-gray-500 hover:text-gray-800 transition-colors flex-shrink-0">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="9.5" /><path d="M9.3 9.2a2.8 2.8 0 0 1 5.4 1c0 1.900-2.700 2.300-2.700 4.100" /><path d="M12 17.400v.100" />
          </svg>
          <HelpDot className="top-2 right-2" />
        </button>
      </div>
      {/* scroll-pb-24 belongs on the scroller, not the content: it is what
          lets a focused field near the bottom be scrolled clear of a phone
          keyboard rather than pinned behind it. */}
      <div className="flex-1 min-h-0 overflow-y-auto scroll-pb-24">{body}</div>
    </div>
  );
}


// ── Delete account ────────────────────────────────────────────────────────
// Two taps: the first asks, the second does it. Everything goes — journeys,
// places, notes, files, ideas, the sign-in — and the page lands on the front
// door. Required by privacy law and by Google's OAuth review.
function DeleteAccount() {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const run = async () => {
    if (busy) return;
    setBusy(true);
    setFailed(null);
    const res = await fetch("/api/account/delete", { method: "POST" }).catch(() => null);
    const j = (await res?.json().catch(() => null)) as { deleted?: boolean; error?: string } | null;
    if (j?.deleted) { window.location.href = "/"; return; }
    setBusy(false);
    setFailed(j?.error ?? "Couldn't delete your account. Try again.");
  };
  if (!asking) {
    return (
      <button type="button" onClick={() => setAsking(true)} className="text-sm font-semibold text-gray-400 hover:text-[#B0541F] transition-colors">
        Delete account
      </button>
    );
  }
  return (
    <div className="w-full mt-2 rounded-xl px-4 py-3" style={{ background: "rgba(176,84,31,0.08)" }}>
      <p className="text-[13.5px] leading-snug" style={{ color: "#1A1A2E" }}>
        This deletes every journey, place, note, file and idea, and your sign-in. It can&rsquo;t be undone.
      </p>
      {failed && <p className="text-[12.5px] mt-1" style={{ color: "#B0541F" }}>{failed}</p>}
      <div className="flex items-center gap-4 mt-2.5">
        <button type="button" onClick={() => void run()} disabled={busy} className="text-[13px] font-semibold disabled:opacity-50" style={{ color: "#B0541F" }}>
          {busy ? "Deleting…" : "Yes, delete everything"}
        </button>
        <button type="button" onClick={() => setAsking(false)} disabled={busy} className="text-[13px] font-semibold text-gray-400">
          Keep my account
        </button>
      </div>
    </div>
  );
}
