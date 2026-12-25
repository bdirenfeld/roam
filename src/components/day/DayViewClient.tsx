"use client";
import { onOpenCard } from "@/lib/booking/openCard";
import { otherStayNights } from "@/lib/stays/stayPick";
import DayWalk from "@/components/fx/DayWalk";
import { tripCities, cityWeatherAnchors } from "@/lib/trip/cities";
import { useGuidanceScreen, useWalkthrough } from "@/components/onboarding/JourneyGuidanceContext";
import { isTravelLeg } from "@/lib/travel/leg";

import { useState, useCallback, useMemo, useEffect, useRef } from "react";
import { useHome, measureHomeDrive } from "@/components/cards/HomeLeg";
import { homeBands, homeRole, savedDrive } from "@/lib/flights/homeLegs";
import { flightBands } from "@/lib/week/flightTime";
import { isPortCard, portDayRole, otherPortDays } from "@/lib/cards/port";
import { useCardNotes, withNotes } from "@/hooks/useCardNotes";
import { searchCountries } from "@/lib/entry/countries";
import { tripCountries } from "@/lib/entry/countries";
import { startZoomFor } from "@/lib/places/regions";
import { stayRuns, stayOn } from "@/lib/stays/stayRuns";
import { flightTimes } from "@/lib/trips/nights";
import { passDate } from "@/lib/flights/pass";
import { stayGaps, dayGapFlags } from "@/lib/stays/flightGap";
import { useTripFlights } from "@/components/cards/FlightPass";
import { dayArea } from "@/lib/places/dayArea";
import { useRouter } from "next/navigation";
import { offerDailyFx } from "@/components/fx/DailyFx";
import ReplayFxButton from "@/components/fx/ReplayFxButton";
import { localDateKey } from "@/lib/dailyFx/pick";
import Link from "next/link";
import { CaretLeft, CaretRight } from "@phosphor-icons/react";
import DayStrip from "@/components/day/DayStrip";
import { daysToWarm } from "@/lib/day/warmDays";
import PhoneForecast from "@/components/day/PhoneForecast";
import { keepForecastOpen, forecastStaysOpen } from "@/lib/weather/forecastOpen";
import EntryLine from "./EntryLine";
import TimeSheet from "./TimeSheet";
import DayPicker from "@/components/day/DayPicker";
import PhoneDayCalendar from "@/components/day/PhoneDayCalendar";
import { autoDayTitle } from "@/lib/autoDayTitle";
import { dayChip, spansMonths } from "@/lib/dayChip";
import { givenTimesLine } from "@/lib/plan/givenTimes";
import DayMap from "@/components/day/DayMap";
import { takeBookingsFlag } from "@/lib/booking/marks";
import CardTimeline from "@/components/day/CardTimeline";
import StartHere from "@/components/plan/StartHere";
import TripUnderwayVideo from "@/components/videos/TripUnderwayVideo";
import { isUnderwayLocal, localDate } from "@/lib/isSameLocalDay";
import { dayMoment } from "@/lib/trips/dayMoment";
import { dayMessage } from "@/lib/day/dayMessage";
import { welcomeHomeLine, welcomeHomeOpen, type WelcomeCard } from "@/lib/trips/welcomeHome";
import WelcomeHomeCard from "@/components/day/WelcomeHomeCard";
import { createDays, startSteps, type StartCard } from "@/lib/plan/startHere";
import { planKids } from "@/lib/plan/draftRows";
import CardBottomSheet from "@/components/cards/CardBottomSheet";
import WeekGlance from "@/components/week/WeekGlance";
import AppMenu from "@/components/ui/AppMenu";
import { useToast } from "@/components/ui/Toast";
import { useMemberJoinedToast } from "@/hooks/useMemberJoinedToast";
import { useEveOfDepartureToast } from "@/hooks/useEveOfDepartureToast";
import { useSaveDaysOffline } from "@/hooks/useSaveDaysOffline";
import { useSaveFilesOffline } from "@/hooks/useSaveFilesOffline";
import { monthTitle } from "@/lib/day/monthTitle";
import { formatTimeRange, formatTimeValue } from "@/lib/formatTime";
import { agendaOrder } from "@/lib/agendaOrder";
import dynamic from "next/dynamic";
import { reloadOnStale } from "@/lib/chunkReload";
import { useBookingUpload } from "@/components/trip/useBookingUpload";
// Phone speed (5 Oct 2026): booking sheets load when opened, not with the day.
const DocumentsSheet = dynamic(reloadOnStale(() => import("@/components/plan/DocumentsSheet")), { ssr: false });
import { Files } from "@phosphor-icons/react";
import CreateCardSheet from "@/components/plan/CreateCardSheet";
import Companion from "@/components/companion/Companion";
// Loads when opened: it carries @dnd-kit. AppOverlays preloads it on idle.
const JourneyNotesSheet = dynamic(reloadOnStale(() => import("@/components/trip/JourneyNotes").then((m) => m.JourneyNotesSheet)), { ssr: false });
import { useSwipeNavigation } from "@/hooks/useSwipeNavigation";
import { createClient } from "@/lib/supabase/client";
import { queuedUpdate, queuedInsert, queuedDelete } from "@/lib/offline/queuedWrite";
import { isBlankTyped } from "@/lib/cards/noteKinds";
import { takenOffDayToast } from "@/lib/takenOff";
import { planExisting, stayAnchor } from "@/lib/week/dayPlan";
import { applyOverlayAll } from "@/lib/offline/writeQueue";
import { COMPANION_ENABLED } from "@/lib/featureFlags";
import { deletedToast, cardTitle } from "@/lib/cardTitle";
import type { Trip, Day, DayWithCards, Card } from "@/types/database";

// Weather types, fetch, cache and icons live in the shared module so the
// Plan board can render per-day forecasts too.
import {
  type DayWeather,
  fetchTripWeather,
  dayStopsAnchor,
  getWeatherCategory,
  WeatherIcon,
  HourlyStrip,
} from "@/lib/weather";
import WeatherSubtitle from "@/components/day/WeatherSubtitle";
import { createTap } from "@/lib/plan/createOnce";

// ── Weather expansion (hourly + 7-day) ────────────────────────────────────
function WeatherExpansion({
  id,
  expanded,
  weather,
  weatherByDate,
  days,
  activeDayId,
  onDaySelect,
}: {
  id: string;
  expanded: boolean;
  weather: DayWeather | null;
  weatherByDate: Record<string, DayWeather> | null;
  days: Day[];
  activeDayId: string;
  onDaySelect: (day: Day) => void;
}) {
  return (
    <div
      id={id}
      className="overflow-hidden transition-[max-height] duration-300 ease-out bg-white"
      style={{ maxHeight: expanded ? "280px" : "0px" }}
    >
      {weather && (
        <div className="mx-4 my-[14px] rounded-[10px] p-[14px]" style={{ background: "rgba(26,26,46,0.025)" }}>
          <div className="text-[9px] font-medium uppercase tracking-[0.18em] text-activity/50 mb-3">Hourly</div>
          <HourlyStrip weather={weather} />
          <div className="mt-[14px] mb-3" style={{ borderTop: "0.5px solid rgba(26,26,46,0.10)" }} />
          <div className="text-[9px] font-medium uppercase tracking-[0.18em] text-activity/50 mb-3">Outlook</div>
          <div className="flex overflow-x-auto scrollbar-none">
            {days.map((d) => {
              const w = weatherByDate?.[d.date];
              const isActive = d.id === activeDayId;
              const dt = new Date(d.date + "T00:00:00");
              const dow = dt.toLocaleDateString("en-GB", { weekday: "short" });
              return (
                <button
                  key={d.id}
                  onClick={() => onDaySelect(d)}
                  className="min-w-[44px] flex flex-col items-center py-1 rounded-md transition-colors"
                  style={{
                    background: isActive ? "rgba(196,98,45,0.10)" : undefined,
                    opacity: isActive ? 1 : 0.45,
                  }}
                >
                  <div className="text-[8px] uppercase tracking-[0.1em]" style={{ color: isActive ? "#B0541F" : "#1A1A2E" }}>{dow}</div>
                  <div className="font-display italic text-[12px] mt-[2px]" style={{ color: isActive ? "#B0541F" : "#1A1A2E" }}>{dt.getDate()}</div>
                  {w && (
                    <>
                      <div className="mt-[4px]"><WeatherIcon category={getWeatherCategory(w.condition_code)} size={11} /></div>
                      <div className="text-[9px] mt-[2px] text-activity">{w.high_c}°/{w.low_c}°</div>
                    </>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

// ── List / Day switch (28 Nov 2026) ───────────────────────────────────────
const DAY_VIEW_KEY = "roam.dayView";
// The header's glyph weight (18-20 px, 1.5 stroke), drawn to match the approved mock.
function ListViewIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
      <path d="M8.5 6.5h12M8.5 12h12M8.5 17.5h12" />
      <circle cx="4.5" cy="6.5" r="1" fill="currentColor" /><circle cx="4.5" cy="12" r="1" fill="currentColor" /><circle cx="4.5" cy="17.5" r="1" fill="currentColor" />
    </svg>
  );
}
function DayViewIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3.5" y="4" width="17" height="16.5" rx="2.5" /><path d="M3.5 9h17" />
      <rect x="7" y="11.5" width="10" height="3" rx="1" fill="currentColor" stroke="none" opacity=".55" />
      <rect x="7" y="16" width="6" height="2.2" rx="1" fill="currentColor" stroke="none" opacity=".55" />
    </svg>
  );
}

// ── Helpers ────────────────────────────────────────────────────────────────
interface Props {
  trip: Trip;
  days: Day[];
  dayWithCards: DayWithCards;
  hotelCards: Card[];
  /** The trip's flights, for a red-eye that is still in the air this morning. */
  flightCards?: Card[];
  /** trips.notes — arrives with the page payload so notes work offline. */
  initialNotes: string | null;
  /** Guest view — every plan-edit affordance is suppressed; the companion stays. */
  readOnly?: boolean;
  /** A phone, by the server's user-agent read (lib/device). Video 4's card shows only there. */
  phone?: boolean;
  /** A finished example (the front page demo, 1 Dec 2026): no first-journey prompts (Start here, its video). */
  example?: boolean;
  /** The trip on this phone (components/day/DayHost). Without it, days come from the server as before. */
  copy?: DayCopy;
}
export interface DayCopy {
  /** Goes to a day from the phone's copy. False: not in it, ask the server. */
  go: (dayId: string, query?: string) => boolean;
  /** This day was drawn from the copy, so nothing needs to fade in. */
  instant: boolean;
  /** The day's stops on this screen went from one list to another. */
  onShown: (before: Card[], after: Card[]) => void;
  /** The day's stops as the copy has them now. */
  now: () => Card[];
  /** A stop put on, or moved to, another day. */
  onElsewhere: (cards: Card[]) => void;
  onNamed: (theme: string | null) => void;
  onNotes: (notes: string | null) => void;
  /** Ask the server again without redrawing the screen. */
  refresh: () => void;
}

// ── ··· menu ──────────────────────────────────────────────────────────────
// Journey notes open here rather than on a settings page, so the facts that
// belong to no single day are reachable ON the day. A guest gets the menu too
// (notes are shared) — with the owner-only settings row removed.
function formatDayTitle(dateStr: string): string {
  const d = new Date(dateStr + "T00:00:00");
  const dayName = d.toLocaleDateString("en-GB", { weekday: "long" });
  const dayNum = d.getDate();
  const monthName = d.toLocaleDateString("en-GB", { month: "long" });
  return `${dayName}, ${dayNum} ${monthName}`;
}

export default function DayViewClient({ trip, days, dayWithCards, hotelCards: stayAndPortCards, flightCards = [], initialNotes, readOnly = false, phone = false, example = false, copy }: Props) {
  // The page sends hotels and ports in one query; ports only feed the overnight carry-over.
  const hotelCards = useMemo(() => stayAndPortCards.filter((c) => !isPortCard(c)), [stayAndPortCards]);
  // A port that docked on an earlier day and leaves today: its All aboard row closes today (17–18 Nov 2026).
  const carryPorts = useMemo(() => stayAndPortCards.filter((c) => {
    if (c.status !== "in_itinerary" || !isPortCard(c)) return false;
    const docked = days.find((d) => d.id === c.day_id)?.date;
    return !!docked && portDayRole(c, docked, dayWithCards.date) === "leaves";
  }), [stayAndPortCards, days, dayWithCards.date]);
  const router = useRouter();
  // On the phone's copy a page refresh would rebuild this screen and shut an open card.
  const copyRefresh = copy?.refresh;
  const refreshDay = useCallback(() => { if (copyRefresh) copyRefresh(); else router.refresh(); }, [copyRefresh, router]);
  const supabase = createClient();
  const [selectedCard, setSelectedCard] = useState<Card | null>(null);
  // ONE ordering rule for the agenda, applied to the initial server list and
  // every later add: chronological, untimed cards last, position as the
  // tiebreak. The server orders by position alone, so sorting only the adds
  // (the old behaviour) made cards jump to a different spot after a refresh.
  //
  // OFFLINE: the page payload is whatever the service worker cached, i.e. the
  // SERVER's version of these rows. Anything edited offline and still queued
  // is laid back over them here, in the initialiser, so a reload on a plane
  // paints the ticked box / moved time / new order on the FIRST frame rather
  // than flashing the stale value. Overlay values are absolute, so re-applying
  // them after a sync that has already landed is a no-op.
  const [localCards, setLocalCards] = useState<Card[]>(() =>
    applyOverlayAll("cards", [...dayWithCards.cards]).sort(agendaOrder)
  );
  // Keep the phone's copy in step with what is on screen, and take what the server corrected in it.
  // Only a day whose rows really changed arrives as a new array (lib/offline/tripCopy keeps identity).
  // The order matters: this screen's own edit goes into the copy first, then the copy is read back.
  const onShown = copy?.onShown, copyNow = copy?.now;
  const onScreen = useRef(localCards);
  useEffect(() => {
    if (onScreen.current === localCards) return;
    const before = onScreen.current;
    onScreen.current = localCards;
    onShown?.(before, localCards);
  }, [localCards, onShown]);
  const handed = useRef(dayWithCards.cards);
  useEffect(() => {
    if (!copyNow || handed.current === dayWithCards.cards) return;
    handed.current = dayWithCards.cards;
    setLocalCards(applyOverlayAll("cards", copyNow()).sort(agendaOrder));
  }, [dayWithCards.cards, copyNow]);
  // A card that lands on this day gets its Intent and Know before you go (hooks/useCardNotes); never for a guest.
  useCardNotes(trip.id, localCards, !readOnly, (notes) => setLocalCards((prev) => prev.map((c) => withNotes(c, notes))));
  // Search where this day is, not the journey's one destination: a cruise's
  // Rome day searched "Barcelona, Spain" (lib/places/dayArea, 27 Sep 2026).
  const searchArea = dayArea(
    localCards.filter((c) => c.status === "in_itinerary" && c.place).map((c) => ({ lat: c.place!.lat, lng: c.place!.lng, address: c.place!.address, sub_type: c.place!.sub_type })),
    { label: trip.destination, lat: trip.destination_lat, lng: trip.destination_lng },
  );
  // Undo window after a delete — holds the removed row for re-insert
  const { toast } = useToast();
  // "Isha joined Tuscany" for the owner, once per new member (7 Oct 2026, delight audit).
  useMemberJoinedToast(trip.id, trip.title, !readOnly);
  // "Lisbon tomorrow · all booked ✓" the day before, once (7 Oct 2026, delight audit).
  useEveOfDepartureToast(trip.id, trip.destination, trip.start_date, !readOnly);
  // Every day of an upcoming journey saved to the phone for airplane mode (7 Oct 2026).
  useSaveDaysOffline(trip.id, trip.start_date, trip.end_date, days, phone);
  useSaveFilesOffline(trip.id, trip.start_date, trip.end_date, phone);

  // The day's title — "Arrival", "Lucca morning". The Plan showed it and the
  // Agenda, the screen you read on the day, did not (UX audit, Sep 2026,
  // finding 4). Edited inline in the desktop header; the phone shows it and
  // names days from the Plan's day header, as before.
  const [dayTitle, setDayTitle] = useState<string>(dayWithCards.theme ?? "");
  // Long-press a day in the strip (25 Sep 2026): Rename (this day only), Give
  // times to the rest, Rearrange the whole day (labelled "Give these times" / "Re-plan the whole day"; the first renamed by the owner 7 Oct 2026, superseding the 26 Sep name) — the desktop header's menu on
  // the phone. Mock: https://claude.ai/artifact/YZAUNZQhqBBwpmWweLPeeV
  const [dayMenu, setDayMenu] = useState<Day | null>(null);
  // The phone calendar: null when shut, else the header's bottom edge (px).
  const [phoneCal, setPhoneCal] = useState<number | null>(null);
  const closePhoneCal = useCallback(() => setPhoneCal(null), []);
  const [phoneRenaming, setPhoneRenaming] = useState(false);
  const [phoneName, setPhoneName] = useState("");
  const arrangeDayCards = useCallback(async (day: Day, mode: "rest" | "all") => {
    setDayMenu(null);
    const { data } = await supabase.from("cards").select("*, place:places (id, title, type, sub_type, lat, lng)").eq("day_id", day.id).not("archived", "is", true);
    const cards = (data ?? []) as Card[];
    const fallback = stayAnchor(days.map((d) => d.id), hotelCards, day.id)
      ?? (trip.destination_lat != null && trip.destination_lng != null ? { lat: trip.destination_lat, lng: trip.destination_lng } : null);
    const { updates, before, unplaced } = planExisting(cards, mode, fallback, { first: days[0]?.id === day.id, last: days[days.length - 1]?.id === day.id });
    if (updates.length === 0) { toast({ message: mode === "rest" ? "Everything on this day already has a time." : "Nothing to rearrange." }); return; }
    const apply = (list: { id: string; start_time: string | null; end_time: string | null }[]) => {
      if (day.id === dayWithCards.id) setLocalCards((prev) => prev.map((c) => { const u = list.find((x) => x.id === c.id); return u ? { ...c, start_time: u.start_time, end_time: u.end_time } : c; }).sort(agendaOrder));
    };
    apply(updates);
    for (const u of updates) await queuedUpdate("cards", { id: u.id }, { start_time: u.start_time, end_time: u.end_time });
    // "3 places given a time", not "Tue arranged" (7 Oct 2026, re-audit).
    toast({
      message: givenTimesLine(updates.length, unplaced.length),
      undo: async () => { apply(before); for (const b of before) await queuedUpdate("cards", { id: b.id }, { start_time: b.start_time, end_time: b.end_time }); refreshDay(); },
    });
    refreshDay();
  }, [supabase, trip.destination_lat, trip.destination_lng, dayWithCards.id, toast, refreshDay]);
  const [editingTitle, setEditingTitle] = useState(false);
  useEffect(() => {
    setDayTitle(dayWithCards.theme ?? "");
    setEditingTitle(false);
  }, [dayWithCards.id, dayWithCards.theme]);
  const commitDayTitle = useCallback(async (raw: string) => {
    const theme = raw.trim() || null;
    const previous = dayTitle;
    setEditingTitle(false);
    if ((theme ?? "") === previous) return;
    setDayTitle(theme ?? "");
    copy?.onNamed(theme);
    const { error } = await supabase.from("days").update({ theme }).eq("id", dayWithCards.id);
    if (error) {
      setDayTitle(previous);
      copy?.onNamed(previous || null);
      toast({ message: "Couldn't save the day's title. Try again." });
      return;
    }
    refreshDay();
  }, [dayTitle, supabase, dayWithCards.id, toast, refreshDay, copy]);

  // ── Import a booking / Documents — here because the Agenda is the tab
  // you're on when a confirmation arrives (Brennan, Sep 2026). The shared
  // upload (useBookingUpload, 6 Oct 2026 taps audit): several files in one
  // pick, one check-and-add sheet, the toast with Undo. Cards land on their
  // days; only the ones for THIS day are spliced into the timeline.
  const upload = useBookingUpload({
    onOpen: () => setShowDocs(false),
    tripId: trip.id,
    days: days.map((d) => (d.id === dayWithCards.id ? { ...d, cards: localCards } : d)),
    onAdded: (cards, deletedIds) => {
      copy?.onElsewhere(cards.filter((c) => c.day_id !== dayWithCards.id));
      setLocalCards((prev) => {
        const kept = deletedIds.length ? prev.filter((c) => !deletedIds.includes(c.id)) : prev;
        const mine = cards.filter((c) => c.day_id === dayWithCards.id && !kept.some((k) => k.id === c.id));
        return [...kept, ...mine].sort(agendaOrder);
      });
    },
  });
  const [showDocs, setShowDocs] = useState(false);

  // Start here (1 Oct 2026): a new journey's two ways to start sit above the
  // day's stops. They are about the whole journey, so its cards are read here
  // (the page carries only this day's); again whenever this day's change.
  const [startCards, setStartCards] = useState<StartCard[] | null>(null);
  useEffect(() => {
    if (readOnly) return;
    let live = true;
    (async () => {
      const { data } = await supabase.from("cards").select("day_id, status, details, place:places(type, sub_type)").eq("trip_id", trip.id);
      if (live) setStartCards((data ?? []) as unknown as StartCard[]);
    })();
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trip.id, readOnly, localCards.length]);
  // Upload a booking only on the journey's first day (2 Oct 2026); Find places on every day until used.
  const firstDay = useMemo(() => {
    const first = [...days].sort((a, b) => (a.date ?? "").localeCompare(b.date ?? "") || a.day_number - b.day_number)[0];
    return !first || first.id === dayWithCards.id;
  }, [days, dayWithCards.id]);
  // Create my trip on every day with nothing to do yet, while the journey has days the planner could fill (19 Dec 2026): it drafts
  // the whole journey, then opens its first planned day. Only before the journey starts (the phone's date):
  // once under way the phone is for being on the trip, and its own cards (under way, welcome home) show.
  const tripStarted = !!trip.start_date && startCards !== null && trip.start_date <= new Date().toLocaleDateString("en-CA");
  const dayPlanned = (startCards ?? []).some((c) => c.day_id === dayWithCards.id && c.status === "in_itinerary" && c.place?.type === "activity");
  const canCreate = !tripStarted && startCards !== null && !dayPlanned && createDays(days, startCards as unknown as Card[], planKids(trip), tripCities(trip)).length > 0;
  const startShown = !example && startCards !== null && (() => { const s = startSteps(startCards, { firstDay, create: canCreate }); return s.upload || s.find || s.plan; })();
  // Video 4 (2 Oct 2026): "Your trip's started" on the phone's day while the
  // journey is under way, by the PHONE's date (after mount: the server is UTC).
  // One card at a time: it waits while Start here shows, and until we know.
  const [underway, setUnderway] = useState(false);
  useEffect(() => { setUnderway(isUnderwayLocal(trip.start_date, trip.end_date)); }, [trip.start_date, trip.end_date]);
  // First and last day (7 Oct 2026, delight audit): "Day 1 in Irving · have a
  // great trip" / "Last day in Irving", by the phone's local date after mount.
  // Same audience as the card below (underwayShown); the card carries it.
  const [moment, setMoment] = useState<string | null>(null);
  useEffect(() => { setMoment(dayMoment(trip.start_date, trip.end_date, localDate(new Date()), trip.destination)); }, [trip.start_date, trip.end_date, trip.destination]);
  // Organiser only (Brennan, 2 Oct 2026): video 4 shows moving lunch and other
  // owner-only moves, so a signed-in guest would watch things they can't do.
  const underwayShown = phone && underway && !readOnly && startCards !== null && !startShown;
  // Welcome home (7 Oct 2026, delight audit): in the 14 days after the journey
  // ends (phone's local date), the organiser's phone adds the trip up in the
  // same spot — days, places on the days, places loved. Read only inside that
  // window; the card itself remembers its ✕ (localStorage, per journey).
  const [welcomeLine, setWelcomeLine] = useState<string | null>(null);
  useEffect(() => {
    if (readOnly || !phone || !welcomeHomeOpen(trip.end_date, localDate(new Date()))) return;
    let live = true;
    (async () => {
      const { data } = await supabase.from("cards").select("day_id, place:places(id, loved)").eq("trip_id", trip.id).not("archived", "is", true);
      if (live) setWelcomeLine(welcomeHomeLine(trip.start_date, trip.end_date, (data ?? []) as unknown as WelcomeCard[]));
    })();
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trip.id, trip.start_date, trip.end_date, readOnly, phone]);
  const welcomeShown = phone && !readOnly && welcomeLine !== null && startCards !== null && !startShown && !underwayShown;

  // The desktop masthead's menu lives in the layout, so its Bookings row asks
  // whichever screen is open to show the sheet (Brennan, Sep 2026: "I thought
  // bookings was supposed to be in the menu like on mobile").
  useEffect(() => {
    const onOpen = () => setShowDocs(true);
    window.addEventListener("roam:open-bookings", onOpen);
    return () => window.removeEventListener("roam:open-bookings", onOpen);
  }, []);
  // "Journey planned · Undo" (19 Dec 2026): the plan's cards leave this screen at once.
  // router.refresh alone left them showing until a reload (Brennan, Phoenix on his phone).
  useEffect(() => {
    const onGone = (e: Event) => {
      const ids = new Set((e as CustomEvent<string[]>).detail ?? []);
      if (ids.size) setLocalCards((prev) => prev.filter((c) => !ids.has(c.id)));
    };
    window.addEventListener("roam:draft-removed", onGone);
    return () => window.removeEventListener("roam:draft-removed", onGone);
  }, []);
  // Journeys' booking marks on a phone land here with ?bookings=1 (25 Nov
  // 2026): open Bookings once and drop the flag (lib/booking/marks).
  useEffect(() => {
    const { open, clean } = takeBookingsFlag(window.location.href);
    if (!open) return;
    setShowDocs(true);
    window.history.replaceState(window.history.state, "", clean);
  }, []);
  // Guests get Bookings too — the villa confirmation and the flight are
  // theirs to read; only the upload is the owner's.
  // No search on the phone at all (28 Nov 2026): it moved into this menu, then went.
  // "I don't think anyone is going to use that magnifying glass."
  const agendaMenuExtra = [
    { key: "bookings", title: "Bookings", sub: "", icon: <Files size={15} weight="light" />, onClick: () => setShowDocs(true) },
  ];
  // List or Day (28 Nov 2026, mock approved): one press switches; the icon is the view you are on.
  // Kept on this device, so the day opens the way you left it.
  const [dayView, setDayView] = useState<"list" | "day">("list");
  useEffect(() => {
    try { if (localStorage.getItem(DAY_VIEW_KEY) === "day") setDayView("day"); } catch { /* storage blocked: the list */ }
  }, []);
  const toggleDayView = () => setDayView((v) => {
    const next = v === "list" ? "day" : "list";
    try { localStorage.setItem(DAY_VIEW_KEY, next); } catch { /* still switches */ }
    return next;
  });

  const onElsewhere = copy?.onElsewhere;
  const handleCardUpdate = useCallback(
    (updated: Card) => {
      // "Move to day" reports the card with its new day_id — it leaves this
      // day's timeline. (An error rollback reports it back with this day's id,
      // so the not-in-list branch re-adds it.)
      if (updated.day_id && updated.day_id !== dayWithCards.id) {
        onElsewhere?.([updated]);
        setLocalCards((prev) => prev.filter((c) => c.id !== updated.id));
        setSelectedCard(null);
        setIsCardOpen(false);
        return;
      }
      setLocalCards((prev) =>
        (prev.some((c) => c.id === updated.id)
          ? prev.map((c) => (c.id === updated.id ? updated : c))
          : [...prev, updated]
        ).sort(agendaOrder)
      );
      setSelectedCard((prev) => (prev?.id === updated.id ? updated : prev));
    },
    [dayWithCards.id, onElsewhere]
  );

  // Delete is instant (the sheet asks nothing); the six-second Undo in the
  // app toast is the safety net. Re-insert keeps the original id so
  // attachments and links keep working. "Take off this day" comes through
  // here too, and said "Card deleted" though the place stays saved: it now
  // says so, and its Undo also takes back the saved copy it made (6 Oct 2026,
  // taps audit).
  const handleCardDelete = useCallback((cardId: string, takenOff?: { savedId: string | null }) => {
    setLocalCards((prev) => {
      const gone = prev.find((c) => c.id === cardId) ?? null;
      if (gone) {
        toast({
          message: takenOff ? takenOffDayToast(dayWithCards.date, spansMonths(days.map((d) => d.date))) : deletedToast(gone), // "Deleted Uffizi Gallery" (6 Oct 2026, delight audit)
          undo: async () => {
            if (takenOff?.savedId) await queuedDelete("cards", { id: takenOff.savedId });
            const { error } = await queuedInsert("cards", {
              id: gone.id, day_id: gone.day_id, trip_id: gone.trip_id,
              start_time: gone.start_time, end_time: gone.end_time,
              position: gone.position, status: gone.status, source_url: gone.source_url,
              details: gone.details, ai_generated: gone.ai_generated,
              confirmed: gone.confirmed, place_id: gone.place_id,
            });
            if (error) { toast({ message: "Couldn't bring it back. Try again." }); return; }
            setLocalCards((cur) =>
              cur.some((c) => c.id === gone.id) ? cur : [...cur, gone].sort(agendaOrder)
            );
          },
        });
      }
      return prev.filter((c) => c.id !== cardId);
    });
    setSelectedCard((prev) => (prev?.id === cardId ? null : prev));
    setIsCardOpen(false);
  }, [supabase, toast, dayWithCards.date, days]);

  // A copy lands on ANOTHER day by definition, so this day's timeline is
  // unchanged — but if the target happens to be this day (a future
  // same-day copy), splice it in rather than silently dropping it.
  const handleCardCopied = useCallback(
    (card: Card) => {
      if (card.day_id !== dayWithCards.id) { onElsewhere?.([card]); return; }
      setLocalCards((prev) =>
        prev.some((c) => c.id === card.id) ? prev : [...prev, card].sort(agendaOrder)
      );
    },
    [dayWithCards.id, onElsewhere]
  );

  // The face's Booked pill used to un-book here on one tap, with no toast or
  // Undo; it is status only now, and the Booked switch lives in the card's ⋯
  // menu (6 Oct 2026, taps audit).

  const [isCardOpen, setIsCardOpen] = useState(false);
  useGuidanceScreen({ trip, cards: localCards, view: "day", readOnly, openedId: isCardOpen ? selectedCard?.id : null });
  // The day's own walkthrough: once the day has something on it to point at.
  // While the journey is under way (`underway`, by the phone's date) the day view teaches "On the day" instead.
  // Ready only once the phone's date is known, so an under-way journey never starts "Your day" first.
  const [dateKnown, setDateKnown] = useState(false);
  useEffect(() => { setDateKnown(true); }, []);
  useWalkthrough(readOnly ? null : underway ? "ontrip" : "day", { ready: dateKnown && localCards.length > 0 && !isCardOpen, used: false });
  const [swipeDir, setSwipeDir] = useState<"left" | "right" | null>(null);
  const [gapTimes, setGapTimes] = useState<{ start: string; end: string } | null>(null);

  // Journey notes — the sheet unmounts on close, so the latest text is held
  // here; re-opening it shows what was just written, not the page payload.
  const [showNotes, setShowNotes] = useState(false);
  const [notes, setNotes] = useState<string | null>(initialNotes);

  // Companion open state — hoisted from Companion so the desktop body grid can
  // flip between 2 columns (timeline + map) and 3 columns (timeline + map +
  // companion). Mobile composition is unchanged: Companion owns its own state
  // when uncontrolled, but here it's controlled so the grid layout can react.
  const [companionOpen, setCompanionOpen] = useState(false);

  // ── Weather ────────────────────────────────────────────────────────────
  const [weatherByDate, setWeatherByDate] = useState<Record<string, DayWeather> | null>(null);
  // Open already when he opened it on another day of this journey (phone only:
  // lib/weather/forecastOpen). Always false on the server and on a fresh load.
  const [weatherExpanded, setWeatherExpanded] = useState(() => forecastStaysOpen(trip.id));

  // Only this day's forecast renders here, so only this day's stop-anchor is
  // passed — if its stops are in a different city than the trip destination,
  // that city's forecast overrides the date. (Repeat fetches are cache hits.)
  useEffect(() => {
    if (!trip.destination_lat || !trip.destination_lng) return;
    const a = dayStopsAnchor(dayWithCards.cards);
    // Each city's days take that city's forecast; this day's own stops win.
    const anchors = [
      ...cityWeatherAnchors(tripCities(trip)).filter((c) => !a || c.date !== dayWithCards.date),
      ...(a ? [{ date: dayWithCards.date, lat: a.lat, lng: a.lng }] : []),
    ];
    fetchTripWeather(
      {
        id: trip.id,
        destination_lat: trip.destination_lat,
        destination_lng: trip.destination_lng,
        start_date: trip.start_date,
        end_date: trip.end_date,
      },
      anchors
    )
      .then(setWeatherByDate)
      .catch((err) => {
        console.error("[Roam] Weather fetch failed:", err);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trip.id, trip.destination_lat, trip.destination_lng, trip.start_date, trip.end_date, dayWithCards.id]);

  // The once-a-day animation (components/fx/DailyFx.tsx) needs a journey for a
  // birthday and today's forecast for the weather, and this is where both are
  // known. The weather is only offered when the day on screen is today.
  useEffect(() => {
    const now = new Date();
    const today = weatherByDate?.[dayWithCards.date];
    const isToday = dayWithCards.date === localDateKey(now);
    // The forecast itself, not a kind: DailyFx reads it at the hour it plays, so
    // an afternoon storm still plays after the morning's sun.
    offerDailyFx({ tripId: trip.id, today: isToday && today ? today : null });
  }, [trip.id, dayWithCards.date, weatherByDate]);

  // ── Day cross-fade ─────────────────────────────────────────────────────
  const [contentVisible, setContentVisible] = useState(copy?.instant ?? false);
  const navTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setContentVisible(true), 16);
    setWeatherExpanded(forecastStaysOpen(trip.id));
    return () => clearTimeout(t);
  }, [dayWithCards.id, trip.id]);

  const [highlightedCardId, setHighlightedCardId] = useState<string | null>(null);
  // The card whose time chip was tapped: the quick time sheet is open for it.
  const [timeCard, setTimeCard] = useState<Card | null>(null);
  // The day map no longer fills the screen (29 Sep 2026, Brennan: the Map
  // screen already does that). A tap on stacked pins zooms the small map in.

  // For a card with no time, the sheet opens at the end of the day's last
  // timed card (or an hour after its start, or 9 AM on an empty day), so the
  // common case is: tap the chip, tap Done.
  const suggestedStart = useMemo(() => {
    if (!timeCard || timeCard.start_time) return null;
    const timed = localCards.filter((c) => c.start_time && c.id !== timeCard.id).sort(agendaOrder);
    const last = timed[timed.length - 1];
    if (!last) return "09:00";
    if (last.end_time) return last.end_time.slice(0, 5);
    const [h, m] = last.start_time!.split(":").map(Number);
    const n = Math.min(23 * 60 + 45, h * 60 + m + 60);
    return `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
  }, [timeCard, localCards]);

  // A new time from the sheet. The day re-sorts at once, the card is lifted
  // where it landed, and the toast carries an Undo (the old times go back).
  const handleTimeSave = useCallback(async (card: Card, start: string | null, end: string | null) => {
    const before = { start_time: card.start_time, end_time: card.end_time };
    const after = { start_time: start, end_time: end };
    const title = cardTitle(card);
    handleCardUpdate({ ...card, ...after });
    const { error } = await queuedUpdate("cards", { id: card.id }, after);
    if (error) {
      handleCardUpdate({ ...card, ...before });
      toast({ message: "Couldn't save the time. Try again." });
      return;
    }
    setTimeout(() => {
      document.querySelector(`[data-card-id="${card.id}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      setHighlightedCardId(card.id);
      setTimeout(() => setHighlightedCardId(null), 1400);
    }, 250);
    toast({
      message: `${title} now ${start ? formatTimeRange(start, end) : "has no time"}`,
      undo: async () => {
        handleCardUpdate({ ...card, ...before });
        const { error: e2 } = await queuedUpdate("cards", { id: card.id }, before);
        if (e2) { handleCardUpdate({ ...card, ...after }); toast({ message: "Couldn't put it back. Try again." }); }
      },
    });
  }, [handleCardUpdate, toast]);
  // The last card added from the sheet: lifted in the day when the sheet closes.
  const lastAddedRef = useRef<string | null>(null);
  // The add sheet's gap while a card is being previewed from it, so closing
  // the card brings the sheet back (Brennan, Sep 2026: "when you close this
  // you're out of the add menu entirely").
  const returnToAddRef = useRef<{ start: string; end: string } | null>(null);
  // The previewed row's own Add (6 Oct 2026, taps audit): the card's button
  // reads "Add to Tue 25 Aug" and runs it, instead of asking for the day again.
  const [previewAdd, setPreviewAdd] = useState<(() => Promise<boolean>) | null>(null);
  // While a card is previewed from the sheet, the sheet stays mounted but
  // hidden — unmounting it made it slide in again on return ("bounces up").
  const [addHidden, setAddHidden] = useState(false);

  useEffect(() => {
    if (!swipeDir) return;
    const t = setTimeout(() => setSwipeDir(null), 200);
    return () => clearTimeout(t);
  }, [swipeDir]);

  const currentIndex = days.findIndex((d) => d.id === dayWithCards.id);
  // What the day would call itself with nothing typed. Same function the Plan
  // board uses, so the two screens cannot disagree about one day.
  const autoTitle = autoDayTitle(
    { ...dayWithCards, cards: localCards },
    currentIndex === 0,
    currentIndex === days.length - 1,
  );
  // A typed name always wins; the generated one fills the silence.
  const shownTitle = dayTitle || autoTitle;
  const prevDay = currentIndex > 0 ? days[currentIndex - 1] : null;
  const nextDay = currentIndex < days.length - 1 ? days[currentIndex + 1] : null;

  // Warm the days around this one, in FULL (3 Oct 2026, speed). A plain prefetch
  // of a route with loading.tsx only fetches the skeleton, so every day switch
  // on the phone still waited on the server. "full" fetches the day's data
  // too; next.config's staleTimes keeps it usable for a minute. Since 20 Dec 2026
  // the rest of the week around it too, once idle, so a tap on any nearby date
  // in the strip is already loaded (lib/day/warmDays).
  useEffect(() => {
    if (copy) return; // the whole trip is on the phone, or on its way there in one request
    const full = { kind: "full" } as unknown as Parameters<typeof router.prefetch>[1];
    const warm = (id: string) => router.prefetch(`/trips/${trip.id}/days/${id}`, full);
    const { now, idle } = daysToWarm(days, dayWithCards.id);
    now.forEach(warm);
    if (!idle.length) return;
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
    const go = () => idle.forEach(warm);
    if (w.requestIdleCallback) { const h = w.requestIdleCallback(go, { timeout: 2000 }); return () => w.cancelIdleCallback?.(h); }
    const t = setTimeout(go, 1200);
    return () => clearTimeout(t);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dayWithCards.id]);

  const go = copy?.go;
  const handleDaySelect = useCallback(
    (day: Day) => {
      if (day.id === dayWithCards.id) return;
      if (navTimeoutRef.current) clearTimeout(navTimeoutRef.current);
      if (go?.(day.id)) return;
      setContentVisible(false);
      // Ask for the day at once (20 Dec 2026, speed): it used to wait 150 ms for
      // the fade before even starting. The fade still plays while it arrives.
      router.push(`/trips/${trip.id}/days/${day.id}`);
    },
    [router, trip.id, go, dayWithCards.id]
  );

  const goToPrevDay = useCallback(() => {
    if (!prevDay || go?.(prevDay.id)) return;
    setSwipeDir("right");
    router.push(`/trips/${trip.id}/days/${prevDay.id}`);
  }, [prevDay, router, trip.id, go]);

  const goToNextDay = useCallback(() => {
    if (!nextDay || go?.(nextDay.id)) return;
    setSwipeDir("left");
    router.push(`/trips/${trip.id}/days/${nextDay.id}`);
  }, [nextDay, router, trip.id, go]);

  const swipeHandlers = useSwipeNavigation({
    onSwipeLeft: goToNextDay,
    onSwipeRight: goToPrevDay,
    disabled: isCardOpen,
  });

  const localDayWithCards = useMemo(
    () => ({ ...dayWithCards, cards: localCards }),
    [dayWithCards, localCards]
  );

  // Where you sleep tonight (1 Oct 2026, lib/stays/stayRuns): the hotel whose
  // nights include today, and none once it is checked out. It used to carry
  // the last hotel to the journey's end, so a tester's Fort Lauderdale hotel
  // sat on every day of the cruise that followed it.
  const stays = useMemo(
    () => stayRuns(days.map((d) => ({ date: d.date, cards: hotelCards.filter((c) => c.day_id === d.id) })), trip.end_date),
    [days, hotelCards, trip.end_date],
  );
  const accommodationCard = useMemo(() => {
    if (!hotelCards.length) return null;
    const mappable = (c: Card) => c.place != null && c.place.lat != null && c.place.lng != null;
    const run = stayOn(stays, dayWithCards.date);
    if (!run) return null;
    const same = hotelCards.filter((c) => c.place_id === run.placeId && mappable(c));
    // Today's own card of that hotel (check-in or check-out) when there is one,
    // so its pin is the numbered stop, not a second pin beside it.
    return same.find((c) => c.day_id === dayWithCards.id) ?? same.find((c) => c.id === run.cardId) ?? same[0] ?? null;
  }, [hotelCards, stays, dayWithCards.date, dayWithCards.id]);

  // A night in the air (13 Dec 2026, lib/trips/nights): no hotel tonight and a flight that lands
  // tomorrow or later, so the day says where the night goes instead of looking unbooked.
  const transitNight = useMemo(() => {
    const date = dayWithCards.date;
    if (stays.some((r) => r.checkIn <= date && date < r.checkOut)) return null;
    for (const c of localCards) {
      const f = flightTimes({ id: c.id, date, start_time: c.start_time, end_time: c.end_time, details: (c.details ?? null) as Record<string, unknown> | null, place: c.place ? { title: c.place.title, sub_type: c.place.sub_type } : null });
      if (f && f.depart_date <= date && date < f.arrive_date) return `Night in transit · lands ${f.to} ${passDate(f.arrive_date)}, ${formatTimeValue(f.arrive_time)}`;
    }
    return null;
  }, [stays, localCards, dayWithCards.date]);

  // Flights against the hotel's hours (27 Nov 2026, lib/stays/flightGap): "You land 3 h before
  // check-in" on the hotel the day you land, "Leave 2 h after check-out" on the flight the day you go.
  const tripFlights = useTripFlights(trip.id, stays.length > 0, 0);
  const gapFlags = useMemo(() => {
    const out: Record<string, string> = {};
    if (!tripFlights.length) return out;
    for (const run of stays) {
      if (run.checkIn !== dayWithCards.date && run.checkOut !== dayWithCards.date) continue;
      const hotel = hotelCards.find((c) => c.id === run.cardId);
      if (!hotel) continue;
      const flags = dayGapFlags(stayGaps(days, tripFlights, { checkInDate: run.checkIn, checkInTime: hotel.start_time, checkOutDate: run.checkOut, checkOutTime: hotel.end_time }), hotel.id);
      for (const [id, text] of Object.entries(flags)) if (dayWithCards.cards.some((c) => c.id === id)) out[id] = text;
    }
    return out;
  }, [tripFlights, stays, hotelCards, days, dayWithCards.date, dayWithCards.cards]);

  // Is the hotel on THIS day's list, or carried forward from an earlier one?
  // localCards holds only this day, so finding it here means it has a row —
  // check-in day, or the day you check out.
  const accommodationIsToday = useMemo(
    () => !!accommodationCard && localCards.some((c) => c.id === accommodationCard.id),
    [accommodationCard, localCards],
  );

  const mappableCards = useMemo(
    () =>
      localCards.filter((c) => {
        // Excluded only when it is context rather than a stop. On its own day
        // it numbers like anything else.
        if (!accommodationIsToday && accommodationCard && c.id === accommodationCard.id) return false;
        return c.place != null && c.place.lat != null && c.place.lng != null;
      }),
    [localCards, accommodationCard, accommodationIsToday]
  );

  // Map each mappable card to its 1-based pin index. Activities without a place
  // get no number — the column simply stays empty for that row at md:+.
  // Order mirrors what DayMap uses when rendering markers so the numbers match.
  const cardNumberById = useMemo(() => {
    const m = new Map<string, number>();
    // Travel legs have no pin since 12 Nov 2026, so no number: the list counts what the map pins.
    mappableCards.filter((c) => !isTravelLeg(c)).forEach((c, i) => m.set(c.id, i + 1));
    return m;
  }, [mappableCards]);

  const handlePinTap = useCallback((cardId: string) => {
    // Scroll the list into position first so it's right when the sheet closes
    const el = document.querySelector(`[data-card-id="${cardId}"]`);
    el?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    setHighlightedCardId(cardId);
    setTimeout(() => setHighlightedCardId(null), 1200);
    // Then open the card itself — tapping a pin should behave like tapping the card
    const card = localCards.find((c) => c.id === cardId);
    if (card) {
      setSelectedCard(card);
      setIsCardOpen(true);
    }
  }, [localCards]);

  const handleCardTap = useCallback((card: Card) => {
    setSelectedRun(null);
    setSelectedCard(card);
    setIsCardOpen(true);
  }, []);
  // Before a flight on the phone's Day view (28 Nov 2026): "At the airport · 2 h before" and, from
  // your home airport, "Leave home 12:10 PM" — the desktop week's strips (lib/flights/homeLegs).
  const myHome = useHome(!readOnly && phone);
  const airStrips = useMemo(
    () => homeBands([{ id: dayWithCards.id, date: dayWithCards.date }], localCards, myHome?.airport ?? null, myHome?.key ?? null, 0, 23).get(dayWithCards.id) ?? [],
    [dayWithCards.id, dayWithCards.date, localCards, myHome],
  );
  // In the air (28 Nov 2026): the week's flight bands for today, today's own cards as edited here.
  const airBands = useMemo(() => {
    const all = [...flightCards.filter((c) => c.day_id !== dayWithCards.id), ...localCards];
    return flightBands(days, all, 0, 23, { home: myHome?.airport ?? null }).get(dayWithCards.id) ?? [];
  }, [flightCards, localCards, days, dayWithCards.id, myHome]);
  // The drive to the airport is worked out here too, as the week does, once per flight per visit.
  const drivesAsked = useRef(new Set<string>());
  useEffect(() => {
    if (!myHome || readOnly) return;
    for (const c of localCards) {
      if (c.status === "cut" || drivesAsked.current.has(c.id)) continue;
      if (homeRole(c.details, myHome.airport) !== "leaving" || savedDrive(c.details, myHome.key) != null) continue;
      drivesAsked.current.add(c.id);
      void measureHomeDrive(c, myHome, dayWithCards.date).then(async (h) => {
        if (!h) return;
        const details = { ...(c.details as Record<string, unknown>), home_drive: h };
        const { error } = await queuedUpdate("cards", { id: c.id }, { details });
        if (!error) handleCardUpdate({ ...c, details: details as Card["details"] });
      });
    }
  }, [localCards, myHome, readOnly, dayWithCards.date, handleCardUpdate]);
  // A row in Bookings opens its booking's card, right here when the card is on this day (lib/booking/openCard).
  useEffect(() => onOpenCard((id) => {
    const card = localCards.find((c) => c.id === id);
    if (!card) return false;
    setSelectedCard(card);
    setIsCardOpen(true);
    return true;
  }), [localCards]);
  // ?card=<id> opens that card (29 Nov 2026): a booking deadline in the Bookings sheet links to it.
  const cardFromUrl = useRef(false);
  useEffect(() => {
    if (cardFromUrl.current || typeof window === "undefined") return;
    const id = new URLSearchParams(window.location.search).get("card");
    if (!id) return;
    const card = localCards.find((c) => c.id === id);
    if (!card) return;
    cardFromUrl.current = true;
    setSelectedCard(card);
    setIsCardOpen(true);
    const u = new URL(window.location.href); u.searchParams.delete("card"); window.history.replaceState(null, "", u.toString());
  }, [localCards]);
  // "Leave for Florence" (28 Nov 2026): the one travel card opens with every leg of the run.
  const [selectedRun, setSelectedRun] = useState<Card[] | null>(null);
  // Send this day (4 Dec 2026): the share sheet where the phone has one,
  // otherwise the clipboard and a toast. The link is the journey's shared page,
  // only when the organiser has already made one (sending never makes a link).
  const sendDay = useCallback(async () => {
    const token = (trip as { share_token?: string | null }).share_token ?? null;
    const text = dayMessage({
      date: dayWithCards.date,
      dayNumber: dayWithCards.day_number,
      tripTitle: trip.title,
      dayTitle,
      cards: localDayWithCards.cards,
      stay: accommodationCard?.place?.title ?? null,
      link: token ? `${window.location.origin}/journey/${token}` : null,
    });
    if (typeof navigator.share === "function") {
      try { await navigator.share({ text }); } catch { /* closed the sheet */ }
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      toast({ message: "Copied the day. Paste it into a chat." });
    } catch {
      toast({ message: "Couldn't copy the day." });
    }
  }, [trip, dayWithCards.date, dayWithCards.day_number, dayTitle, localDayWithCards.cards, accommodationCard, toast]);

  const handleRunTap = useCallback((cards: Card[]) => {
    setSelectedRun(cards);
    setSelectedCard(cards[0]);
    setIsCardOpen(true);
  }, []);
  // A way picked on a run joins it into the first card; Undo puts the cards back.
  const handleRunJoined = useCallback((kept: Card, before: Card, gone: Card[]) => {
    const ids = new Set(gone.map((g) => g.id));
    setSelectedRun(null);
    setLocalCards((prev) => prev.filter((c) => !ids.has(c.id)).map((c) => (c.id === kept.id ? kept : c)));
    toast({
      message: "One travel card now",
      undo: async () => {
        for (const g of gone) await queuedUpdate("cards", { id: g.id }, { archived: false });
        await queuedUpdate("cards", { id: before.id }, { place_id: before.place_id, details: before.details, end_time: before.end_time });
        setLocalCards((prev) => [...prev.filter((c) => c.id !== before.id && !ids.has(c.id)), before, ...gone].sort(agendaOrder));
      },
    });
  }, [toast]);

  const handleGapTap = useCallback((startTime: string, endTime: string) => {
    setGapTimes({ start: startTime, end: endTime });
  }, []);

  // Cards placed via the "Add from saved" picker — splice this day's in,
  // sorted like handleCardCreated. The interested card stays untouched.
  // A kind row in "Add to this day" (26 Nov 2026): the blank card is on the day; the add
  // sheet steps away and the card opens asking what kind. One closed still blank is removed,
  // a tick later so a name committed by the same tap has landed (as the week does).
  const freshKindRef = useRef<Set<string>>(new Set());
  const localCardsRef = useRef<Card[]>([]);
  localCardsRef.current = localCards;
  const handleKindCard = useCallback((card: Card) => {
    setLocalCards((prev) => [...prev, card].sort(agendaOrder));
    freshKindRef.current.add(card.id);
    lastAddedRef.current = null;
    setGapTimes(null);
    setSelectedCard(card);
    setIsCardOpen(true);
  }, []);
  const dropIfBlank = useCallback((id: string | undefined) => {
    if (!id || !freshKindRef.current.delete(id)) return;
    setTimeout(() => {
      const c = localCardsRef.current.find((x) => x.id === id);
      if (!c || !isBlankTyped(c)) return;
      setLocalCards((prev) => prev.filter((x) => x.id !== id));
      void queuedDelete("cards", { id });
    }, 0);
  }, []);

  const handleCardCreated = useCallback((card: Card) => {
    setLocalCards((prev) => [...prev, card].sort(agendaOrder));
    // The sheet stays open — the row says "Added ✓" and you can add more.
    lastAddedRef.current = card.id;
  }, []);

  // Closing the sheet: scroll to what was added and lift it for a second,
  // the way a tap on a map pin does, so the result is on screen.
  const handleCreateClose = useCallback(() => {
    setGapTimes(null);
    const id = lastAddedRef.current;
    lastAddedRef.current = null;
    if (!id) return;
    setTimeout(() => {
      document.querySelector(`[data-card-id="${id}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      setHighlightedCardId(id);
      setTimeout(() => setHighlightedCardId(null), 1400);
    }, 250);
  }, []);


  const dayWeather = weatherByDate?.[dayWithCards.date] ?? null;

  // Whether a forecast could ever exist for this day. Open-Meteo runs about a
  // fortnight ahead, so anything beyond that is permanently weatherless and the
  // title can take the space the chip would have used. Computed from the date so
  // the size is settled on first paint — no shift when the fetch resolves.
  const weatherReachable = (() => {
    const day = new Date(dayWithCards.date + "T00:00:00").getTime();
    const now = new Date().setHours(0, 0, 0, 0);
    const days = Math.round((day - now) / 86_400_000);
    return days >= -1 && days <= 16;
  })();

  return (
    <div className="flex flex-col h-dvh md:block md:h-auto">
      {/* The phone walk after Plan it for me (components/fx/DayWalk). */}
      {!readOnly && <DayWalk tripId={trip.id} dayId={dayWithCards.id} />}
      {/* Mobile-only trip header — h-[58px] is constant; the subtitle row always reserves its height */}
      {/* Sticky, not just flex-shrink-0. It sits in an h-dvh column so it
          should never scroll — but something outside that column does the
          scrolling on a phone, and the date and the way back went with it.
          Pinning it explicitly holds regardless of which element moves. */}
      <div data-day-header className="sticky top-0 z-30 relative flex items-center bg-white flex-shrink-0 h-[58px] md:hidden">
        <Link
          href="/"
          className="flex items-center justify-center w-11 h-11 text-gray-500 hover:text-gray-800 transition-colors flex-shrink-0"
          aria-label="Back to home"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="15 18 9 12 15 6" />
          </svg>
        </Link>
        {/* Send this day (4 Dec 2026): the phone's own share sheet with the day as
            plain text (lib/day/dayMessage). A small glyph beside the back arrow:
            two 44px buttons a side, so the centred date keeps its 96px. */}
        <button
          type="button"
          onClick={sendDay}
          data-testid="send-day"
          aria-label="Send this day"
          className="flex items-center justify-center w-11 h-11 -ml-1 text-gray-500 hover:text-gray-800 transition-colors flex-shrink-0"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7" />
            <polyline points="16 6 12 2 8 6" />
            <line x1="12" y1="2" x2="12" y2="15" />
          </svg>
        </button>

        {/* Center: date title + weather subtitle.
            The title grows when no forecast will ever sit under it. Open-Meteo
            only reaches about a fortnight out, so a 2027 journey is never
            getting a weather line and the date can have the room. Decided from
            the date, not from whether the fetch has landed — keying it on the
            data would shrink the title the moment weather arrived. */}
        {/* Kept 96px in from both sides (2 Dec 2026): the long date ran under the List/Day
            switch and taps on the date hit it. 96 clears the two 44px buttons on the right;
            the same on the left keeps it centred. */}
        <div className="absolute inset-y-0 inset-x-[96px] flex flex-col items-center justify-center gap-[2px] pointer-events-none">
          {/* The date opens the journey calendar (27 Sep 2026) — the phone's
              door to any day, as the masthead dates are on a computer. */}
          <button
            type="button"
            onClick={(e) => {
              const bar = (e.currentTarget.closest("[data-day-header]") as HTMLElement | null)?.getBoundingClientRect();
              keepForecastOpen(null);
              setWeatherExpanded(false);
              setPhoneCal((open) => (open === null ? Math.round(bar?.bottom ?? 58) : null));
            }}
            aria-expanded={phoneCal !== null}
            aria-haspopup="dialog"
            aria-label={`${formatDayTitle(dayWithCards.date)}. Open the calendar`}
            className={`relative pointer-events-auto flex items-center gap-[5px] max-w-full px-2 py-px rounded-md font-display text-gray-900 ${
              weatherReachable ? "text-[16px]" : "text-[18px]"
            }`}
            style={{ background: phoneCal !== null ? "rgba(26,26,46,0.06)" : "transparent" }}
          >
            {/* Taller targets for the date and the weather, drawn the same (6 Oct
                2026, taps audit): each reaches the header's edge on its own
                side, and they split the 2px between them, so neither takes
                the other's tap. With no weather line the date grows both ways. */}
            <span aria-hidden="true" data-testid="date-target" className={`absolute -left-2 right-0 -top-2 ${weatherReachable && dayWeather ? "-bottom-px" : weatherReachable ? "-bottom-[22px]" : "-bottom-2"}`} />
            {/* The month only (2 Dec 2026): the day strip below already shows the day. */}
            <span className="truncate">{monthTitle(dayWithCards.date)}</span>
            <span
              aria-hidden
              className="text-[8px] transition-transform duration-200"
              style={{ color: "rgba(26,26,46,0.4)", transform: phoneCal !== null ? "rotate(180deg)" : "none" }}
            >
              ▾
            </span>
          </button>
          {/* The day's name used to sit here. Brennan, 24 Sep 2026: "remove the
              name of the day so it's just the weather". */}
          {weatherReachable && (
            <WeatherSubtitle
              weather={dayWeather}
              expanded={weatherExpanded}
              onToggle={() => { setPhoneCal(null); keepForecastOpen(weatherExpanded ? null : trip.id); setWeatherExpanded(!weatherExpanded); }}
              controlsId="weather-expansion"
              target="absolute -inset-x-2 -top-px -bottom-2"
            />
          )}
        </div>

        <span className="flex-1" />
        {/* List / Day, where search was (28 Nov 2026). One press switches; no menu, no
            highlight, no toast: the icon is simply the view you are on. */}
        <button
          type="button"
          onClick={toggleDayView}
          data-testid="day-view-toggle"
          aria-label={dayView === "list" ? "List view. Show as a day" : "Day view. Show as a list"}
          className="flex items-center justify-center w-11 h-11 text-gray-500 hover:text-gray-800 transition-colors"
        >
          {dayView === "list" ? <ListViewIcon /> : <DayViewIcon />}
        </button>
        <AppMenu
          variant="mobile"
          tripId={trip.id}
          trip={trip}
          days={days}
          guest={readOnly}
          extra={agendaMenuExtra}
          triggerClassName="flex items-center justify-center w-11 h-11 text-gray-500 hover:text-gray-800 transition-colors"
        />
      </div>

      {/* Entry requirements — one line, only while something is undone. */}
      <EntryLine trip={trip} days={days} dayDate={dayWithCards.date} readOnly={readOnly} countries={tripCountries(trip.destination, localCards.map((c) => c.place?.address))} />

      {/* Day strip — md:hidden lives inside DayStrip itself */}
      <DayStrip
        days={days}
        activeDayId={dayWithCards.id}
        tripId={trip.id}
        onDaySelect={handleDaySelect}
        onDayLongPress={readOnly ? undefined : (d) => { setPhoneRenaming(false); setDayMenu(d); }}
        outlook={weatherExpanded ? weatherByDate : null}
        cities={tripCities(trip)}
      />
      {phoneCal !== null && (
        <PhoneDayCalendar
          tripId={trip.id}
          days={days}
          hotelCards={hotelCards}
          activeDayId={dayWithCards.id}
          top={phoneCal}
          onSelect={handleDaySelect}
          onClose={closePhoneCal}
        />
      )}
      {dayMenu && (
        <div className="md:hidden fixed inset-0 z-[70]" onClick={() => setDayMenu(null)}>
          <div className="absolute left-3 right-3 top-[124px] bg-white rounded-xl p-1.5 text-[14px]" style={{ border: "1px solid rgba(26,26,46,0.10)", boxShadow: "0 16px 34px rgba(26,26,46,0.17)" }} onClick={(e) => e.stopPropagation()}>
            <div className="px-3 pt-2 pb-1 text-[10.5px] uppercase tracking-wider" style={{ color: "rgba(26,26,46,0.40)" }}>
              {new Date(dayMenu.date + "T00:00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}
            </div>
            {dayMenu.id === dayWithCards.id && (
              <button className="w-full text-left px-3 py-3 rounded-lg active:bg-[#F3EFE4]" onClick={() => { setPhoneName(dayTitle); setPhoneRenaming(true); setDayMenu(null); }}>Rename this day</button>
            )}
            <button className="w-full text-left px-3 py-3 rounded-lg active:bg-[#F3EFE4]" onClick={() => void arrangeDayCards(dayMenu, "rest")}>Give these times</button>
            <button className="w-full text-left px-3 py-3 rounded-lg active:bg-[#F3EFE4]" onClick={() => void arrangeDayCards(dayMenu, "all")}>Re-plan the whole day</button>
          </div>
        </div>
      )}
      {phoneRenaming && (
        <div className="md:hidden px-4 py-2 bg-white" style={{ borderBottom: "1px solid rgba(26,26,46,0.10)" }}>
          <input
            autoFocus
            value={phoneName}
            onChange={(e) => setPhoneName(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { setPhoneRenaming(false); void commitDayTitle(phoneName); } if (e.key === "Escape") setPhoneRenaming(false); }}
            onBlur={() => { setPhoneRenaming(false); void commitDayTitle(phoneName); }}
            placeholder="Name this day (empty keeps it automatic)"
            aria-label="Name this day"
            className="w-full text-[14px] bg-[#F5F4F1] rounded-lg px-3 py-2 outline-none"
          />
        </div>
      )}

      {/* Mobile-only weather expansion */}
      <div className="md:hidden">
        <PhoneForecast
          id="weather-expansion"
          expanded={weatherExpanded}
          weather={dayWeather}
          nowHour={dayWithCards.date === localDateKey(new Date()) ? new Date().getHours() : null}
        />
      </div>

      {/* Desktop-only editorial day header: chevron pager + Playfair date + Day N of M chip + settings */}
      <div className="hidden md:flex md:items-center md:gap-3.5 md:px-10 md:pt-8 md:pb-[18px] md:border-b md:border-[rgba(26,26,46,0.12)]">
        <button
          onClick={goToPrevDay}
          disabled={!prevDay}
          aria-label="Previous day"
          className="flex items-center justify-center p-1.5 text-[rgba(26,26,46,0.62)] disabled:opacity-30 disabled:cursor-default cursor-pointer hover:text-activity transition-colors"
        >
          <CaretLeft size={16} weight="light" />
        </button>

        {!readOnly && !editingTitle ? (
          <button
            type="button"
            onClick={() => setEditingTitle(true)}
            title={dayTitle ? "Rename this day" : "Name this day"}
            aria-label={`${formatDayTitle(dayWithCards.date)} — tap to ${dayTitle ? "rename" : "name"} this day`}
            className="font-display italic font-medium text-[26px] text-activity hover:opacity-70 transition-opacity"
            style={{ letterSpacing: "-0.01em" }}
          >
            {formatDayTitle(dayWithCards.date)}
          </button>
        ) : (
          <span
            className="font-display italic font-medium text-[26px] text-activity"
            style={{ letterSpacing: "-0.01em" }}
          >
            {formatDayTitle(dayWithCards.date)}
          </span>
        )}
        {editingTitle ? (
          <input
            autoFocus
            defaultValue={dayTitle}
            placeholder={autoTitle ? `${autoTitle} — clear to keep this automatic` : "Lucca day, Rest, Cinque Terre…"}
            aria-label="Day title"
            onBlur={(e) => commitDayTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
              if (e.key === "Escape") setEditingTitle(false);
            }}
            className="ml-3 h-8 px-2 rounded-md font-display italic text-[15px] bg-white outline-none"
            style={{ boxShadow: "0 0 0 1px rgba(26,26,46,0.18)", width: 220 }}
          />
        ) : shownTitle ? (
          readOnly ? (
            <span className="ml-3 font-display italic text-[16px]" style={{ color: "rgba(26,26,46,0.62)" }}>
              {shownTitle}
            </span>
          ) : (
            <button
              type="button"
              onClick={() => setEditingTitle(true)}
              title={dayTitle ? "Edit the day's title" : "This name comes from the day's plan — tap to write your own"}
              className="ml-3 font-display italic text-[16px] hover:opacity-70 transition-opacity"
              style={{ color: "rgba(26,26,46,0.62)" }}
            >
              {shownTitle}
            </button>
          )
        ) : null}

        <button
          onClick={goToNextDay}
          disabled={!nextDay}
          aria-label="Next day"
          className="flex items-center justify-center p-1.5 text-[rgba(26,26,46,0.62)] disabled:opacity-30 disabled:cursor-default cursor-pointer hover:text-activity transition-colors"
        >
          <CaretRight size={16} weight="light" />
        </button>

        {/* Day N of M ▾ chip with calendar popover — shared DayPicker */}
        <div className="ml-1.5">
          <DayPicker
            days={days}
            onSelect={handleDaySelect}
            mode="active"
            activeDayId={dayWithCards.id}
          />
        </div>

        {/* Weather — compact chip; the full panel floats as a popover (like
            DayPicker) so it costs no layout space */}
        <div className="ml-auto relative">
          <WeatherSubtitle
            weather={dayWeather}
            expanded={weatherExpanded}
            onToggle={() => setWeatherExpanded((v) => !v)}
            controlsId="weather-expansion-desktop"
          />
          {weatherExpanded && (
            <>
              <div
                className="fixed inset-0 z-30"
                onClick={() => setWeatherExpanded(false)}
              />
              <div
                id="weather-expansion-desktop"
                className="absolute right-0 top-full mt-2 z-40 w-[440px] bg-white rounded-2xl overflow-hidden"
                style={{
                  border: "1px solid rgba(26,26,46,0.12)",
                  boxShadow: "0 8px 30px rgba(26,26,46,0.14)",
                }}
              >
                <WeatherExpansion
                  id="weather-expansion-desktop-panel"
                  expanded
                  weather={dayWeather}
                  weatherByDate={weatherByDate}
                  days={days}
                  activeDayId={dayWithCards.id}
                  onDaySelect={handleDaySelect}
                />
              </div>
            </>
          )}
        </div>

        {/* Bookings is in the menu on both widths — no chip here either
            (the Plan's went the same way; Brennan, Sep 2026). */}
      </div>

      {/* Two-pane body — mobile: flex column (Companion → Map → Timeline).
          Desktop: CSS grid that flips between 2 columns (timeline + map) and
          3 columns (timeline + smaller map + companion panel) on companionOpen.
          The Companion mount sits inside a md:contents wrapper so its two
          children (entry pull, panel) become direct grid items at md:+ and
          can be placed in separate columns. */}
      <div
        className={`flex-1 min-h-0 flex flex-col md:grid md:items-start md:px-10 md:pt-6 md:pb-16 md:flex-none md:min-h-0 ${
          companionOpen
            ? "md:grid-cols-[minmax(340px,1fr)_minmax(340px,1fr)_400px] md:gap-6"
            : "md:grid-cols-[minmax(420px,1fr)_minmax(420px,1fr)] md:gap-10"
        }`}
      >
        {/* Companion — at mobile renders its entry pull inline (above the map)
            and its panel as a fixed slide-over. At md:+, md:contents makes the
            wrapper transparent so the pull lands in col 2 row 2 (below map)
            and the panel lands in col 3 spanning rows. */}
        {COMPANION_ENABLED && (
          <div className="md:contents">
            <Companion
              tripId={trip.id}
              open={companionOpen}
              onOpenChange={setCompanionOpen}
              entryClassName="md:col-start-2 md:row-start-2"
              panelOuterClassName="md:relative md:inset-auto md:z-auto md:w-auto md:border-l-0 md:col-start-3 md:row-start-1 md:row-span-2 md:sticky md:top-6 md:self-start md:rounded-2xl md:shadow-[0_1px_2px_rgba(26,26,46,0.04),0_0_0_1px_rgba(26,26,46,0.12)] md:animate-none md:max-h-[calc(100dvh-104px)]"
            />
          </div>
        )}

        {/* Map — desktop col 2 row 1, sticky. Mobile: natural flow below Companion. */}
        <div className="md:col-start-2 md:row-start-1 md:sticky md:top-6 md:self-start">
          <DayMap
            cards={mappableCards}
            // Passed on every day, numbered or not. DayMap draws a separate
            // star pin only when this card is NOT among the numbered ones; when
            // it is, the star goes onto that pin instead of beside it.
            accommodationCard={accommodationCard ?? undefined}
            centerLat={trip.destination_lat ?? 41.9028}
            centerLng={trip.destination_lng ?? 12.4964}
            startZoom={startZoomFor(trip.destination, 13)}
            onPinTap={handlePinTap}
            mapHref={`/trips/${trip.id}/map`}
            corner={<ReplayFxButton tripId={trip.id} dayDate={dayWithCards.date} />}
          />
        </div>

        {/* Timeline — desktop col 1 spanning rows. Mobile: natural flow below Map. */}
        <div
          className={`flex-1 overflow-y-auto overscroll-y-contain min-h-0 pb-6 md:flex-none md:overflow-visible md:min-h-0 md:pb-0 md:col-start-1 md:row-start-1 md:row-span-2 transition-opacity ${
            contentVisible
              ? "opacity-100 duration-[200ms] ease-in"
              : "opacity-0 duration-[150ms] ease-out"
          }`}
        >
          <div
            key={dayWithCards.id}
            className={`px-4 pt-4 md:px-0 md:pt-0 ${
              swipeDir === "left"  ? "animate-in slide-in-from-right duration-200" :
              swipeDir === "right" ? "animate-in slide-in-from-left duration-200"  :
              ""
            }`}
            {...swipeHandlers}
          >
            {underwayShown && <TripUnderwayVideo moment={moment} />}
            {welcomeShown && <WelcomeHomeCard tripId={trip.id} line={welcomeLine!} />}
            {startShown && (
              <div className="mb-4 flex justify-center">
                <StartHere cards={startCards!} firstDay={firstDay} place={trip.destination ?? ""} reading={upload.reading} readingLabel={upload.readingLabel} several
                  onUpload={upload.pick}
                  onFind={() => router.push(`/trips/${trip.id}/map?find=1`)}
                  onPlan={() => router.push(`/trips/${trip.id}/map?create=${createTap()}`)}
                  create={canCreate} />
              </div>
            )}
            <CardTimeline
              quietEmpty={startShown}
              underway={underway}
              dayWithCards={localDayWithCards}
              onCardTap={handleCardTap}
              highlightedCardId={highlightedCardId}
              onGapTap={readOnly ? undefined : handleGapTap}
              cardNumberById={cardNumberById}
              asDay={phone && dayView === "day"}
              readOnly={readOnly}
              onTimeTap={readOnly ? undefined : (card) => setTimeCard(card)}
              onMoveCard={readOnly ? undefined : (card, start, end) => void handleTimeSave(card, start, end)}
              onRunTap={handleRunTap}
              airStrips={phone && dayView === "day" ? airStrips : undefined}
              airBands={phone && dayView === "day" ? airBands : undefined}
              onGiveTimes={readOnly ? undefined : () => void arrangeDayCards(dayWithCards, "rest")}
              stays={accommodationCard?.place?.title ? [accommodationCard.place.title] : []}
              night={transitNight}
              carryPorts={carryPorts}
              rowFlags={gapFlags}
            />
          </div>
        </div>
      </div>

      {/* Journey notes — bottom sheet on mobile, modal at md+ */}
      {showNotes && (
        <JourneyNotesSheet
          tripId={trip.id}
          initialNotes={notes}
          readOnly={readOnly}
          onNotesChange={(n) => { setNotes(n); copy?.onNotes(n); }}
          onClose={() => setShowNotes(false)}
        />
      )}

      {/* The week at a glance when the phone turns sideways (8 Dec 2026). A tap opens the card beside it (9 Dec 2026). */}
      <WeekGlance
        enabled={phone && !example}
        tripId={trip.id}
        tripEnd={trip.end_date}
        days={days}
        dayId={dayWithCards.id}
        dayCards={localCards}
        onOpenCard={(c) => {
          if (c.day_id === dayWithCards.id) { const own = localCards.find((x) => x.id === c.id); if (own) handleCardTap(own); return; }
          if (c.day_id && !copy?.go(c.day_id, `?card=${c.id}`)) router.push(`/trips/${trip.id}/days/${c.day_id}?card=${c.id}`);
        }}
        onDayCardUpdate={handleCardUpdate}
        onDayCardDelete={handleCardDelete}
        tripDestination={trip.destination}
        partySize={trip.party_size}
        readOnly={readOnly}
        home={myHome}
      />

      {/* Card detail bottom sheet */}
      {selectedCard && (
        <CardBottomSheet
          key={selectedCard.id}
          card={selectedCard}
          onOpenCard={setSelectedCard}
          askKind={freshKindRef.current.has(selectedCard.id)}
          onClose={() => {
            dropIfBlank(selectedCard.id);
            setSelectedCard(null);
            setSelectedRun(null);
            setIsCardOpen(false);
            if (returnToAddRef.current) { setAddHidden(false); returnToAddRef.current = null; }
            setPreviewAdd(null);
          }}
          onCardUpdate={handleCardUpdate}
          run={selectedRun && selectedRun[0]?.id === selectedCard.id ? selectedRun : undefined}
          onRunJoined={readOnly ? undefined : handleRunJoined}
          onCardDelete={handleCardDelete}
          onCardCopied={handleCardCopied}
          days={days}
          addToDay={previewAdd ? { label: dayChip(dayWithCards.date, true), onAdd: previewAdd } : undefined}
          tripDestination={trip.destination}
          partySize={trip.party_size}
          stayCheckOut={stays.find((r) => r.placeId === selectedCard.place_id)?.checkOut ?? null}
          otherStayNights={otherStayNights(stays, selectedCard.place_id)}
          otherPortDays={otherPortDays(stayAndPortCards, (id) => days.find((d) => d.id === id)?.date, selectedCard.id)}
          readOnly={readOnly}
        />
      )}

      {/* Create card sheet — gapTimes.end available for future use by CreateCardSheet */}
      {gapTimes !== null && (
        <CreateCardSheet
          dayId={dayWithCards.id}
          tripId={trip.id}
          endPosition={localCards.reduce((m, c) => Math.max(m, c.position), 0) + 1}
          initialStartTime={gapTimes.start}
          initialEndTime={gapTimes.end}
          scheduledPlaceIds={
            new Set(
              localCards
                .filter((c) => c.status === "in_itinerary" && c.place_id)
                .map((c) => c.place_id as string),
            )
          }
          destination={searchArea.label}
          destinationLat={searchArea.lat}
          destinationLng={searchArea.lng}
          countries={searchCountries(trip.destination, localCards.map((c) => c.place?.address))}
          onClose={handleCreateClose}
          onCardCreated={handleCardCreated}
          onKindCard={handleKindCard}
          hidden={addHidden}
          dayLabel={dayChip(dayWithCards.date, true)}
          onPreviewCard={(card, add) => { returnToAddRef.current = gapTimes; setAddHidden(true); setPreviewAdd(() => add); setSelectedCard(card); setIsCardOpen(true); }}
          onCardRemoved={(id) => { setLocalCards((prev) => prev.filter((c) => c.id !== id)); if (lastAddedRef.current === id) lastAddedRef.current = null; }}
        />
      )}

      {/* Undo toast after a delete — matches the Plan board's */}
      {/* Import bookings: the shared hidden picker and check-and-add sheet. */}
      {!readOnly && upload.element}
      {timeCard && (
        <TimeSheet
          card={timeCard}
          suggestedStart={suggestedStart}
          onClose={() => setTimeCard(null)}
          onSave={(start, end) => handleTimeSave(timeCard, start, end)}
        />
      )}
      {showDocs && <DocumentsSheet tripId={trip.id} onClose={() => setShowDocs(false)} reading={upload.reading} readingLabel={upload.readingLabel} onImport={readOnly ? undefined : upload.pick} />}
      {upload.reading && !showDocs && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[70] px-4 py-2 rounded-full bg-[#1A1A2E] text-white text-[12.5px] shadow-lg">
          {upload.readingLabel}
        </div>
      )}

    </div>
  );
}
