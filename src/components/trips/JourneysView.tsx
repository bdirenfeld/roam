"use client";

import { useEffect } from "react";
import { unlimited } from "@/lib/paywall/allowance";
import AppHeader from "@/components/ui/AppHeader";
import TripCard from "@/components/ui/TripCard";
import FirstScreen from "@/components/trips/FirstScreen";
import PastJourneysList from "@/components/trip/PastJourneysList";
import YearView from "@/components/trips/YearView";
import CollapsibleSection from "@/components/trip/CollapsibleSection";
import { onlySample } from "@/lib/sampleTrip/plan";
import { showNudge } from "@/lib/connect/ai";
import { openAsk, useAi } from "@/components/connect/aiStore";
import type { Arranged } from "@/lib/trips/arrange";
import type { Journeys } from "@/lib/offline/journeys";
import type { Trip } from "@/types/database";

/** The Journeys page, drawn from its data alone: the server's on a first visit, the phone's after that. */
export default function JourneysView({ data, arranged, phone }: { data: Journeys; arranged: Arranged; phone: boolean }) {
  const { trips, userId, profile } = data;
  const { upcoming, past, archived, hrefs, openDays } = arranged;
  // Until there is a journey besides the example, the first screen shows.
  const firstSample: Trip | null = trips.find((t) => t.user_id === userId) ?? null;
  // The year strip only means anything once a journey has real dates.
  const hasDatedTrips = trips.some((t) => t.start_date && t.end_date);
  // Connect your AI (30 Dec 2026): asked the first three times Roam is opened, then dropped.
  // Until we know (a first visit's first moment) the empty screen leads with it, as most new
  // people have no AI connected; the bar above the journeys waits, so nothing jumps for the rest.
  const ai = useAi();
  const nudge = showNudge(ai.status, ai.seen);
  // With journeys there is no photo card to ask, so a small window does, once per opening of Roam.
  const hasJourneys = !onlySample(trips);
  useEffect(() => { if (nudge && hasJourneys) openAsk(); }, [nudge, hasJourneys]);

  return (
    // White on a computer too (27 Dec 2026): the phone, Plan, Settings and Budget are white; grey was only here and on /profile.
    <div data-testid="journeys-root" className="md:bg-white md:min-h-[calc(100dvh-64px)]">
      <AppHeader avatarUrl={profile?.avatar_url} showNewTrip showWorld showAi />

      {/* Desktop bounded column; mobile passes through */}
      <div className="md:max-w-[1100px] md:mx-auto md:px-14 md:pt-10 md:pb-12">

        {/* No page heading. Both headers already say Journeys immediately
            above this, and repeating it cost a line for nothing. */}


        {/* pt-3 on a phone: the header's rule sat directly on the first
            journey's cover with nothing between them. Desktop already had its
            own air from md:pt-10 above. */}
        <div className="px-4 pt-3 pb-6 md:px-0 md:pt-0 md:pb-0 md:mt-2">
          {!onlySample(trips) ? (
            <>
              {/* Upcoming — stacked on mobile, 2-up grid on desktop */}
              {upcoming.length > 0 && (
                <div className="space-y-3 mb-8 md:space-y-0 md:grid md:grid-cols-2 md:gap-7 md:mb-14">
                  {upcoming.map((trip: Trip) => (
                    <TripCard key={trip.id} trip={trip} href={hrefs[trip.id]} owner={trip.user_id === userId} marks={data.marks[trip.id]} phone={phone} marksPhoneDayId={openDays[trip.id] ?? null} />
                  ))}
                </div>
              )}

              {/* When to go sits with the journeys it describes, below them
                  rather than above: a question you sit down to ask, not
                  something you pass on the way in. Only once a journey has
                  real dates. Everyone has it (23 Dec 2026); the birthdays and
                  the school calendar are one household's, so `familyDates`
                  is null for everyone else and neither is drawn. */}
              {hasDatedTrips && (
                <div className="-mx-4 md:mx-0">
                  <YearView
                    familyDates={data.familyDates}
                    userId={userId}
                    trips={trips.map((t: Trip) => ({
                      id: t.id,
                      title: t.title,
                      destination: t.destination,
                      start_date: t.start_date,
                      end_date: t.end_date,
                      archived: t.archived === true,
                      destination_lat: t.destination_lat,
                      destination_lng: t.destination_lng,
                      href: hrefs[t.id],
                    }))}
                  />
                </div>
              )}

              {/* Past journeys — folded away by default. Date-past rows are
                  delete-only; there's nothing to restore. */}
              {past.length > 0 && (
                <CollapsibleSection
                  label="Past journeys"
                  className="mt-7 mb-3 md:mt-10"
                >
                  <PastJourneysList trips={past} hrefByTrip={hrefs} userId={userId || null} />
                </CollapsibleSection>
              )}

              {/* Archived — shelved on purpose, whatever their dates. Only
                  rendered when something is archived. Restore puts a future
                  trip back in Upcoming; a date-past one lands in Past above. */}
              {archived.length > 0 && (
                <CollapsibleSection label="Archived">
                  <PastJourneysList trips={archived} hrefByTrip={hrefs} userId={userId || null} />
                </CollapsibleSection>
              )}
            </>
          ) : (
            <FirstScreen sample={firstSample} sampleHref={firstSample ? hrefs[firstSample.id] : undefined} free={!unlimited(profile)} ai={!ai.status || nudge ? "nudge" : "plain"} />
          )}
        </div>
      </div>
    </div>
  );
}
