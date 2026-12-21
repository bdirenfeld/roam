"use client";

// ── Bookings, in Journey settings (1 Oct 2026) ────────────────────────────
// One row: what is booked — flights, hotels, a rental car, one line each
// (lib/bookings/summary) — or, with nothing yet, an Upload button. Brennan:
// "in settings you should have the ability to enter your hotel and flight",
// and when you haven't, "the best way is to upload the document later and the
// app will populate the cards for you". Upload reads the confirmation and
// shows Bookings' own check-and-add sheet (useBookingUpload, shared with a new
// journey's "Upload a booking"); tapping a booked row opens Bookings. Reads
// its own cards, so the page needs no new plumbing.

import { useCallback, useEffect, useState } from "react";
import type { Day } from "@/types/database";
import { createClient } from "@/lib/supabase/client";
import { bookingCounts, bookingLines, type BookingCard, type BookingLine } from "@/lib/bookings/summary";
import type { ReactNode } from "react";
import DocumentsSheet from "@/components/plan/DocumentsSheet";
import { useBookingUpload } from "./useBookingUpload";

const INK = "#1A1A2E";
const ACTION = "#B0541F";
const FAINT = "rgba(26,26,46,0.5)";

/** onLeave: a Bookings row opened another screen, so Settings must get out of its way (21 Dec 2026: a tap on
 *  Stays changed the day behind Settings and looked dead).
 *  glyph: Settings' look (9 Dec 2026) — an icon where the grey caps label was, no row rule of its own. */
export default function BookingsSection({ tripId, days, endDate, glyph, onLeave }: { tripId: string; days: Day[]; endDate: string; glyph?: ReactNode; onLeave?: () => void }) {
  const [lines, setLines] = useState<BookingLine[] | null>(null);
  const [showDocs, setShowDocs] = useState(false);

  const load = useCallback(async () => {
    const { data } = await createClient()
      .from("cards")
      .select("id, day_id, place_id, status, confirmed, start_time, details, place:places(sub_type, title, address)")
      .eq("trip_id", tripId)
      .not("day_id", "is", null);
    setLines(bookingLines(days.map((d) => ({ id: d.id, date: d.date })), (data ?? []) as unknown as BookingCard[], endDate));
  }, [tripId, days, endDate]);
  useEffect(() => { void load(); }, [load]);
  const upload = useBookingUpload({ tripId, days, onAdded: () => { void load(); }, onOpen: () => setShowDocs(false) });

  const empty = lines !== null && lines.length === 0;
  // One plain row like its siblings (Brennan, 20 Dec 2026): "Bookings", and on
  // the right either an orange "Upload" (nothing booked yet: the one thing to
  // do) or the grey counts. The whole row is the tap: Upload, or open Bookings.
  const tint = empty ? ACTION : FAINT;
  return (
    <div id="bookings">
      {upload.element}
      <button
        type="button"
        onClick={empty ? upload.pick : () => setShowDocs(true)}
        disabled={lines === null || upload.reading}
        className="w-full flex items-center text-left px-4 min-h-[52px] py-2"
        data-testid="bookings-row"
      >
        {glyph}
        <span className="flex-1 text-[15px]" style={{ color: INK }}>Bookings</span>
        {lines !== null && (
          <span className={`ml-2 truncate ${empty ? "text-[14px] font-semibold" : "text-[13px]"}`} style={{ color: tint }}>
            {upload.reading ? "Reading…" : empty ? "Upload" : bookingCounts(lines)}
          </span>
        )}
        <span aria-hidden="true" className="text-[14px] flex-shrink-0 ml-2" style={{ color: tint }}>›</span>
      </button>
      {showDocs && <DocumentsSheet tripId={tripId} onClose={() => setShowDocs(false)} onLeave={() => { setShowDocs(false); onLeave?.(); }} reading={upload.reading} readingLabel={upload.readingLabel} onImport={upload.pick} onAddByHand={() => { setShowDocs(false); upload.addByHand(); }} />}
    </div>
  );
}
