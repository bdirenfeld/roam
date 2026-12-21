"use client";

import { useEffect, useRef, useState } from "react";
import TripCalendar from "@/components/ui/TripCalendar";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { UserCircle, Plus, Files } from "@phosphor-icons/react";
import SharedWithFaces from "@/components/trip/SharedWithFaces";
import AppMenu from "@/components/ui/AppMenu";
import HelpDot from "@/components/help/HelpDot";
import AdminDoor from "@/components/help/AdminDoor";
import { openHelp } from "@/lib/help/unread";
import {
  NewJourneyLink,
  ProfileLink,
} from "@/components/overlays/AppOverlays";
import { createClient } from "@/lib/supabase/client";
import { resolveDefaultDay } from "@/lib/resolveDefaultDay";
import { signOut } from "@/lib/auth-actions";
import { forgetEverything } from "@/lib/offline/tripSync";
import { isTripGuest } from "@/lib/trip-access-client";
import { groupTrips, type SwitcherTrip } from "@/lib/tripSwitcher";

const INK = "#1A1A2E";
const RULE = "rgba(26,26,46,0.10)";
const CAPTION = "rgba(26,26,46,0.62)";
// The bar itself is ink (Brennan, 12 Nov 2026); controls ON it use these. Popups keep INK/CAPTION/RULE.
const ON_BAR = "#FFFFFF";
const ON_BAR_CAP = "rgba(255,255,255,0.66)";
const BAR_RULE = "rgba(255,255,255,0.18)";

type UserSummary = { name: string | null; email: string | null; avatarUrl: string | null };

type TripContext = {
  id: string;
  title: string;
  start_date: string;
  end_date: string;
  firstDayId: string | null;
  cruise: boolean;
  days: { id: string; date: string }[];
};

// Module-level cache — survives client navigations and avoids re-hitting
// supabase.auth.getUser() on every masthead mount or dropdown open.
let USER_CACHE: UserSummary | null = null;

// Module-level cache — survives client navigations between Agenda / Plan / Map
// for the same trip. Matches the weather supplemental-data pattern in CLAUDE.md.
const TRIP_CACHE = new Map<string, TripContext>();

function formatDateRange(start: string, end: string): string {
  const fmt = (s: string) => {
    const [y, m, d] = s.split("-").map(Number);
    return new Date(y, m - 1, d)
      .toLocaleDateString("en-US", { month: "short", day: "numeric" })
      .toUpperCase();
  };
  return `${fmt(start)} – ${fmt(end)}`;
}

/**
 * Desktop-only masthead. Renders at ≥768px above the (app) content area.
 */
export default function DesktopMasthead({ previewPath }: { previewPath?: string } = {}) {
  const currentPath = usePathname() ?? "";
  // Public demos reuse the real journey chrome with their isolated fixture route.
  const pathname = previewPath ?? currentPath;

  // Derive trip ID + section segment from the current path. Matches
  // /trips/{id}, /trips/{id}/plan, /trips/{id}/days/{dayId}, /trips/{id}/map,
  // /trips/{id}/settings. Excludes /trips, /trips/new, and non-trip routes.
  const tripMatch = /^\/trips\/([^/]+)(?:\/(days|plan|map|settings|estimate))?/.exec(pathname);
  const currentTripId =
    tripMatch && tripMatch[1] !== "new" ? tripMatch[1] : null;
  const segment = (tripMatch?.[2] ?? null) as
    | "days" | "plan" | "map" | "settings" | "estimate" | null;
  // Settings and Estimate are standalone screens with their own back header —
  // the journey strip would be a second, competing chrome.
  const ownHeader = segment === "settings" || segment === "estimate";
  const showTripStrip = !!currentTripId && !ownHeader;

  const [user, setUser] = useState<UserSummary | null>(USER_CACHE);
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const [calOpen, setCalOpen] = useState(false);
  const [tripCtx, setTripCtx] = useState<TripContext | null>(
    () => (currentTripId ? TRIP_CACHE.get(currentTripId) ?? null : null),
  );

  // A guest doesn't get the Plan tab or the Trip settings entry (both
  // owner-only). The route guards enforce this; here we just don't offer it.
  const [guest, setGuest] = useState(false);
  useEffect(() => {
    if (!currentTripId) { setGuest(false); return; }
    let cancelled = false;
    isTripGuest(currentTripId).then((g) => { if (!cancelled) setGuest(g); });
    return () => { cancelled = true; };
  }, [currentTripId]);

  useEffect(() => {
    if (!showTripStrip || !currentTripId) return;
    const cached = TRIP_CACHE.get(currentTripId);
    if (cached) { setTripCtx(cached); return; }

    let cancelled = false;
    const supabase = createClient();
    (async () => {
      try {
        const [{ data: trip }, { data: days }] = await Promise.all([
          supabase
            .from("trips")
            .select("id, title, start_date, end_date, cruise")
            .eq("id", currentTripId)
            .single(),
          supabase
            .from("days")
            .select("id, date")
            .eq("trip_id", currentTripId)
            .order("day_number", { ascending: true }),
        ]);
        if (cancelled || !trip) return;
        const next: TripContext = {
          id: trip.id,
          title: trip.title,
          start_date: trip.start_date,
          end_date: trip.end_date,
          // Mid-trip, the Agenda tab should land on today, not Day 1
          firstDayId: resolveDefaultDay(days ?? [])?.id ?? null,
          cruise: (trip as { cruise?: boolean }).cruise === true,
          days: (days ?? []) as { id: string; date: string }[],
        };
        TRIP_CACHE.set(currentTripId, next);
        setTripCtx(next);
      } catch (err) {
        console.error("[DesktopMasthead] trip fetch failed:", err);
      }
    })();
    return () => { cancelled = true; };
  }, [currentTripId, showTripStrip]);

  useEffect(() => {
    if (USER_CACHE) return;
    let cancelled = false;
    const supabase = createClient();
    // getSession reads the signed-in user from the browser, no round trip to
    // Supabase Auth (1.7 s on 27 Sep 2026); the avatar is in its metadata.
    supabase.auth.getSession().then(({ data: { session } }) => { const u = session?.user;
      if (cancelled || !u) return;
      const meta = u.user_metadata ?? {};
      const next: UserSummary = {
        name:
          (meta.full_name as string | undefined) ??
          (meta.name as string | undefined) ??
          null,
        email: u.email ?? null,
        // Google returns the photo on the session; users.avatar_url holds the
        // same value, so no extra round trip is needed to show a face.
        avatarUrl:
          (meta.avatar_url as string | undefined) ??
          (meta.picture as string | undefined) ??
          null,
      };
      USER_CACHE = next;
      setUser(next);
    });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <header
      className="hidden md:flex"
      style={{
        // Stays put while the page scrolls (Brennan, 25 Sep 2026).
        position: "sticky",
        top: 0,
        zIndex: 40,
        height: 64,
        paddingLeft: 28,
        paddingRight: 28,
        alignItems: "center",
        background: INK,
        color: ON_BAR,
      }}
    >
      <Link
        href="/trips"
        className="font-display italic"
        style={{
          fontWeight: 500,
          fontSize: 24,
          letterSpacing: "-0.015em",
          color: ON_BAR,
          textDecoration: "none",
        }}
      >
        Roam
      </Link>

      {/* "Roam" is the way home (26 Sep 2026): the "Journeys ›" link beside it
          went to the same page, and "Tuscany ▾" switches journeys. Inside a
          journey the bar reads "Roam | Tuscany ▾"; on Journeys, just "Roam". */}
      <nav style={{ display: "flex", alignItems: "center" }}>
        {showTripStrip && currentTripId && (
          <>
            <div
              style={{
                width: 1,
                height: 22,
                background: BAR_RULE,
                margin: "0 22px",
              }}
            />
            <div
              style={{
                display: "flex",
                alignItems: "baseline",
                gap: 12,
                minWidth: 0,
              }}
            >
              <TripSwitcher currentTripId={currentTripId} title={tripCtx?.title ?? " "} />
              {/* The dates open the journey as a calendar (27 Sep 2026): a
                  two-month summer was nine clicks of the week arrows away
                  from its last week. */}
              <span style={{ position: "relative", flexShrink: 0 }}>
                <button
                  type="button"
                  onClick={() => setCalOpen((v) => !v)}
                  disabled={!tripCtx?.days?.length}
                  aria-expanded={calOpen}
                  title="Jump to a day"
                  style={{
                    fontSize: 10,
                    fontWeight: 500,
                    color: ON_BAR_CAP,
                    letterSpacing: "0.14em",
                    whiteSpace: "nowrap",
                    background: "none",
                    border: 0,
                    padding: "2px 4px",
                    margin: "-2px -4px",
                    borderRadius: 6,
                    cursor: tripCtx?.days?.length ? "pointer" : "default",
                  }}
                  className="hover:bg-[rgba(255,255,255,0.10)]"
                >
                  {tripCtx ? formatDateRange(tripCtx.start_date, tripCtx.end_date) : " "}
                </button>
                {calOpen && tripCtx && currentTripId && (
                  <TripCalendar tripId={currentTripId} days={tripCtx.days} guest={guest} onClose={() => setCalOpen(false)} />
                )}
              </span>
            </div>

            {/* One screen (26 Sep 2026): the owner's Agenda / Plan switch is
                gone on desktop. The week is home; a day header opens that day,
                and "‹ Week" is the way back. Guests get the same week, read only
                (17 Nov 2026): the old Agenda / Map tabs are gone for everyone. */}
            {segment !== "plan" && (
              <div
                style={{
                  width: 1,
                  height: 22,
                  background: BAR_RULE,
                  margin: "0 22px",
                  flexShrink: 0,
                }}
              />
            )}

            {segment !== "plan" ? (
              <Link
                href={`/trips/${currentTripId}/plan`}
                data-testid="back-to-week"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                  padding: "6px 14px 6px 10px",
                  borderRadius: 999,
                  background: "rgba(255,255,255,0.08)",
                  boxShadow: `inset 0 0 0 1px ${BAR_RULE}`,
                  fontWeight: 600,
                  fontSize: 13,
                  color: ON_BAR,
                  textDecoration: "none",
                  flexShrink: 0,
                }}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><polyline points="15 18 9 12 15 6" /></svg>
                Week
              </Link>
            ) : null}
          </>
        )}
      </nav>

      <div style={{ flex: 1 }} />

      {/* The map's door on a narrow window (17 Nov 2026, Don's feedback): the
          week's map panel is lg-only, so between md and lg the map, Find places
          and Plan my trip had no way in. This opens the full Map page; its
          "‹ Week" is the way back. Hidden from lg, where the panel is there. */}
      {showTripStrip && currentTripId && segment === "plan" && (
        <Link
          href={`/trips/${currentTripId}/map`}
          data-testid="open-map"
          className="inline-flex lg:hidden"
          style={{
            alignItems: "center",
            gap: 6,
            padding: "6px 14px 6px 11px",
            marginRight: 14,
            borderRadius: 999,
            background: "rgba(255,255,255,0.08)",
            boxShadow: `inset 0 0 0 1px ${BAR_RULE}`,
            fontWeight: 600,
            fontSize: 13,
            color: ON_BAR,
            textDecoration: "none",
            flexShrink: 0,
          }}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden><path d="M9 4 3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5L9 4Z" /><path d="M9 4v13.5M15 6.5V20" /></svg>
          Map
        </Link>
      )}

      {/* Who this journey is shared with — faces, not a settings screen. */}
      {showTripStrip && currentTripId && !guest && (
        <div style={{ marginRight: 14 }}>
          <SharedWithFaces tripId={currentTripId} tripTitle={tripCtx?.title ?? null} />
        </div>
      )}

      {/* Plan a journey — the app's first action, as a button on the pages
          where it belongs (Journeys, Ideas). On a desktop it lived only in the
          ⋯ menu while the phone header carried a "+" and the guide said "tap
          the +" (UX audit, Sep 2026, finding 3). Inside a journey the menu
          row is enough. */}
      {!showTripStrip && (
        <NewJourneyLink
          title="Plan a journey"
          ariaLabel="Plan a journey"
          // An outlined pill with the "+" in a white badge (26 Nov 2026, his pick of three
          // shown on the live bar: he called amber "terrible" and passed over a white pill).
          className="hover:bg-[rgba(255,255,255,0.10)] transition-colors"
          style={{
            display: "inline-flex", alignItems: "center", gap: 10, height: 38,
            padding: "0 18px 0 7px", marginRight: 16, borderRadius: 999,
            color: ON_BAR, fontSize: 14, fontWeight: 500,
            letterSpacing: "-0.01em", cursor: "pointer", textDecoration: "none",
            boxShadow: "inset 0 0 0 1.5px rgba(255,255,255,0.55)",
          }}
        >
          <span
            data-testid="plan-journey-badge"
            style={{
              display: "inline-flex", alignItems: "center", justifyContent: "center",
              width: 24, height: 24, borderRadius: "50%", background: ON_BAR, color: INK, flexShrink: 0,
            }}
          >
            {/* Drawn here, heavy: Phosphor's bold plus read thin and grey at 12px on the white badge. */}
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={INK} strokeWidth="3" strokeLinecap="round" aria-hidden><path d="M12 5v14M5 12h14" /></svg>
          </span>
          Plan a journey
        </NewJourneyLink>
      )}

      {/* The world map (9 Dec 2026), between Plan a journey and the avatar on the same pages:
          a quiet disc the avatar's size, so it reads as one of the bar's own controls. */}
      {!showTripStrip && (
        <Link
          href="/world"
          title="Your world map"
          aria-label="Your world map"
          data-testid="world-door"
          className="hover:bg-[rgba(255,255,255,0.22)] transition-colors"
          style={{
            display: "inline-flex", alignItems: "center", justifyContent: "center",
            width: 32, height: 32, borderRadius: "50%", marginRight: 14, flexShrink: 0,
            background: "rgba(255,255,255,0.14)", color: ON_BAR,
          }}
        >
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden>
            <circle cx="12" cy="12" r="9" />
            <path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9M12 3c-2.5 2.6-3.8 5.6-3.8 9s1.3 6.4 3.8 9" />
          </svg>
        </Link>
      )}

      {/* No Search and no "?" here since 25 Sep 2026 (Brennan): the map has
          its own search and the Journeys page finds a journey; the guide is
          a long page nobody reads and will come back as short recordings.
          "/" and ⌘/Ctrl-K still open search from anywhere. */}
      {/* Everything reached occasionally, named, in one menu — including Plan
          a journey, which is why this renders off a journey as well as on one.
          The phone has shown this list all along; this is it at desktop width. */}
      {/* On a journey only: off one there is nothing left to put in it. */}
      {currentTripId && (
      <AppMenu
        variant="desktop"
        tripId={currentTripId}
        guest={guest}
        // Bookings, as on the phone. The sheet belongs to the open screen
        // (Agenda, Plan, Map); this row only asks for it.
        extra={showTripStrip && !guest ? [
          { key: "bookings", title: "Bookings", sub: "", icon: <Files size={15} weight="light" />, onClick: () => window.dispatchEvent(new CustomEvent("roam:open-bookings")) },
        ] : undefined}
        triggerClassName="inline-flex items-center justify-center w-[33px] h-[33px] rounded-lg text-[rgba(255,255,255,0.72)] hover:bg-[rgba(255,255,255,0.10)] transition-colors"
      />
      )}

      {/* Profile dropdown — replaces the previous direct-link avatar. */}
      <div ref={menuRef} style={{ position: "relative" }}>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-label="Profile menu"
          aria-haspopup="menu"
          aria-expanded={open}
          style={{
            display: "inline-flex",
            alignItems: "center",
            color: ON_BAR,
            background: "transparent",
            border: "none",
            cursor: "pointer",
            padding: 0,
          }}
        >
          {/* Your own Google photo — it's stored at sign-in, so the generic
              glyph is only ever a fallback for an account without one (or a
              rotated Google URL that no longer resolves). */}
          {user?.avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={user.avatarUrl}
              alt=""
              width={30}
              height={30}
              onError={() => setUser((u) => (u ? { ...u, avatarUrl: null } : u))}
              style={{ width: 30, height: 30, borderRadius: "50%", objectFit: "cover" }}
            />
          ) : (
            <UserCircle size={30} weight="light" />
          )}
          <HelpDot className="-top-0.5 -right-0.5" />
        </button>

        {open && (
          <div
            role="menu"
            style={{
              position: "absolute",
              right: 0,
              top: "calc(100% + 10px)",
              width: 224,
              background: "#fff",
              border: `1px solid ${RULE}`,
              borderRadius: 12,
              boxShadow: "0 6px 20px rgba(26,26,46,0.10)",
              overflow: "hidden",
              zIndex: 50,
            }}
          >
            <div style={{ padding: "14px 16px", borderBottom: `1px solid ${RULE}` }}>
              <div
                className="font-display italic"
                style={{
                  fontWeight: 500,
                  fontSize: 15,
                  color: INK,
                  letterSpacing: "-0.005em",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {user?.name ?? "Signed in"}
              </div>
              {user?.email && (
                <div
                  style={{
                    fontSize: 11,
                    color: CAPTION,
                    letterSpacing: "0.06em",
                    marginTop: 3,
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {user.email}
                </div>
              )}
            </div>
            {/* Journey settings used to sit here, which put the same screen
                behind two different doors depending on the width — this menu on
                desktop, the day view's menu on a phone. It lives with the rest
                of the journey now, in AppMenu. This dropdown is yours: your
                profile, your session. */}
            <ProfileLink
              role="menuitem"
              onBeforeOpen={() => setOpen(false)}
              style={{
                display: "block",
                padding: "11px 16px",
                fontSize: 13,
                color: INK,
                textDecoration: "none",
              }}
            >
              Profile
            </ProfileLink>
            {/* "How Roam works" moved to the always-visible "?" in the masthead */}
            <button
              type="button"
              role="menuitem"
              onClick={() => { setOpen(false); openHelp(); }}
              style={{ display: "block", width: "100%", textAlign: "left", padding: "11px 16px", fontSize: 13, color: INK, background: "none", border: "none", cursor: "pointer", fontFamily: "inherit" }}
            >
              Help and messages
            </button>
            <AdminDoor style={{ display: "block", padding: "11px 16px", fontSize: 13, color: INK, textDecoration: "none" }} />
            <form action={signOut} onSubmit={() => { void forgetEverything(); }}>
              <button
                type="submit"
                role="menuitem"
                style={{
                  display: "block",
                  width: "100%",
                  textAlign: "left",
                  padding: "11px 16px",
                  fontSize: 13,
                  color: INK,
                  background: "transparent",
                  border: "none",
                  cursor: "pointer",
                  fontFamily: "inherit",
                }}
              >
                Sign out
              </button>
            </form>
          </div>
        )}
      </div>
    </header>
  );
}

// The journeys for the switcher, fetched once per session on first open.
let SWITCHER_CACHE: SwitcherTrip[] | null = null;

/**
 * "Tuscany ▾" (26 Sep 2026): the journey's name opens a list of the others,
 * so switching journeys does not mean going back to Journeys first. A row
 * goes to /trips/{id}, which lands on that journey's current day.
 */
function TripSwitcher({ currentTripId, title }: { currentTripId: string; title: string }) {
  const [open, setOpen] = useState(false);
  const [trips, setTrips] = useState<SwitcherTrip[] | null>(SWITCHER_CACHE);
  const ref = useRef<HTMLDivElement | null>(null);
  const pathname = usePathname();

  useEffect(() => { setOpen(false); }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);

  useEffect(() => {
    if (!open || SWITCHER_CACHE) return;
    let cancelled = false;
    createClient()
      .from("trips")
      .select("id, title, start_date, end_date, archived")
      .then(({ data, error }) => {
        if (error) { console.error("[TripSwitcher] trips fetch failed:", error); return; }
        SWITCHER_CACHE = (data ?? []) as SwitcherTrip[];
        if (!cancelled) setTrips(SWITCHER_CACHE);
      });
    return () => { cancelled = true; };
  }, [open]);

  const today = new Date().toLocaleDateString("en-CA");
  const groups = trips ? groupTrips(trips, today) : null;

  const row = (t: SwitcherTrip) => {
    const on = t.id === currentTripId;
    return (
      <Link
        key={t.id}
        // Desktop only: straight to the week (lib/tripHref), for guests too (read only).
        href={`/trips/${t.id}/plan`}
        onClick={() => setOpen(false)}
        role="menuitem"
        aria-current={on ? "page" : undefined}
        className="flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-[#F3EFE4]"
        style={{ textDecoration: "none", color: INK, background: on ? "#F3EFE4" : undefined }}
      >
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: "block", fontSize: 14, fontWeight: on ? 600 : 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{t.title}</span>
          <span style={{ display: "block", fontSize: 10, letterSpacing: "0.12em", color: CAPTION, marginTop: 1 }}>{formatDateRange(t.start_date, t.end_date)}</span>
        </span>
        {on && (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={INK} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12l5 5 9-10" /></svg>
        )}
      </Link>
    );
  };
  const heading = (label: string) => (
    <div style={{ padding: "10px 12px 4px", fontSize: 10, fontWeight: 600, letterSpacing: "0.12em", color: CAPTION }}>{label}</div>
  );

  return (
    <div ref={ref} style={{ position: "relative", minWidth: 0 }}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        title="Switch journey"
        className="font-display italic hover:bg-[rgba(255,255,255,0.10)]"
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          margin: "-4px -8px",
          padding: "4px 8px",
          borderRadius: 8,
          border: 0,
          background: open ? "rgba(255,255,255,0.10)" : "transparent",
          cursor: "pointer",
          fontWeight: 500,
          fontSize: 17,
          color: ON_BAR,
          letterSpacing: "-0.005em",
          whiteSpace: "nowrap",
          maxWidth: 380,
        }}
      >
        <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{title}</span>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={ON_BAR_CAP} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden style={{ flexShrink: 0 }}><polyline points="6 9 12 15 18 9" /></svg>
      </button>
      {open && (
        <div
          role="menu"
          data-testid="trip-switcher"
          className="absolute z-[70] bg-white rounded-[14px] p-1.5"
          style={{ left: -8, top: 34, width: 300, maxHeight: "70vh", overflowY: "auto", border: `1px solid ${RULE}`, boxShadow: "0 16px 34px rgba(26,26,46,0.17)", fontStyle: "normal" }}
        >
          {!groups && <div style={{ padding: 12, fontSize: 13, color: CAPTION }}>Loading…</div>}
          {groups && groups.upcoming.length > 0 && heading("UPCOMING")}
          {groups?.upcoming.map(row)}
          {groups && groups.past.length > 0 && heading("PAST")}
          {groups?.past.map(row)}
          <div style={{ height: 1, background: RULE, margin: "6px 4px" }} />
          <Link href="/trips" onClick={() => setOpen(false)} role="menuitem" className="flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-[#F3EFE4]" style={{ textDecoration: "none", color: INK, fontSize: 14, fontWeight: 500 }}>
            All journeys{groups && groups.hidden > 0 ? <span style={{ color: CAPTION, fontSize: 12 }}>· {groups.hidden} more</span> : null}
          </Link>
          <Link href="/trips/new" onClick={() => setOpen(false)} role="menuitem" className="flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-[#F3EFE4]" style={{ textDecoration: "none", color: INK, fontSize: 14, fontWeight: 600 }}>
            <Plus size={14} weight="bold" /> Plan a journey
          </Link>
        </div>
      )}
    </div>
  );
}
