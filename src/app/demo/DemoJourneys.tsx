'use client';
import dynamic from 'next/dynamic';
import AppHeader from '@/components/ui/AppHeader';
import FirstScreen from '@/components/trips/FirstScreen';
import type { Trip } from '@/types/database';

const DesktopMasthead = dynamic(() => import('@/components/ui/DesktopMasthead'), { ssr: false });

// The Journeys screen a new account opens on (FirstScreen, 24 Nov 2026), with every example trip
// already built (Paris, then Italy, 1 Dec 2026): where the demo's back button and the Roam wordmark lead. Same markup as
// app/(app)/trips/page.tsx for someone whose only journey is the example.
export default function DemoJourneys({ trips }: { trips: Trip[] }) {
  const [first, ...rest] = trips;
  return <div>
    <DesktopMasthead previewPath="/trips" />
    <AppHeader showNewTrip />
    <div className="md:max-w-[1100px] md:mx-auto md:px-14 md:pt-10 md:pb-12">
      <div className="px-4 pt-3 pb-6 md:px-0 md:pt-0 md:pb-0 md:mt-2">
        <FirstScreen sample={first ?? null} sampleHref={first ? `/trips/${first.id}` : undefined} more={rest.map((t) => ({ trip: t, href: `/trips/${t.id}` }))} free />
      </div>
    </div>
  </div>;
}
