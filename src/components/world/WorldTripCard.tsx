"use client";

// A journey's card on the world map (10 Dec 2026, his ask): the same small white card as a
// place's (MapPinPopup) — photo square, name, a kind pill, one line of dates — instead of the
// Journeys page's big photo card. Tap anywhere, or "Open journey", to go in. No menu here.
import { useEffect, useState } from "react";
import Link from "next/link";
import TripCover from "@/components/ui/TripCover";
import { tripCountdown } from "@/lib/trips/countdown";
import { localDate } from "@/lib/isSameLocalDay";
import { isPastJourney } from "@/lib/tripRecency";
import type { Trip } from "@/types/database";

const INK = "#1A1A2E";

function dateLine(start: string, end: string): string {
  const s = new Date(start + "T00:00:00"), e = new Date(end + "T00:00:00");
  const m = (d: Date) => d.toLocaleDateString("en-US", { month: "short" });
  const nights = Math.round((e.getTime() - s.getTime()) / 86400000);
  const range = m(s) === m(e) ? `${m(s)} ${s.getDate()}–${e.getDate()}` : `${m(s)} ${s.getDate()} – ${m(e)} ${e.getDate()}`;
  return `${range} · ${nights} ${nights === 1 ? "night" : "nights"}`;
}

export default function WorldTripCard({ trip, href, onClose }: { trip: Trip; href?: string; onClose: () => void }) {
  // The countdown is the reader's local date, worked out after mount (TripCard's rule).
  const [countdown, setCountdown] = useState<string | null>(null);
  useEffect(() => { setCountdown(tripCountdown(trip.start_date, trip.end_date, localDate(new Date()))); }, [trip.start_date, trip.end_date]);
  const past = isPastJourney(trip);
  const pill = past ? { label: "Been", color: "#1D9E75" } : { label: "Booked", color: INK };
  const when = countdown ? countdown.charAt(0) + countdown.slice(1).toLowerCase() : null;
  const to = href ?? `/trips/${trip.id}`;

  return (
    <div className="relative bg-white rounded-2xl p-4 shadow-xl" data-testid="world-trip-card">
      <div className="flex gap-3">
        <Link href={to} className="flex-shrink-0" aria-label={`Open ${trip.title}`}>
          <TripCover destination={trip.destination} coverImageUrl={trip.cover_image_url ?? null} lat={trip.destination_lat} lng={trip.destination_lng}
            className="w-14 h-14 rounded-xl overflow-hidden" />
        </Link>
        <div className="min-w-0 flex-1">
          <Link href={to} className="block text-[18px] font-semibold leading-tight truncate" style={{ color: INK }}>{trip.title}</Link>
          <span className="inline-block mt-1.5 rounded-md px-1.5 py-[3px] text-[11.5px] font-semibold" style={{ background: `${pill.color}14`, color: pill.color }}>{pill.label}</span>
        </div>
        <button type="button" onClick={onClose} aria-label="Close"
          className="relative w-[30px] h-[30px] flex-shrink-0 rounded-full flex items-center justify-center" style={{ background: "rgba(26,26,46,0.06)" }}>
          <span aria-hidden="true" className="absolute -inset-1.5" />
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={INK} strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </div>
      <p className="mt-2.5 text-[13px] text-gray-600">{dateLine(trip.start_date, trip.end_date)}{when ? ` · ${when}` : ""}</p>
      <Link href={to} data-testid="world-trip-open"
        className="mt-3 inline-flex items-center gap-1.5 rounded-full h-[34px] px-3.5 whitespace-nowrap active:opacity-70 transition-opacity"
        style={{ background: "rgba(26,26,46,0.06)", fontWeight: 500, fontSize: "12.5px", color: INK }}>
        Open journey
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={INK} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
      </Link>
      {/* The pin's point, as on a place card. */}
      <span aria-hidden="true" className="absolute left-1/2 -bottom-[7px] w-3.5 h-3.5 bg-white rotate-45 -translate-x-1/2" />
    </div>
  );
}
