"use client";

import { useEffect, useState } from "react";
import { nextDue, whenLabel, timesLine, type Deadline } from "@/lib/deadlines/deadlines";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DotsThree, Archive, Trash, Copy, GearSix } from "@phosphor-icons/react";
import TripCover from "./TripCover";
import { createClient } from "@/lib/supabase/client";
import { deleteJourney } from "@/lib/deleteJourney";
import { useToast } from "@/components/ui/Toast";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { setTripArchived } from "@/lib/tripArchive";
import { tripCountdown } from "@/lib/trips/countdown";
import { localDate } from "@/lib/isSameLocalDay";
import Pieces from "./Pieces";
import BookingMarks from "./BookingMarks";
import { bookingsHref, type BookingMark } from "@/lib/booking/marks";
import JourneyMenu from "./JourneyMenu";
import CopyJourneySheet from "@/components/trip/CopyJourneySheet";
import type { Trip } from "@/types/database";
import { SAMPLE_NAME, SAMPLE_TITLE } from "@/lib/sampleTrip/itinerary";
import { useTripSettings } from "@/components/overlays/AppOverlays";

interface Props {
  trip: Trip;
  // Where a tap goes, resolved upstream by lib/tripHref (the week on a
  // computer, the day on a phone). Falls back to the trip root when absent.
  href?: string;
  /** The signed-in person owns it: only then does the ⋯ offer "Copy to new dates" (7 Oct 2026). */
  owner?: boolean;
  /** Flights, stays, car: booked or not, in the photo's corner (25 Nov 2026). Absent: none drawn. */
  marks?: BookingMark[];
  /** Booking deadlines still to do: the next one shows in its last two weeks (29 Nov 2026). */
  deadlines?: Deadline[];
  /** A phone: the marks lead to this day with Bookings open (null: no link). */
  marksPhoneDayId?: string | null;
  phone?: boolean;
}

function tripNights(start: string, end: string): number {
  return Math.round(
    (new Date(end + "T00:00:00").getTime() - new Date(start + "T00:00:00").getTime()) /
      (1000 * 60 * 60 * 24)
  );
}

function formatDateCompact(start: string, end: string): string {
  const s = new Date(start + "T00:00:00");
  const e = new Date(end   + "T00:00:00");
  const sMonth = s.toLocaleDateString("en-US", { month: "short" }).toUpperCase();
  const eMonth = e.toLocaleDateString("en-US", { month: "short" }).toUpperCase();
  const sDay   = s.getDate();
  const eDay   = e.getDate();
  const nights = tripNights(start, end);
  const nightsStr = `${nights} ${nights === 1 ? "NIGHT" : "NIGHTS"}`;
  if (sMonth === eMonth) return `${sMonth} ${sDay}–${eDay} · ${nightsStr}`;
  return `${sMonth} ${sDay} – ${eMonth} ${eDay} · ${nightsStr}`;
}

export default function TripCard({ trip, href, owner = false, marks, marksPhoneDayId, phone = false, deadlines }: Props) {
  const router = useRouter();
  const [menuOpen,      setMenuOpen]      = useState(false);
  const { open: openSettings } = useTripSettings();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting,      setDeleting]      = useState(false);
  const [copying,       setCopying]       = useState(false);
  useEscapeKey(() => setConfirmDelete(false), confirmDelete && !deleting);

  // The countdown at the end of the caption (6 Oct 2026, Brennan): "IN 5
  // MONTHS", "TOMORROW", "DAY 3 OF 4", "JUST BACK". Worked out in the BROWSER
  // after mount, from the reader's local date: the server runs on UTC and
  // would call it tomorrow from 8pm Eastern (see DayHeading). The server and
  // the first client render both show no countdown, so hydration agrees.
  const [countdown, setCountdown] = useState<string | null>(null);
  useEffect(() => {
    setCountdown(tripCountdown(trip.start_date, trip.end_date, localDate(new Date())));
  }, [trip.start_date, trip.end_date]);
  const isSample = trip.title === SAMPLE_TITLE;
  const caption = formatDateCompact(trip.start_date, trip.end_date);

  const { toast } = useToast();
  // Said and undoable (6 Oct 2026, taps audit): Archive used to fold the card
  // away with no word, so a slip of the thumb looked like the journey vanished.
  // Same toast and Undo as Settings' Archive (TripSettingsClient).
  const handleArchive = async () => {
    const failure = await setTripArchived(createClient(), trip.id, true);
    if (failure) {
      console.error("Failed to archive journey:", failure);
      toast({ message: "Couldn't archive this journey. Try again." });
      return;
    }
    router.refresh();
    toast({
      message: `${trip.title} archived`,
      undo: async () => {
        const undoFailure = await setTripArchived(createClient(), trip.id, false);
        if (undoFailure) { toast({ message: "Couldn't bring it back. Try again." }); return; }
        router.refresh();
      },
    });
  };

  const handleDelete = async () => {
    if (deleting) return;
    setDeleting(true);
    const failure = await deleteJourney(createClient(), trip.id);
    setDeleting(false);
    setConfirmDelete(false);
    if (failure) { toast({ message: failure }); return; }
    router.refresh();
  };

  return (
    <>
      <div className="group relative">
        {/* The name is drawn over this link, not inside it (see the caption below), so the link names itself. */}
        <Link href={href ?? `/trips/${trip.id}`} className="block" data-testid="trip-card-link" aria-label={`${isSample ? SAMPLE_NAME : trip.title}, ${caption}`}>
          <article className="rounded-2xl overflow-hidden border border-gray-100 bg-white active:scale-[0.99] transition-all duration-150 [@media(hover:hover)]:group-hover:shadow-[0_0_0_1.5px_rgba(196,98,45,0.3)]">

            {/* The name and dates sit on the photograph rather than in a white
                block beneath it. That block was ~90px of chrome per card; at
                four journeys the page became a scroll. A card is now just the
                picture and its caption. */}
            <div className="relative">
              <TripCover
                destination={trip.destination}
                coverImageUrl={trip.cover_image_url ?? null}
                lat={trip.destination_lat}
                lng={trip.destination_lng}
                className="w-full h-[168px] md:h-[260px]"
              />

              {/* Scrim — the photographs vary, so the caption needs its own
                  ground rather than trusting whatever is behind it. */}
              <div
                className="absolute inset-x-0 bottom-0 pointer-events-none"
                style={{
                  height: "62%",
                  background:
                    "linear-gradient(to top, rgba(12,12,20,0.78) 0%, rgba(12,12,20,0.42) 45%, rgba(12,12,20,0) 100%)",
                }}
              />

              {isSample && <span className="absolute top-3 left-3 rounded-full bg-white px-3 py-1 text-[13px] font-semibold text-activity">Example</span>}

            </div>
          </article>
        </Link>

        {/* The caption lies OVER the card's link rather than inside it (25 Nov 2026):
            the booking marks beside the name are a link of their own, and a link
            cannot sit in a link. It lets every click through to the card except
            on the marks (pointer-events). 1px in from the foot and sides for the
            article's border. */}
        <div className="pointer-events-none absolute inset-x-px bottom-px px-4 pb-3.5" data-testid="trip-caption">
          <h3 className="text-[19px] md:text-xl font-normal text-white leading-snug">
            {isSample ? SAMPLE_NAME : trip.title}
          </h3>
          <p
            className="text-[10.5px] tracking-widest uppercase mt-0.5"
            style={{ color: "rgba(255,255,255,0.72)" }}
          >
            {/* Pieces wraps between pieces, never inside one: on a narrow
                phone a long caption puts the countdown on the next line
                whole (6 Oct 2026, Brennan). */}
            <Pieces text={countdown ? `${caption} · ${countdown}` : caption} />
          </p>
        </div>

        {/* The booking marks: the photo's top LEFT, on one line with the ⋯ at its top right
            (swapped right on 25 Nov, back on the 26th at his ask: final). */}
        {marks && (
          <BookingMarks
            title={isSample ? SAMPLE_NAME : trip.title}
            marks={marks}
            href={phone ? (marksPhoneDayId ? bookingsHref(trip.id, marksPhoneDayId) : null) : bookingsHref(trip.id)}
          />
        )}

        {/* The next booking deadline in its last two weeks (29 Nov 2026, mock approved): one tap to Bookings. */}
        {deadlines && deadlines.length > 0 && (
          <DueReminder deadlines={deadlines} href={phone ? (marksPhoneDayId ? bookingsHref(trip.id, marksPhoneDayId) : null) : bookingsHref(trip.id)} />
        )}

        {/* ··· menu — one deliberate door for manage actions. Always visible, on a
            computer too (26 Nov 2026, his ask: "not wait until someone mouses
            over"); it was hover-reveal there, and with the booking marks at the
            top left the empty right corner read as lopsided. Delete stays
            behind its own confirmation. */}
        <button
          onClick={() => setMenuOpen((v) => !v)}
          className="absolute top-1 right-1 z-10 w-9 h-9 rounded-full flex items-center justify-center"
          aria-label={`Options for ${trip.title}`}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
        >
          {/* Dots alone, no chip. A white disc with dark dots was the loudest
              thing on a card whose whole job is the photograph (Brennan, Sep
              2026). White glyph plus a soft shadow reads on a bright Tuscan sky
              and on a dark Toronto one without painting a hole in either. The
              tap target grows to 36px as the chrome goes, so it is easier to
              hit than the 28px disc it replaces. */}
          <span aria-hidden="true" data-testid="trip-options-target" className="absolute -inset-1" />
          <DotsThree size={22} weight="bold" color="#fff" style={{ filter: "drop-shadow(0 1px 3px rgba(0,0,0,0.55))" }} />
        </button>

        {menuOpen && (
          // No "Change cover" here (6 Oct 2026, Brennan: changing the cover
          // isn't needed; covers are picked from the destination). Copy to new
          // dates first, owner only (7 Oct 2026, mock t07).
          <JourneyMenu
            onClose={() => setMenuOpen(false)}
            items={[
              // Settings without going into the journey first (Brennan, 16 Nov 2026):
              // the same sheet, over the list; closing it leaves you on Journeys.
              ...(owner ? [{ label: "Settings", icon: <GearSix size={14} weight="light" className="text-gray-500" />, onSelect: () => openSettings(trip.id, { trip }) }] : []),
              ...(owner ? [{ label: "Copy to new dates", icon: <Copy size={14} weight="light" className="text-gray-500" />, onSelect: () => setCopying(true) }] : []),
              { label: "Archive", icon: <Archive size={14} weight="light" className="text-gray-500" />, onSelect: handleArchive },
              { label: "Delete…", icon: <Trash size={14} weight="light" className="text-red-400" />, onSelect: () => setConfirmDelete(true), danger: true },
            ]}
          />
        )}
      </div>

      {copying && <CopyJourneySheet trip={trip} onClose={() => setCopying(false)} />}

      {/* Delete confirmation — same sheet pattern as Past journeys */}
      {confirmDelete && (
        <>
          <div
            className="fixed inset-0 bg-black/40 z-[60]"
            onClick={() => !deleting && setConfirmDelete(false)}
          />
          <div
            className="fixed bottom-0 left-0 right-0 bg-white rounded-t-2xl z-[60] max-w-mobile mx-auto flex flex-col"
            style={{ maxHeight: "85vh" }}
          >
            <div className="flex justify-center pt-3 pb-1 flex-shrink-0">
              <div className="w-9 h-1 bg-gray-200 rounded-full" />
            </div>
            <div className="flex-1 overflow-y-auto px-5 pt-3">
              <h2 className="text-[22px] text-gray-900 mb-2 font-display">
                Delete &ldquo;{trip.title}&rdquo;?
              </h2>
              <p className="text-[14px] text-gray-500 leading-relaxed">
                {"Every day, place and note in it goes too. There’s no undo. Archive puts it away instead."}
              </p>
            </div>
            <div className="flex-shrink-0 px-5 pt-4 pb-10 space-y-2.5">
              <button
                onClick={handleDelete}
                disabled={deleting}
                className="w-full py-3.5 rounded-full bg-[#1A1A2E] text-white text-[15px] font-semibold disabled:opacity-50 active:scale-[0.99] transition-all"
              >
                {deleting ? "Deleting…" : "Delete permanently"}
              </button>
              <button
                onClick={() => setConfirmDelete(false)}
                disabled={deleting}
                className="w-full py-3.5 rounded-xl text-[15px] font-medium text-gray-500 active:scale-[0.99] transition-all disabled:opacity-40"
                style={{ background: "white", border: "0.5px solid rgba(0,0,0,0.10)" }}
              >
                Keep this journey
              </button>
            </div>
          </div>
        </>
      )}
    </>
  );
}

/**
 * "⏰ Takayama to Kanazawa bus · Tonight · 7:00 PM your time" over the photo (29 Nov 2026). Worked
 * out in the browser, after the page arrives, so "tonight" is the traveller's tonight.
 */
function DueReminder({ deadlines, href }: { deadlines: Deadline[]; href: string | null }) {
  const [line, setLine] = useState<{ title: string; when: string; time: string } | null>(null);
  useEffect(() => {
    const now = new Date();
    const next = nextDue(deadlines, new Set(), now);
    if (!next) { setLine(null); return; }
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const t = timesLine(next.due_at, next.time_zone, tz);
    setLine({ title: next.title, when: whenLabel(next.due_at, now, next.time_zone).label, time: t.includes(" · ") ? t.split(" · ").pop()! : t });
  }, [deadlines]);
  if (!line) return null;
  const body = (
    <>
      <span aria-hidden="true" className="text-[15px]">⏰</span>
      <span className="flex-1 min-w-0">
        <span className="block truncate text-[13.5px] font-semibold" style={{ color: "#1A1A2E" }}>{line.title}</span>
        <span className="block truncate text-[11.5px] mt-px" style={{ color: "#B0541F" }}>{line.when} · {line.time}</span>
      </span>
      {href && <span aria-hidden="true" className="text-[17px]" style={{ color: "rgba(26,26,46,0.4)" }}>›</span>}
    </>
  );
  const cls = "absolute left-3 right-3 top-11 z-10 flex items-center gap-2 rounded-xl px-2.5 py-2 bg-white/95 shadow-[0_2px_10px_rgba(0,0,0,0.18)]";
  return href
    ? <Link href={href} data-testid="due-reminder" className={cls} onClick={(e) => e.stopPropagation()}>{body}</Link>
    : <div data-testid="due-reminder" className={cls}>{body}</div>;
}
