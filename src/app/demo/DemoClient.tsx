'use client';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import dynamic from 'next/dynamic';
import { GlobalSearchProvider } from '@/components/search/GlobalSearch';
import { AppOverlaysProvider } from '@/components/overlays/AppOverlays';
import { ToastProvider } from '@/components/ui/Toast';
import { installStub } from './dataAdapter';
import { DEMO_CARDS, DEMO_DAYS, DEMO_TRIP, DEMO_WEEK, DEMO_PLACES, DEMO_SAVED, demoDeadlines } from './fixtures';
import { PARIS_CARDS, PARIS_DAYS, PARIS_HOME, PARIS_OWNER, PARIS_PEOPLE, PARIS_PLACES, PARIS_SAVED, PARIS_TRIP, parisDeadlines, parisRoute } from './parisFixtures';
import DemoJourneys from './DemoJourneys';
import { DEMO_STORAGE_KEY, EXAMPLES, OLD_STORAGE_KEYS, exampleOf } from './storageKey';
import { ITALY_CARDS, ITALY_DAYS, ITALY_PEOPLE, ITALY_PLACES, ITALY_SAVED, ITALY_TRIP, italyDeadlines, italyRoute } from './italy/fixtures';
import { CRUISE_CARDS, CRUISE_DAYS, CRUISE_PEOPLE, CRUISE_PLACES, CRUISE_SAVED, CRUISE_TRIP, cruiseDeadlines, cruiseRoute } from './cruise/fixtures';
import { JAPAN_CARDS, JAPAN_DAYS, JAPAN_PEOPLE, JAPAN_PLACES, JAPAN_SAVED, JAPAN_TRIP, japanDeadlines, japanRoute } from './japan/fixtures';
import SampleBooking from './SampleBooking';
import { createTrainingState, practiceDestinations } from './trainingState';
import { setLandingDemoShare } from '@/lib/landingDemoClient';

// Who each example is shared with (1 Dec 2026), so Settings opens with a link and guests like a real
// journey. Made-up people at example.com.
const guest = (name: string) => ({ userId: `demo-guest-${name.toLowerCase().replace(/[^a-z]+/g, '-')}`, name, email: `${name.split(' ')[0].toLowerCase()}@example.com`, avatarUrl: null });
const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
const SHARES: Record<string, { shareToken: string; guests: string[]; invited: [string, number, boolean][] }> = {
  'landing-sample': { shareToken: 'demo-paris', guests: ['Sam Martin', 'Joan Martin'], invited: [['sam@example.com', 20, true], ['joan@example.com', 12, true]] },
  'landing-italy': { shareToken: 'demo-italy', guests: ['Priya Moretti', 'George Moretti', 'Ruth Moretti', 'Rosa Bianchi'], invited: [['priya@example.com', 40, true], ['george@example.com', 30, true], ['ruth@example.com', 30, true], ['rosa@example.com', 9, true]] },
  'landing-cruise': { shareToken: 'demo-cruise', guests: ['Grace Nguyen', 'Ade Okafor', 'Bisi Okafor'], invited: [['grace@example.com', 60, true], ['ade@example.com', 58, true], ['bisi@example.com', 58, true]] },
  'landing-japan': { shareToken: 'demo-japan', guests: ['Jake Turner', 'Dev Patel', 'Chris Lam', 'Ethan Moore', 'Kenji Sato', 'Omar Haddad', 'Luca Romano'], invited: [['jake@example.com', 25, true], ['dev@example.com', 25, true], ['chris@example.com', 25, true], ['ethan@example.com', 25, true], ['kenji@example.com', 24, true], ['omar@example.com', 24, true], ['luca@example.com', 3, false]] },
};
setLandingDemoShare((tripId) => {
  const s = SHARES[tripId];
  return s ? { shareAvailable: true, shareToken: s.shareToken, guests: s.guests.map(guest), invites: s.invited.map(([email, d, ok]) => ({ email, sentAt: ago(d), acceptedAt: ok ? ago(d - 1) : null })) } : undefined;
});

function keepScrollInFrame() {
  const proto = Element.prototype as Element & { __framed?: boolean };
  if (proto.__framed) return;
  proto.__framed = true;
  Element.prototype.scrollIntoView = function (this: Element) {
    let p = this.parentElement;
    const r = this.getBoundingClientRect();
    while (p) {
      const oy = getComputedStyle(p).overflowY;
      if ((oy === 'auto' || oy === 'scroll') && p.scrollHeight > p.clientHeight) {
        const pr = p.getBoundingClientRect();
        p.scrollTop += r.top - pr.top - Math.max(0, (p.clientHeight - r.height) / 2);
        return;
      }
      p = p.parentElement;
    }
    window.scrollBy(0, r.top - Math.max(0, (window.innerHeight - r.height) / 2));
  };
  const focus = HTMLElement.prototype.focus;
  HTMLElement.prototype.focus = function (this: HTMLElement, opts?: FocusOptions) { focus.call(this, { ...opts, preventScroll: true }); };
}
function LoadingSample() { return <p role="status" className="p-5 text-sm text-activity/50">Opening the sample journey…</p>; }
const DayViewClient = dynamic(() => import('@/components/day/DayViewClient'), { ssr: false, loading: LoadingSample });
const FullMapClient = dynamic(() => import('@/components/map/FullMapClient'), { ssr: false, loading: LoadingSample });
const DesktopMasthead = dynamic(() => import('@/components/ui/DesktopMasthead'), { ssr: false });
const WeekBoard = dynamic(() => import('@/components/plan/WeekBoard'), { ssr: false, loading: LoadingSample });
const NewJourneyForm = dynamic(() => import('@/components/trip/NewJourneyForm'), { ssr: false, loading: LoadingSample });
const CardBottomSheet = dynamic(() => import('@/components/cards/CardBottomSheet'), { ssr: false, loading: LoadingSample });

// The phone demo opens on the example's fullest day (1 Dec 2026): day 1 is often just a flight, and an
// empty first screen sold nothing.
function busiest<T extends { cards: { start_time?: string | null }[] }>(week: T[]): T | undefined {
  return week.reduce<T | undefined>((best, d) => (!best || d.cards.filter((c) => c.start_time).length > best.cards.filter((c) => c.start_time).length ? d : best), undefined);
}

export default function DemoClient({ initialView = 'day', initialDay, initialCard, initialTraining = false }: { initialView?: string; initialDay?: string; initialCard?: string; initialTraining?: boolean }) {
  const query = useSearchParams();
  const view = query.get('view') ?? initialView;
  const selected = query.get('card') ?? initialCard;
  const guideCard = DEMO_CARDS.find(c => c.id === `demo-${query.get('guide')}`);
  const guideScheduled = query.get('scheduled') === 'true';
  // Card's current generated type omits the nullable day used by saved places.
  const guidedCards = guideCard ? [{ ...guideCard, day_id: guideScheduled ? DEMO_DAYS[2].id : null, start_time: guideScheduled ? (query.get('time') ?? guideCard.start_time) : null, end_time: null } as unknown as typeof guideCard] : DEMO_CARDS;
  const shownWeek = guideCard ? DEMO_DAYS.map(d => ({ ...d, cards: guidedCards.filter(c => c.day_id === d.id) })) : DEMO_WEEK;
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(true);
  const [notice, setNotice] = useState('');
  const training = initialTraining || query.get('training') === 'true';
  // Which example is open (1 Dec 2026): ?trip=italy, or Paris. Both sit in the same tables, so the
  // app's own journey switcher and Journeys page list them; this picks the one on screen.
  const example = exampleOf(query.get('trip'));
  const exampleId = EXAMPLES.find((e) => e.key === example)!.id;
  const [practice, setPractice] = useState<ReturnType<typeof createTrainingState> | null>(null);
  useEffect(() => {
    // Copies saved by an older demo would show old trips and fill the tab's storage: drop them.
    try { for (const k of OLD_STORAGE_KEYS) sessionStorage.removeItem(k); } catch { /* nothing kept */ }
    // The finished sample is the Paris and Normandy example every account starts with; the
    // guided steps (?guide=) still walk the small New York fixture they were written for.
    const model = training ? createTrainingState(query.get('reset') === 'true')
      : guideCard ? createTrainingState(false, { key: 'roam-finished-demo-v7', tables: { trips: [DEMO_TRIP], days: DEMO_DAYS, cards: [...guidedCards, ...DEMO_SAVED], places: DEMO_PLACES, people: [], trip_deadlines: demoDeadlines() } })
      : createTrainingState(false, { key: DEMO_STORAGE_KEY, tripId: exampleId, tables: {
          // The open example last: the model's current trip is the last one.
          trips: [PARIS_TRIP, ITALY_TRIP, CRUISE_TRIP, JAPAN_TRIP],
          days: [...PARIS_DAYS, ...ITALY_DAYS, ...CRUISE_DAYS, ...JAPAN_DAYS],
          // Without their place: the model joins it back from places (trainingState cards), so it is stored once.
          cards: [...PARIS_CARDS, ...PARIS_SAVED, ...ITALY_CARDS, ...ITALY_SAVED, ...CRUISE_CARDS, ...CRUISE_SAVED, ...JAPAN_CARDS, ...JAPAN_SAVED].map((c) => ({ ...c, place: undefined })),
          places: [...PARIS_PLACES, ...ITALY_PLACES, ...CRUISE_PLACES, ...JAPAN_PLACES].filter((p, i, all) => all.findIndex((q) => q.id === p.id) === i),
          people: [...PARIS_PEOPLE, ...ITALY_PEOPLE, ...CRUISE_PEOPLE, ...JAPAN_PEOPLE], users: [PARIS_OWNER],
          trip_deadlines: [...parisDeadlines(), ...italyDeadlines(), ...cruiseDeadlines(), ...japanDeadlines()],
        } });
    setPractice(model);
    installStub({
      userId: 'owner-preview',
      tables: model?.tables ?? { trips: [DEMO_TRIP], days: DEMO_DAYS, cards: guidedCards, places: DEMO_PLACES, trip_deadlines: demoDeadlines() },
      onWrite: model?.onWrite,
      respond: async (url: URL, init?: RequestInit) => {
        // A travel card asks for its ways to go; the Paris legs have theirs saved (parisRoutes.json).
        if (url.pathname === '/api/travel/estimate' && typeof init?.body === 'string') {
          const b = JSON.parse(init.body) as { from?: { lat: number; lng: number }; to?: { lat: number; lng: number } };
          const r = b.from && b.to ? parisRoute(b.from, b.to) ?? italyRoute(b.from, b.to) ?? cruiseRoute(b.from, b.to) ?? japanRoute(b.from, b.to) : undefined;
          if (r) return r;
          // The drive to the airport, with traffic: what "Leave home" is worked out from.
          if (paris && (b as { traffic?: boolean }).traffic) return { key: '', drive: PARIS_HOME.driveToAirport, transit: null, rides: null, via: null, traffic: true };
        }
        // The home airport, found the way the flight card asks Google for it ("YYZ airport").
        if (paris && url.pathname === '/api/places/autocomplete' && /^yyz airport$/i.test(url.searchParams.get('input') ?? '')) {
          return { predictions: [{ place_id: 'demo-yyz', description: 'Toronto Pearson International Airport', structured_formatting: { main_text: 'Toronto Pearson International Airport', secondary_text: 'Mississauga, ON' } }] };
        }
        if (paris && url.pathname === '/api/places/details' && url.searchParams.get('place_id') === 'demo-yyz') {
          return { result: { name: 'Toronto Pearson International Airport', geometry: { location: PARIS_HOME.airport } } };
        }
        // Help: no conversation yet, so it opens on the box that writes to us (Send explains it needs an account).
        if (paris && url.pathname === '/api/help' && (!init?.method || init.method === 'GET')) return { messages: [], elsewhere: [] };
        return model?.respond?.(url, init);
      },
      // Boarding passes are pictures in public/landing (the bucket is private and needs an account).
      signedUrl: paris ? (path: string) => (path.startsWith('demo-pass/') ? `/landing/${path.replace('demo-pass/', 'pass-')}` : null) : undefined,
      videos: paris,
      passHosts: [/^api\.mapbox\.com$/, /\.tiles\.mapbox\.com$/, /^events\.mapbox\.com$/, /^ejluvgjiqcwvqhzqpkrz\.supabase\.co$/],
    });
    // Inside the landing page, the app scrolling a card or a field into view must move only this
    // frame, never the page around it: it was dropping visitors halfway down the front page.
    if (window.parent !== window) keepScrollInFrame();
    model?.notify();
    setReady(true); setOpen(true);
  // Each guide step loads its own isolated frame; these values are fixed per mount.
  }, [selected, view, example]);
  const paris = !training && !guideCard;
  // After a switch made in here (the journey switcher, Journeys), tell the front page which example
  // is open so its tile lights up. Only then: a first load's message could arrive after a tile tap.
  useEffect(() => {
    if (!paris || window.parent === window) return;
    try { if (sessionStorage.getItem('roam-demo-switched') !== example) return; sessionStorage.removeItem('roam-demo-switched'); } catch { return; }
    window.parent.postMessage({ type: 'roam-demo-trip', trip: example }, window.location.origin);
  }, [paris, example]);
  useEffect(() => {
    const back = (event: MouseEvent) => {
      const button = (event.target as HTMLElement).closest('button, [role=menuitem]');
      const label = button?.getAttribute('aria-label') ?? button?.textContent?.trim() ?? '';
      if (paris) {
        // The Paris sample runs the app's own screens: Budget, Notes, Bookings and Settings open as
        // they do for a signed-in owner (AppOverlays reads the demo's local tables). Only what needs
        // an account, a file or a paid lookup stops, and says why.
        if (label.startsWith('Upload') || label === 'Import a booking' || label === 'Paste a TikTok or Instagram link' || label === 'Attachments') {
          event.preventDefault(); event.stopPropagation();
          setNotice('Uploading your own bookings works once you sign in. Roam reads the confirmation and fills in the card for you.');
          return;
        }
        // Plan a journey opens the real form (NewJourneyLink); only its last button, which would
        // make the journey, hands over to sign-in: the landing page opens it, or the front page does.
        if (label === 'Plan this journey' || label === 'Creating journey…') {
          event.preventDefault(); event.stopPropagation();
          if (window.parent !== window) window.parent.postMessage({ type: 'roam-demo-signin' }, window.location.origin);
          else window.location.assign('/?signin=1');
          return;
        }
        // Settings opens with the example's travellers, link and guests (1 Dec 2026); saving it, inviting someone
        // and your own account need one.
        const inSettings = !!(event.target as HTMLElement).closest('[aria-label="Journey settings"]');
        // Help works (videos, walkthroughs); writing to us needs an account to answer.
        if (!inSettings && (label === 'Send' || label === 'Ask a question' || label === 'Message us')) {
          event.preventDefault(); event.stopPropagation();
          setNotice('Once you sign in, this goes straight to us and we answer here.');
          return;
        }
        if (inSettings && /^(Save|Send|Make a link|Revoke|Remove|Archive|Delete|Copy)/.test(label)) {
          event.preventDefault(); event.stopPropagation();
          setNotice('Saving changes and inviting people work once you sign in. Your guests never need an account to open the trip.');
          return;
        }
        if (['Where to stay', 'Profile', 'Sign out', 'Profile menu'].includes(label)) {
          event.preventDefault(); event.stopPropagation();
          setNotice('Your account works once you sign in. Your guests never need an account to open the trip.');
          return;
        }
        const link = (event.target as HTMLElement).closest('a');
        const href = link?.getAttribute('href') ?? '';
        if (!href) return;
        if (href === '/profile') {
          event.preventDefault(); event.stopPropagation();
          setNotice('Your profile is there once you sign in.');
          return;
        }
        // Journeys: the screen a new account opens on.
        if (href === '/' || href === '/trips') { event.preventDefault(); event.stopPropagation(); window.location.assign('/demo?view=home&trip=' + example); return; }
        // Plan a journey: NewJourneyLink opens the real form over this screen.
        if (href === '/trips/new') return;
        if (!href.startsWith('/trips/')) return;
        const path = href.split(/[?#]/)[0].split('/');
        // Budget and Settings open as overlays from their own click handlers.
        if (path[3] === 'estimate' || path[3] === 'settings') return;
        event.preventDefault(); event.stopPropagation();
        // A computer plans on the week; only the phone has a day page (26 Sep 2026).
        const phone = window.innerWidth < 768;
        const next = path[3] === 'map' ? 'map' : path[3] === 'plan' ? 'week' : phone ? 'day' : 'week';
        // The journey switcher and the Journeys page link to /trips/<example id>: keep which one.
        if (exampleOf(path[2]) !== example) { try { sessionStorage.setItem('roam-demo-switched', exampleOf(path[2])); } catch { /* the tile just won't follow */ } }
        window.location.assign('/demo?view=' + next + '&trip=' + exampleOf(path[2]) + (next === 'day' && path[3] === 'days' && path[4] ? '&day=' + encodeURIComponent(path[4]) : ''));
        return;
      }
      if (label.startsWith('Upload bookings') || label === 'Bookings' || label === 'Import a booking') {
        event.preventDefault(); event.stopPropagation();
        if (training) window.parent.postMessage({ type: 'roam-training-request-booking' }, location.origin);
        else window.location.assign('/demo?view=booking');
        return;
      }
      if (['Search', 'Budget', 'Notes', 'Share & settings', 'Documents', 'Attachments', 'Share journey', 'Invite people', 'Where to stay', 'Profile', 'Sign out', 'Paste a TikTok or Instagram link'].includes(label)) {
        event.preventDefault(); event.stopPropagation();
        setNotice('This account feature is available in the full app. In this demo, try the supplied booking confirmation and the preloaded places.');
        return;
      }
      const link = (event.target as HTMLElement).closest('a');
      if (['/', '/trips'].includes(link?.getAttribute('href') ?? '')) {
        event.preventDefault(); event.stopPropagation();
        window.parent.postMessage({ type: 'roam-demo-close' }, window.location.origin);
      }
      const href = link?.getAttribute('href');
      if (href?.startsWith('/trips/')) {
        event.preventDefault(); event.stopPropagation();
        const path = href.split('?')[0].split('/');
        const nextView = path[3] === 'map' ? 'map' : path[3] === 'plan' ? 'week' : 'day';
        window.location.assign('/demo?' + (training ? 'training=true&' : '') + 'view=' + nextView + (path[3] === 'days' && path[4] ? '&day=' + encodeURIComponent(path[4]) : ''));
      }
    };
    document.addEventListener('click', back, true);
    return () => document.removeEventListener('click', back, true);
  }, [training, paris, example]);
  if (!ready) return <p className="p-5 text-sm text-activity/50">Opening the sample journey…</p>;
  const trip = (paris ? practice?.tables.trips.find((t) => (t as { id: string }).id === exampleId) as ReturnType<NonNullable<typeof practice>['currentTrip']> | undefined : undefined) ?? practice?.currentTrip() ?? DEMO_TRIP;
  const allDays = (practice?.days() ?? DEMO_DAYS).filter((d) => !paris || d.trip_id === exampleId);
  const allCards = (practice?.cards() ?? guidedCards).filter((c) => !paris || c.trip_id === exampleId);
  const week = practice ? allDays.map(d => ({ ...d, cards: allCards.filter(c => c.day_id === d.id) })) : shownWeek;
  const chosen = DEMO_CARDS.find(c => c.id === `demo-${selected}`);
  const day = week.find(d => d.id === (query.get('day') ?? initialDay ?? chosen?.day_id)) ?? (training ? week.find(d => d.cards.length) ?? week[0] : paris ? busiest(week) : week[2]);
  return <GlobalSearchProvider><AppOverlaysProvider><ToastProvider>
    {view === 'week' && <DesktopMasthead previewPath={`/trips/${trip.id}/plan`} />}
    <div className="mobile-container flex flex-col bg-white md:bg-transparent">
      <main className="flex-1" data-landing-demo={view}>
        {notice && <div role="dialog" aria-label="About this demo" className="fixed inset-x-4 top-4 z-[200] p-5 rounded-xl bg-white shadow-xl border"><p>{notice}</p><button className="mt-3 underline" onClick={() => setNotice('')}>Got it</button></div>}
        {view === 'home' && paris ? <DemoJourneys trips={EXAMPLES.map((e) => practice?.tables.trips.find((t) => (t as { id: string }).id === e.id)).filter(Boolean) as unknown as (typeof trip)[]} />
          : view === 'booking' && practice ? <SampleBooking model={practice} /> : view === 'new' ? <NewJourneyForm practiceDestinations={practiceDestinations} seed={{ destDisplay: 'New York, NY, USA', destLat: 40.724, destLng: -73.999, start: '2026-07-23', end: '2026-07-26' }} onDismiss={() => window.parent.postMessage({ type: 'roam-demo-close' }, window.location.origin)} onCreated={() => window.parent.postMessage({ type: 'roam-training-created' }, window.location.origin)} />
          : view === 'week' ? <WeekBoard defaultMapWidth={paris ? 420 : undefined} rememberMapWidth={!paris} mapAlways={paris} minPxPerHour={paris ? 46 : 0} trip={trip} initialDays={week} initialSaved={practice ? allCards.filter(c => !c.day_id) : guideCard && !guideScheduled ? guidedCards : []} />
          : view === 'map' ? <FullMapClient trip={trip} days={allDays} cards={allCards} />
          : day ? <DayViewClient key={day.id} trip={trip} days={allDays} dayWithCards={day} hotelCards={allCards.filter(c => c.place?.sub_type === 'hotel')} initialNotes={null} phone example={paris} /> : <LoadingSample />}
        {chosen && open && <CardBottomSheet card={chosen} days={DEMO_DAYS} tripDestination={DEMO_TRIP.destination ?? ''} partySize={2} onClose={() => setOpen(false)} />}
      </main>
    </div>
  </ToastProvider></AppOverlaysProvider></GlobalSearchProvider>;
}
