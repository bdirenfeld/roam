"use client";

import { useEffect, useRef, useState } from "react";
import {
  CalendarBlank,
  Coins,
  DotsThree,
  NotePencil,
  Gear,
  Question,
} from "@phosphor-icons/react";
import HelpSheet from "@/components/help/HelpSheet";
import CalendarAsk, { askForCalendar } from "@/components/deadlines/CalendarAsk";
import HelpDot from "@/components/help/HelpDot";
import { useHelpUnread } from "@/lib/help/unread";
import {
  EstimateLink,
  TripSettingsLink,
  useJourneyNotes,
} from "@/components/overlays/AppOverlays";
import type { Trip, Day } from "@/types/database";

const INK = "#1A1A2E";
const CAPTION = "rgba(26,26,46,0.62)";
const RULE = "rgba(26,26,46,0.12)";

/**
 * The app's one overflow menu.
 *
 * There used to be two: DayMenu inside the day view for phones, and
 * MastheadMenu in the desktop masthead. Same idea, same wording, separate code
 * — so every new destination had to be added twice, and three times in one day
 * it wasn't: the Estimate entry point, Ideas, and the email invite each shipped
 * reachable on a desktop and invisible on a phone. Brennan found all three.
 *
 * One component ends that. The two breakpoints differ in presentation only —
 * where it anchors and how wide it is. What is *in* it is decided by context,
 * never by screen size: journey items appear when there is a journey, and
 * owner-only items when you are not a guest.
 *
 * The one genuine exception is Search, which the desktop masthead already
 * carries as its own labelled button; a phone has nowhere else to put it.
 */
export default function AppMenu({
  variant,
  tripId,
  trip,
  days,
  guest = false,
  triggerClassName,
  targetClassName,
  wrapperClassName,
  extra,
}: {
  /** An invisible tap area inside the trigger, for a small disc (the map's, 16 Nov 2026). */
  targetClassName?: string;
  variant: "mobile" | "desktop";
  tripId: string | null;
  /** Seeds the Settings overlay — the day view already holds both. */
  trip?: Trip;
  days?: Day[];
  guest?: boolean;
  triggerClassName: string;
  /** Positions the whole control (trigger + menu); the map floats it. */
  wrapperClassName?: string;
  /**
   * Rows a host adds under the shared ones — the Plan board's "Change
   * background", "Import a booking", "Documents". They render in the same
   * register as the rest, so the menu reads as one list, not two.
   */
  extra?: { key: string; title: string; sub: string; icon: React.ReactNode; onClick: () => void }[];
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const notes = useJourneyNotes();
  const [helpOpen, setHelpOpen] = useState(false);
  const unread = useHelpUnread();
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const mobile = variant === "mobile";
  // Tiles on the phone (Brennan, 25 Sep 2026: "condense the list"): 3 across,
  // 64px each, under the disc where the thumb already is — half the height
  // of six rows. A bottom sheet was mocked and rejected: the trigger is
  // top-right, so the menu must open there, not make the thumb travel.
  // The public sample shows Help too (30 Nov 2026): its videos and walkthroughs work there, and
  // writing to us says it needs an account (demo/DemoClient).
  const ownerItems = tripId ? (guest ? 1 : 4) + (extra?.length ?? 0) + 1 : 1;
  const tileCols = Math.min(3, Math.max(1, ownerItems));

  // Tiles on the desktop too (Brennan, 25 Sep 2026): the same two rows.
  const itemStyle: React.CSSProperties = {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    width: 64,
    height: 58,
    padding: "4px 2px",
    borderRadius: 9,
    textAlign: "center",
    background: "transparent",
    border: "none",
    cursor: "pointer",
    textDecoration: "none",
  };

  const glyphStyle: React.CSSProperties = {
    width: 24,
    height: 24,
    borderRadius: 7,
    background: mobile ? "#F3F4F6" : "#FFFFFF",
    border: mobile ? "none" : `1px solid ${RULE}`,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    color: CAPTION,
    flex: "none",
  };

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const Label = ({ title, sub: _sub }: { title: string; sub?: string }) => (
    <span style={{ display: "block", fontSize: 11, color: INK, lineHeight: 1.2, fontWeight: 500, alignSelf: "center", maxWidth: "100%" }}>
      {title}
    </span>
  );

  const owner = !guest;

  return (
    // A host that floats the control passes its own positioning; the default
    // is `relative` so the dropdown anchors to the trigger. Never both: with
    // `relative` and `absolute` on one element Tailwind's later rule wins and
    // the map's floated menu landed in flow, under the canvas.
    <div ref={ref} className={`flex-shrink-0 ${wrapperClassName ?? "relative"}`}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={triggerClassName}
        title="More"
        aria-label="More options"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        {targetClassName && <span aria-hidden="true" data-testid="menu-target" className={targetClassName} />}
        <span className="relative"><DotsThree size={mobile ? 20 : 18} weight={mobile ? "light" : "bold"} /><HelpDot className="-top-1 -right-1" /></span>
      </button>

      {/* Solid white, no blur (24 Sep 2026): the old bg-white/97 was not a
          Tailwind opacity step, so no background was ever generated and the
          menu was transparent over the phone Map — pins and city labels read
          straight through it.
          Its z-index only orders it against its host's other children. Every
          phone host (JourneyHeader, the map's menu disc) is its own stacking
          context at layer 65, so a bigger number here lifts it past nothing
          outside; if the menu is hidden, raise the HOST. lib/ui/layers.test.ts
          holds it to that. */}
      {open && (
        <div
          role="menu"
          className={
            mobile
              ? "absolute right-0 top-full mt-1.5 z-50 bg-white rounded-xl p-1.5 overflow-hidden"
              : "absolute right-0 z-[60] rounded-xl"
          }
          style={
            mobile
              // A hairline as well as the shadow: over the white day strip the
              // shadow alone left no edge (Brennan, 25 Sep 2026).
              ? { display: "grid", gridTemplateColumns: `repeat(${tileCols}, 64px)`, gap: 2, border: `1px solid ${RULE}`, boxShadow: "0 16px 34px rgba(26,26,46,0.17)" }
              : {
                  top: "calc(100% + 8px)",
                  display: "grid",
                  gridTemplateColumns: `repeat(${tileCols}, 64px)`,
                  gap: 2,
                  background: "#FFFFFF",
                  border: `1px solid ${RULE}`,
                  boxShadow: "0 16px 34px rgba(26,26,46,0.17)",
                  padding: 6,
                }
          }
        >
          {tripId && (
            <>
              {owner && (
                <EstimateLink
                  tripId={tripId}
                  role="menuitem"
                  ariaLabel="Budget"
                  onBeforeOpen={() => setOpen(false)}
                  style={itemStyle}
                >
                  <span style={glyphStyle}>
                    <Coins size={15} weight="light" />
                  </span>
                  <Label title="Budget" />
                </EstimateLink>
              )}

              <button
                role="menuitem"
                onClick={() => { setOpen(false); notes.open(tripId); }}
                style={itemStyle}
              >
                <span style={glyphStyle}>
                  <NotePencil size={15} weight="light" />
                </span>
                <Label title="Notes" />
              </button>

              {/* One order on every tab, most-used first. Budget leads: it is
                  the number you keep coming back to while a journey is being
                  planned, and it sat fifth until Brennan said so (19 Sep 2026).
                  Then notes and bookings daily,
                  Share now and then,
                  Settings last. No dividers — plain rows. */}
              {extra?.map((item) => (
                <button
                  key={item.key}
                  role="menuitem"
                  onClick={() => { setOpen(false); item.onClick(); }}
                  style={itemStyle}
                >
                  <span style={glyphStyle}>{item.icon}</span>
                  <Label title={item.title} />
                </button>
              ))}

              {/* Reminders (2 Dec 2026, Brennan's yes; not "Calendar": the date at the top already opens one): booking deadlines into the phone's calendar,
                  for anyone who said "Not now" to the one-time ask, or a second phone. */}
              {owner && (
                <button
                  role="menuitem"
                  data-testid="menu-calendar"
                  onClick={() => { setOpen(false); askForCalendar({ tripId, force: true }); }}
                  style={itemStyle}
                >
                  <span style={glyphStyle}>
                    <CalendarBlank size={15} weight="light" />
                  </span>
                  <Label title="Reminders" />
                </button>
              )}

              {/* No Stay tile (6 Oct 2026, Brennan's yes): Where to stay's door
                  is the Stays row of To book in Bookings (ToBookSection, same
                  path: /map?stays=1 on the phone, /plan?stays=1 on a computer,
                  lib/booking/search whereToStayHref). Plan my trip's "Planned
                  N places" bar on the week is the other. */}

              {/* Share and Settings were two rows opening the same screen —
                  sharing lives in one block inside Settings. One row now, opened
                  at the Share block; the settings are just above it. That puts
                  the menu back at six rows (audit, 23 Sep 2026). */}
              {owner && (
                <TripSettingsLink
                  tripId={tripId}
                  section="share"
                  trip={trip}
                  days={days}
                  role="menuitem"
                  ariaLabel="Share & settings"
                  onBeforeOpen={() => setOpen(false)}
                  style={itemStyle}
                >
                  <span style={glyphStyle}>
                    {/* A gear, not the share glyph (13 Oct 2026, his pick of mock A): the tile
                        says Settings, and the share glyph was left over from "Share & settings".
                        It still opens at the Share block. */}
                    <Gear size={15} weight="light" />
                  </span>
                  <Label title="Settings" />
                </TripSettingsLink>
              )}

              {/* Help (24 Nov 2026, his yes to the mock): Videos and Walkthrough were
                  two tiles; they are rows in the Help sheet now, under the box
                  that writes to Brennan. Six tiles become five. */}
              {(
              <button
                role="menuitem"
                aria-label={unread ? "Help, new reply" : "Help"}
                onClick={() => { setOpen(false); setHelpOpen(true); }}
                style={itemStyle}
              >
                <span style={{ ...glyphStyle, position: "relative" }}>
                  <Question size={15} weight="light" />
                  <HelpDot className="-top-1 -right-1" />
                </span>
                <Label title="Help" />
              </button>
              )}
            </>
          )}

        </div>
      )}

      {helpOpen && <HelpSheet guest={guest} onClose={() => setHelpOpen(false)} />}
      <CalendarAsk tripId={guest ? null : tripId} />
    </div>
  );
}
