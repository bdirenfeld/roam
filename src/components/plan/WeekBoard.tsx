"use client";
import { shipSpans, shipSpanSource } from "@/lib/plan/cruiseDays";
import { cityBand, tripCities } from "@/lib/trip/cities";
import { flightBands, layoverBands } from "@/lib/week/flightTime";
import { lengthLabel } from "@/lib/flights/airportZones";
import { homeBands, homePlan, savedDrive, homeCode, homeRole } from "@/lib/flights/homeLegs";
import { isPassFlight } from "@/lib/flights/pass";
import { zoneCity } from "@/lib/flights/airportZones";
import { formatTimeValue } from "@/lib/formatTime";
import { useHome, measureHomeDrive } from "@/components/cards/HomeLeg";
import { otherStayNights } from "@/lib/stays/stayPick";
import { isPortCard, minutesAshore, nightsInPort, portDayRole, addIsoDays, otherPortDays } from "@/lib/cards/port";
import { useGuidanceScreen, useWalkthrough } from "@/components/onboarding/JourneyGuidanceContext";

/**
 * The desktop Plan as a week (24 Sep 2026): days across, hours down, every
 * timed card a block at its time, untimed cards in their day's header (1 Oct
 * 2026; there is no Anytime lane). Drag a block sideways to change its day, up and down to change its
 * time, its bottom edge to change its end; click it to open the card sheet.
 * Every write goes through queuedUpdate and shows the app's one toast with
 * Undo. Phase 2 (24 Sep 2026) put the map beside it (WeekMap): hover a block
 * and its pin lifts, click a day header and the other days' pins fade, click
 * a pin and the Map tab's card opens. Plan-first blocks and Where to stay are
 * the next pushes (mock: https://claude.ai/artifact/Wtio2jYAqHFkA5Kmcq9CDq).
 *
 * The geometry (lanes for overlaps, snapping, no-end height) is in
 * lib/week/layout.ts and tested against Rome's real times.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useCardNotes, withNotes, warmNotes } from "@/hooks/useCardNotes";
import { tripCountries } from "@/lib/entry/countries";
import EntryLine from "@/components/day/EntryLine";
import { useRouter, useSearchParams } from "next/navigation";
import type { Trip, DayWithCards, Card, Day, Place } from "@/types/database";
import { queuedUpdate, queuedInsert, queuedDelete } from "@/lib/offline/queuedWrite";
import { createClient } from "@/lib/supabase/client";
import { scheduleCardOnDay, unscheduleCard } from "@/lib/scheduleCard";
import { PIN_COLORS, getMaterialIconHTML, getGlyphHTML } from "@/lib/mapPins";
import { readNoteKind, isBlankTyped, PLACE_TO_COME } from "@/lib/cards/noteKinds";
import { iconSubType, isTravelLeg, legDestTitle } from "@/lib/travel/leg";
import { joinLegs, stripDest, stripDuration } from "@/lib/week/travelStrip";
import { autoDayTitle } from "@/lib/autoDayTitle";
import { useToast } from "@/components/ui/Toast";
import { gridTimes as cardTimes } from "@/lib/cardTime"; // the grid: a flight sits at takeoff
import CardBottomSheet from "@/components/cards/CardBottomSheet";
import DocumentsSheet from "./DocumentsSheet";
import { onOpenCard } from "@/lib/booking/openCard";
import AddTravelSheet from "./AddTravelSheet";
import WeekHourMenu, { type HourMenuPick } from "./WeekHourMenu";
import StartHere from "./StartHere";
import { createDays } from "@/lib/plan/startHere";
import { planKids } from "@/lib/plan/draftRows";
import { useBookingUpload } from "@/components/trip/useBookingUpload";
import WeekMap from "./WeekMap";
import { weekColumns, weekMinWidth } from "@/lib/week/focus";
import { wheelPage, arrowKeyPage, turnPage, swipeStart } from "@/lib/week/swipe";
import { planBatch, planExisting, plannedOtherDays, stayAnchor } from "@/lib/week/dayPlan";
import { durationFor } from "@/lib/week/arrange";
import { placeShare, isMuseum } from "@/lib/plan/dayGroups";
import { dayForCard, onlyOnLine } from "@/lib/plan/eventDays";
import { shortAddress, firstSentence } from "@/lib/week/cardText";
import { noteLead } from "@/lib/noteLead";
import { weekStarts, pageOf } from "@/lib/week/pages";
import { stayRuns } from "@/lib/stays/stayRuns";
import { searchCountries } from "@/lib/entry/countries";
import { useHourSuggest, HourSuggestList, hourPickName, importPrediction, type HourPick } from "./HourSuggest";
import {
  placeBlocks, movedTimes, resizedEnd, resizedStart, minutesAtY, toMin, toTime, fmt12, slotLabel, newBlockEnd, gridHeight, fitPxPerHour,
  HOUR_START, HOUR_END, PX_PER_HOUR, NO_END_MIN, type Block,
} from "@/lib/week/layout";
// The same name the day view and card use: an event keeps its own over the venue (7 Oct 2026).
import { cardTitle } from "@/lib/cardTitle";
import { bandSpots, LABEL_H, labelTop, type Rect } from "@/lib/week/labelSpot";
import { dayChip, spansMonths } from "@/lib/dayChip";
import { takenOffDayToast } from "@/lib/takenOff";
import { givenTimesLine } from "@/lib/plan/givenTimes";
import { shareRecommendedBy } from "@/lib/recommendedBy";

interface Props {
  trip: Trip;
  initialDays: DayWithCards[];
  /** Dayless saved places: hollow pins on the map, nothing on the grid. */
  initialSaved: Card[];
  /** A guest on a computer, or the admin view (17 Nov 2026): the week to read, nothing to change. */
  readOnly?: boolean;
  /** The map's width before anyone drags the seam (the landing demo opens it narrow, 30 Nov 2026). */
  defaultMapWidth?: number;
  /** Remember a dragged width in this browser (off in the landing demo, which shares the app's origin). */
  rememberMapWidth?: boolean;
  /** Show the map beside the week at every width, not only from lg (the landing demo's frame is narrower than a laptop). */
  mapAlways?: boolean;
  /** A floor for the hour height, so short cards have room for their full names (the front-page demo, 1 Dec 2026). The week scrolls instead. */
  minPxPerHour?: number;
  /** The trip on this computer (components/plan/PlanHost). Without it (the demo) the week keeps to itself. */
  copy?: WeekCopy;
}
export interface WeekCopy {
  /** The week's and the saved pile's cards went from one list to another. */
  onShown: (before: Card[], after: Card[]) => void;
  onNamed: (dayId: string, theme: string | null) => void;
  /** The week as the copy has it now. */
  now: () => { days: DayWithCards[]; saved: Card[] };
}

/** On the ship (17 Nov 2026): the one place this blue appears. Bluer than the activity green's wash. */
const SHIP_BLUE = "#EAF2FB";
/** The ship label's ink on SHIP_BLUE (4.6:1). */
const SHIP_INK = "#4A6F9E";
// In the air (18 Nov 2026, mock approved): a paler grey than the grey logistics cards, so a flight's cards stand out on it.
const AIR_GREY = "#F5F5F7";
const AIR_INK = "#5E6070";
/** A card's wash and edge from its kind's colour (option B, 17 Nov 2026). Activities (teal) a touch
 *  stronger, so they stay green on ship blue; long cards (3 h+) lighter, so a day tour is not a slab. */
const blockTint = (c: string, long = false) => `color-mix(in srgb, ${c} ${(c === PIN_COLORS.activity ? 16 : 11) - (long ? 5 : 0)}%, white)`;
const blockEdge = (c: string) => `color-mix(in srgb, ${c} 28%, white)`;
const COL_MIN = 168;   // px — seven days fit beside a 440px map at 1440; more scroll sideways
const COL_FLOOR = 120; // px — the seam will not push a day column below this
const HOURS_W = 52;
const MAP_MIN = 300;
const MAP_WIDTH_KEY = "roam.week.mapWidth";

function dow(date: string): string {
  return new Date(date + "T00:00:00").toLocaleDateString("en-GB", { weekday: "short" });
}
/** A day named in a toast: "Tue 25", the month only when the journey spans
 *  months, as everywhere else (7 Oct 2026, re-audit). */
function toastDay(date: string, all: { date: string }[]): string {
  return dayChip(date, spansMonths(all.map((d) => d.date)));
}
function dayLabel(date: string): string {
  // "5 Sep", spelled by hand: ICU writes "Sept" (seen live, 19 Nov 2026).
  const d = new Date(date + "T00:00:00");
  return `${d.getDate()} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getMonth()]}`;
}
function isNote(c: Card): boolean { return !c.place_id; }
/** The first sentence of a card's notes, for the widened day — past the
 *  "**Intent**" heading (6 Oct 2026: the heading itself was printed). */
function noteLine(c: Card): string { return firstSentence(noteLead((c.details as { notes?: string } | null)?.notes)); }

type Drag =
  | { kind: "move"; card: Card; fromDay: string; x0: number; y0: number; offY: number; moved: boolean }
  | { kind: "fromMap"; card: Card; x0: number; y0: number; offY: number; moved: boolean }
  | { kind: "fromMapMany"; cards: Card[]; x0: number; y0: number; moved: boolean }
  | { kind: "resize"; card: Card; y0: number; end0: number; moved: boolean }
  | { kind: "resizeStart"; card: Card; y0: number; moved: boolean };

export default function WeekBoard({ trip, initialDays, initialSaved, readOnly = false, defaultMapWidth = 440, rememberMapWidth = true, mapAlways = false, minPxPerHour = 0, copy }: Props) {
  const { toast } = useToast();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [days, setDays] = useState<DayWithCards[]>(initialDays);
  // The map can take the whole page (the week folds away) and come back.
  const [mapWide, setMapWide] = useState(false);
  // Where to stay (25 Sep 2026): ?stays=1 opens the panel over the map, wide.
  const [showStays, setShowStays] = useState(false);
  useEffect(() => { if (searchParams.get("stays") === "1") { setShowStays(true); setMapWide(true); } }, [searchParams]);
  const closeStays = useCallback(() => { setShowStays(false); setMapWide(false); router.replace("/trips/" + trip.id + "/plan"); }, [router, trip.id]);
  // Bookings (26 Sep 2026): the masthead menu asks the open screen for it
  // with "roam:open-bookings". The Agenda and the Map listened; the week did
  // not, so on the desktop Plan the menu row did nothing.
  const [showDocs, setShowDocs] = useState(false);
  useEffect(() => {
    const onOpen = () => setShowDocs(true);
    window.addEventListener("roam:open-bookings", onOpen);
    return () => window.removeEventListener("roam:open-bookings", onOpen);
  }, []);
  // Journeys' booking marks land here with ?bookings=1 (25 Nov 2026): open
  // Bookings once and drop the flag, so a reload or a closed sheet does not
  // bring it back.
  useEffect(() => {
    if (searchParams.get("bookings") !== "1") return;
    setShowDocs(true);
    router.replace("/trips/" + trip.id + "/plan");
  }, [searchParams, router, trip.id]);
  // Upload a booking from the week (1 Oct 2026): a new journey's Start here,
  // and Bookings' Upload, which did nothing here. The cards land on their days.
  const upload = useBookingUpload({
    onOpen: () => setShowDocs(false),
    tripId: trip.id,
    days,
    // The cards go onto their days, but not as a plan: draftCreated would also
    // open Plan my trip's "Planned N places · Undo" tray (caught 2 Oct 2026).
    onAdded: (created, deletedIds) => {
      setDays((prev) => prev.map((d) => {
        const kept = deletedIds.length ? d.cards.filter((c) => !deletedIds.includes(c.id)) : d.cards;
        const mine = created.filter((c) => c.day_id === d.id);
        return mine.length || kept !== d.cards ? { ...d, cards: [...kept, ...mine] } : d;
      }));
    },
  });
  // Plan first (25 Sep 2026): click an empty hour, name it, a timeless-place
  // block lands there; a place can be linked from its sheet later.
  const [draftBlock, setDraftBlock] = useState<{ dayId: string; dayIdx: number; min: number } | null>(null);
  // Travel from the empty hour (25 Nov 2026): the phone's Add travel sheet, for the day and hour clicked.
  const [travelAt, setTravelAt] = useState<{ dayId: string; min: number } | null>(null);
  const [draftText, setDraftText] = useState("");
  // What is it? (26 Nov 2026): a click on an empty hour asks first (WeekHourMenu).
  const [hourMenu, setHourMenu] = useState<{ dayId: string; dayIdx: number; min: number } | null>(null);
  // Cards the menu made this visit: one closed still blank is removed (isBlankTyped).
  const freshRef = useRef<Set<string>>(new Set());
  // Bulk actions (25 Sep 2026): Shift-click blocks to pick them; a tray offers
  // Move to a day, Take off the day, Delete. Esc or ✕ clears.
  const [pickedBlocks, setPickedBlocks] = useState<Set<string>>(() => new Set());
  const [bulkMove, setBulkMove] = useState(false);
  useEffect(() => {
    if (pickedBlocks.size === 0) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setPickedBlocks(new Set()); setBulkMove(false); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pickedBlocks.size]);
  const justDraggedRef = useRef(false);
  const daysRef = useRef(days); daysRef.current = days;
  const [saved, setSaved] = useState<Card[]>(initialSaved);
  // In step with the copy of the trip (lib/offline/tripSync), as the phone's day is: what is changed
  // here goes into the copy first, then what the server or another person changed is taken from it.
  const onScreen = useRef({ days, saved });
  useEffect(() => {
    const was = onScreen.current;
    if (!copy || (was.days === days && was.saved === saved)) return;
    onScreen.current = { days, saved };
    copy.onShown([...was.days.flatMap((d) => d.cards), ...was.saved], [...days.flatMap((d) => d.cards), ...saved]);
    for (const d of days) { const old = was.days.find((x) => x.id === d.id); if (old && (old.theme ?? null) !== (d.theme ?? null)) copy.onNamed(d.id, d.theme ?? null); }
  }, [days, saved, copy]);
  const handed = useRef({ initialDays, initialSaved });
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!copy || (handed.current.initialDays === initialDays && handed.current.initialSaved === initialSaved)) return;
    // Not under a card being dragged: taken when it is let go.
    if (dragRef.current) { const t = setTimeout(() => setLate((v) => !v), 400); return () => clearTimeout(t); }
    handed.current = { initialDays, initialSaved };
    // As the copy has them now: an edit made here since is in it already.
    const now = copy.now();
    onScreen.current = now;
    setDays(now.days);
    setSaved(now.saved);
  }, [initialDays, initialSaved, copy, late]);
  // The empty hour's list (6 Oct 2026, taps audit): saved places, then Google.
  const tripCards = useMemo(() => [...days.flatMap((d) => d.cards), ...saved], [days, saved]);
  const suggest = useHourSuggest({
    query: draftBlock ? draftText : "",
    cards: tripCards,
    bias: trip.destination_lat != null && trip.destination_lng != null ? { lat: trip.destination_lat, lng: trip.destination_lng } : null,
    countries: searchCountries(trip.destination, tripCards.map((c) => c.place?.address)),
  });
  // Every card that lands on a day gets its Intent and Know before you go (hooks/useCardNotes).
  useCardNotes(trip.id, days.flatMap((d) => d.cards), !readOnly, (notes) => setDays((prev) => prev.map((d) => ({ ...d, cards: d.cards.map((c) => withNotes(c, notes)) }))));
  // The saved places' notes, written ahead so a drop shows its note at once.
  useEffect(() => { if (readOnly) return; warmNotes(trip.id, saved.filter((c) => c.place_id).map((c) => c.id)); }, [trip.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  // A joined travel strip (drive, then train) opens this list of its legs (12 Nov 2026).
  const [legMenu, setLegMenu] = useState<string | null>(null);
  useEffect(() => {
    if (!legMenu) return;
    // The click that opened it is still bubbling to window when this registers; ignore the strip itself.
    const off = (e: PointerEvent) => { const t = e.target as HTMLElement; if (!t.closest?.("[data-leg-menu]") && !t.closest?.(`[data-card-id="${legMenu}"]`)) setLegMenu(null); };
    window.addEventListener("pointerdown", off);
    return () => window.removeEventListener("pointerdown", off);
  }, [legMenu]);
  const [activeDayId, setActiveDayId] = useState<string | null>(null);
  // One screen (26 Sep 2026): a day header widens that day in place — the
  // other days shrink to strips, the map fits the day. The header again, a
  // strip, or Esc goes back. It replaced a jump to the Agenda page.
  const [focusDayId, setFocusDayId] = useState<string | null>(null);
  useEffect(() => {
    if (!focusDayId) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key === "Escape" && !(t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA"))) setFocusDayId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [focusDayId]);
  // A block dragged over the map: the panel tints, and the drop takes the
  // card off its day (the Map tab's unschedule, so a saved pin remains).
  const [overMap, setOverMap] = useState(false);
  // The header's "…" menu, by day id.
  const [headerMenu, setHeaderMenu] = useState<string | null>(null);
  // Day names (25 Sep 2026): the name you typed (`days.theme`). Rename from
  // the "…" menu. Since 6 Oct 2026 (designer audit) the automatic name
  // (`autoDayTitle`) is NOT printed in the header — it only repeated a card
  // already in the column ("Piazza San Michele" over Piazza San Michele). It
  // stays as the rename box's placeholder. Only this header changed: the
  // phone's day, the shared page and the rest still read their own rules.
  const [renamingDay, setRenamingDay] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState("");
  const commitRename = useCallback(async () => {
    const id = renamingDay; if (!id) return;
    setRenamingDay(null);
    const theme = nameDraft.trim() || null;
    const day = daysRef.current.find((d) => d.id === id); if (!day || (day.theme ?? null) === theme) return;
    const before = day.theme ?? null;
    setDays((prev) => prev.map((d) => (d.id === id ? { ...d, theme } : d)));
    const { error } = await queuedUpdate("days", { id }, { theme });
    if (error) { setDays((prev) => prev.map((d) => (d.id === id ? { ...d, theme: before } : d))); toast({ message: "Couldn't rename it. Try again." }); }
  }, [renamingDay, nameDraft, toast]);
  useEffect(() => {
    if (!headerMenu) return;
    const off = () => setHeaderMenu(null);
    window.addEventListener("pointerdown", off);
    return () => window.removeEventListener("pointerdown", off);
  }, [headerMenu]);
  // The seam drags (25 Sep 2026): the map is as wide as you left it, between
  // MAP_MIN and whatever leaves the week its column floor. Remembered per
  // browser; 440px until you touch it.
  const [mapWidth, setMapWidth] = useState(Math.max(MAP_MIN, defaultMapWidth));
  const [seamHot, setSeamHot] = useState(false);
  const frameRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!rememberMapWidth) return;
    try { const v = Number(localStorage.getItem(MAP_WIDTH_KEY)); if (v >= MAP_MIN) setMapWidth(v); } catch { /* private mode */ }
  }, [rememberMapWidth]);
  const onSeamPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    setSeamHot(true);
    const frame = frameRef.current;
    const move = (ev: PointerEvent) => {
      if (!frame) return;
      const r = frame.getBoundingClientRect();
      const maxW = Math.max(MAP_MIN, r.width - (HOURS_W + nDays * COL_FLOOR));
      setMapWidth(Math.round(Math.min(maxW, Math.max(MAP_MIN, r.right - ev.clientX))));
    };
    const up = () => {
      setSeamHot(false);
      setMapWidth((w) => { if (rememberMapWidth) { try { localStorage.setItem(MAP_WIDTH_KEY, String(w)); } catch { /* ignore */ } } return w; });
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
  };
  const mapPanelRef = useRef<HTMLDivElement | null>(null);
  const supabase = useMemo(() => createClient(), []);
  const [selectedCard, setSelectedCard] = useState<Card | null>(null);
  useGuidanceScreen({ trip, cards: tripCards, view: "week", readOnly: false, openedId: selectedCard?.id });
  useWalkthrough("week", { ready: tripCards.some((c) => c.day_id) && !selectedCard, used: false });
  const [hover, setHover] = useState<{ day: number; min: number | null } | null>(null);
  // The hover slot (6 Oct 2026, Brennan): a faint dashed hour exactly where a
  // click would make a block. Mouse and trackpad only (a phone or tablet has
  // no hover); one {dayIdx, min}, written only when the snapped half hour
  // changes, so a mousemove that stays in the same slot renders nothing.
  const [slot, setSlot] = useState<{ dayIdx: number; min: number } | null>(null);
  const [canHover, setCanHover] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(hover: hover) and (pointer: fine)");
    const on = () => setCanHover(mq.matches);
    on();
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const colsRef = useRef<HTMLDivElement | null>(null);
  const laneRef = useRef<HTMLDivElement | null>(null);
  // The whole day on one screen (18 Nov 2026): hours sized to the room left
  // under the day headers in the week's scroller (lib/week/layout fitPxPerHour).
  // Re-measured when the window, the headers (untimed cards) or the entry line change.
  const [pph, setPph] = useState(PX_PER_HOUR);
  useEffect(() => {
    const el = gridRef.current, cols = colsRef.current;
    if (!el || !cols || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      if (!el.clientHeight) return; // not laid out (hidden behind the wide map, or jsdom)
      const above = cols.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop;
      setPph(Math.max(minPxPerHour, fitPxPerHour(el.clientHeight - above - 2)));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    if (laneRef.current) ro.observe(laneRef.current);
    return () => ro.disconnect();
  }, []);
  const dragRef = useRef<Drag | null>(null);
  // While a drag is in flight the block follows the pointer through a live
  // override; the real times are written once on drop.
  const [ghost, setGhost] = useState<{ id: string; day: number; min: number | null; endMin: number | null } | null>(null);
  // The thing in hand (Brennan, 25 Sep 2026: "you need the outline of an
  // object to know you're dragging something"): a chip with the name rides
  // with the pointer whenever a drag is outside the grid — a pin on its way
  // to the week, a block on its way to the map.
  const [dragChip, setDragChip] = useState<{ x: number; y: number; title: string } | null>(null);

  // Seven days at a time (Brennan, 25 Sep 2026: "you're never scrolling,
  // you're just picking the week"). Longer journeys page with the arrows in
  // the cell above the hours; a 7-day journey shows no arrows at all.
  // Past seven days a screen runs Monday to Sunday (lib/week/pages).
  const starts = useMemo(() => weekStarts(days.map((d) => d.date)), [days]);
  const startsRef = useRef(starts); startsRef.current = starts;
  const [weekIdx, setWeekIdx] = useState(0);
  const page = Math.min(weekIdx, starts.length - 1);
  const weekStart = starts[page];
  const shown = useMemo(() => days.slice(weekStart, starts[page + 1] ?? days.length), [days, starts, page, weekStart]);
  const shownRef = useRef(shown); shownRef.current = shown;
  // Where the journey goes, from its places: a new country re-runs the entry check.
  const weekCountries = useMemo(() => tripCountries(trip.destination, days.flatMap((d) => d.cards.map((c) => c.place?.address))), [trip.destination, days]);
  // A row in Bookings opens its booking's card here (lib/booking/openCard).
  useEffect(() => onOpenCard((id) => {
    const card = daysRef.current.flatMap((d) => d.cards).find((c) => c.id === id);
    if (card) setSelectedCard(card);
    return !!card;
  }), []);
  // ?day=<id> opens the week on that day, in place (27 Sep 2026): the day
  // page sends a computer here rather than showing the old agenda.
  useEffect(() => {
    const id = searchParams.get("day"); if (!id) return;
    const i = daysRef.current.findIndex((d) => d.id === id); if (i < 0) return;
    setWeekIdx(pageOf(startsRef.current, i));
    setFocusDayId(id);
    // A booking's own card, asked for from another screen (lib/booking/openCard).
    const card = daysRef.current[i].cards.find((c) => c.id === searchParams.get("card"));
    if (card) setSelectedCard(card);
  }, [searchParams]);
  const weeks = starts.length;
  const nDays = shown.length;
  const focusIdx = focusDayId ? shown.findIndex((d) => d.id === focusDayId) : -1;
  const minWidth = weekMinWidth(HOURS_W, nDays, COL_MIN, focusIdx);
  // The day the map fits and fades to: the focused one, else a drop's tint.
  const mapDayId = focusIdx >= 0 ? focusDayId : activeDayId;

  // A sideways trackpad swipe or the ← → keys turn the week too (10 Dec 2026):
  // the arrows above the hours are easy to miss, and nothing new is drawn
  // (lib/week/swipe). Only on journeys of more than one screen.
  const pageRef = useRef(page); pageRef.current = page;
  const weeksRef = useRef(starts.length); weeksRef.current = starts.length;
  const goWeek = useCallback((step: number) => {
    const next = turnPage(pageRef.current, step, weeksRef.current);
    if (next === pageRef.current) return;
    setFocusDayId(null); setWeekIdx(next);
  }, []);
  useEffect(() => {
    const el = gridRef.current;
    if (!el || starts.length < 2) return;
    let s = swipeStart;
    const onWheel = (e: WheelEvent) => {
      if (dragRef.current) return;
      const out = wheelPage(s, {
        dx: e.deltaX, dy: e.deltaY, t: e.timeStamp,
        canScrollLeft: el.scrollLeft > 1,
        canScrollRight: el.scrollLeft + el.clientWidth < el.scrollWidth - 1,
      });
      s = out.state;
      if (out.consume) e.preventDefault();
      if (out.step) goWeek(out.step);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [starts.length, goWeek]);
  // A card, a menu or a name being typed has the keys; the week does not turn under it.
  const overlayOpenRef = useRef(false);
  overlayOpenRef.current = !!(selectedCard || hourMenu || draftBlock || travelAt || renamingDay || legMenu || bulkMove);
  useEffect(() => {
    if (starts.length < 2) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const t = e.target as HTMLElement | null;
      const busy = overlayOpenRef.current
        || !!(t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable || t.closest?.(".mapboxgl-map")))
        // A dialog on screen. The page always carries hidden ones (the phone's
        // install banner, Featurebase's iframes), which must not count.
        || Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"], [aria-modal="true"]')).some((d) => d.tagName !== "IFRAME" && d.getClientRects().length > 0);
      const step = arrowKeyPage({ key: e.key, alt: e.altKey, ctrl: e.ctrlKey, meta: e.metaKey, shift: e.shiftKey, busy });
      if (!step) return;
      e.preventDefault(); goWeek(step);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [starts.length, goWeek]);

  // ── local state helpers ────────────────────────────────────────
  const patchCard = useCallback((id: string, patch: Partial<Card>, toDayId?: string) => {
    setDays((prev) => {
      let moving: Card | null = null;
      const stripped = prev.map((d) => {
        const c = d.cards.find((x) => x.id === id);
        if (c) moving = { ...c, ...patch };
        return { ...d, cards: d.cards.filter((x) => x.id !== id) };
      });
      if (!moving) return prev;
      const target = toDayId ?? (moving as Card).day_id;
      return stripped.map((d) => (d.id === target ? { ...d, cards: [...d.cards, moving as Card] } : d));
    });
    setSelectedCard((prev) => (prev?.id === id ? { ...prev, ...patch } : prev));
  }, []);

  // ── writes ─────────────────────────────────────────────────────
  const write = useCallback(async (card: Card, next: { day_id: string; start_time: string | null; end_time: string | null }, message: string) => {
    const before = { day_id: card.day_id, start_time: card.start_time, end_time: card.end_time };
    patchCard(card.id, next, next.day_id);
    const { error } = await queuedUpdate("cards", { id: card.id }, next);
    if (error) { patchCard(card.id, before, before.day_id); toast({ message: "Couldn't move it. Try again." }); return; }
    toast({
      message,
      undo: async () => {
        patchCard(card.id, before, before.day_id);
        const r = await queuedUpdate("cards", { id: card.id }, before);
        if (r.error) toast({ message: "Couldn't undo. Try again." });
      },
    });
  }, [patchCard, toast]);

  // ── geometry of the pointer ────────────────────────────────────
  // The column container is display:contents (no box), so each day column is
  // measured on its own: with a day in focus they are no longer equal widths.
  function dayAtX(clientX: number): number | null {
    const cols = colsRef.current; if (!cols) return null;
    const dayCols = cols.querySelectorAll<HTMLElement>("[data-daycol]");
    for (let i = 0; i < dayCols.length; i++) {
      const r = dayCols[i].getBoundingClientRect();
      if (clientX >= r.left && clientX <= r.right) return i;
    }
    return null;
  }
  function minAtY(clientY: number): number | null {
    const g = colsRef.current; if (!g) return null;
    const r = g.getBoundingClientRect();
    if (clientY < r.top || clientY > r.bottom) return null;
    return minutesAtY(clientY - r.top, pph);
  }
  function overMapPanel(x: number, y: number): boolean {
    const p = mapPanelRef.current; if (!p) return false;
    const r = p.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  }
  function overLane(clientY: number): boolean {
    const l = laneRef.current; if (!l) return false;
    const r = l.getBoundingClientRect();
    return clientY >= r.top && clientY <= r.bottom;
  }

  // ── drag: move ─────────────────────────────────────────────────
  const onBlockPointerDown = (e: React.PointerEvent, card: Card, fromDay: string) => {
    if (e.button !== 0) return;
    // Read only: a block is something to open, never to move.
    if (readOnly) { e.preventDefault(); setSelectedCard(card); return; }
    if (e.shiftKey || e.ctrlKey || e.metaKey) {
      e.preventDefault();
      setPickedBlocks((prev) => { const next = new Set(prev); if (next.has(card.id)) next.delete(card.id); else next.add(card.id); return next; });
      return;
    }
    const el = e.currentTarget as HTMLElement;
    dragRef.current = { kind: "move", card, fromDay, x0: e.clientX, y0: e.clientY, offY: e.clientY - el.getBoundingClientRect().top, moved: false };
    e.preventDefault();
  };
  const [selectionEpoch, setSelectionEpoch] = useState(0);
  const onClusterDragStart = useCallback((picked: Card[]) => {
    dragRef.current = { kind: "fromMapMany", cards: picked, x0: NaN, y0: NaN, moved: false };
  }, []);
  const onPinDragStart = useCallback((card: Card) => {
    // Position is read from the first pointermove (the map's event is not a React one).
    dragRef.current = { kind: "fromMap", card, x0: NaN, y0: NaN, offY: 0, moved: false };
  }, []);
  const onStartHandlePointerDown = (e: React.PointerEvent, card: Card) => {
    if (e.button !== 0) return;
    e.stopPropagation(); e.preventDefault();
    dragRef.current = { kind: "resizeStart", card, y0: e.clientY, moved: false };
  };
  const onHandlePointerDown = (e: React.PointerEvent, card: Card) => {
    if (e.button !== 0) return;
    e.stopPropagation(); e.preventDefault();
    const t = cardTimes(card);
    const s = t.start ? toMin(t.start) : HOUR_START * 60;
    dragRef.current = { kind: "resize", card, y0: e.clientY, end0: t.end ? toMin(t.end) : s + NO_END_MIN, moved: false };
  };

  useEffect(() => {
    function onMove(e: PointerEvent) {
      const d = dragRef.current; if (!d) return;
      if ((d.kind === "fromMap" || d.kind === "fromMapMany") && Number.isNaN(d.x0)) { d.x0 = e.clientX; d.y0 = e.clientY; return; }
      if (!d.moved) {
        const dist = d.kind === "move" || d.kind === "fromMap" || d.kind === "fromMapMany" ? Math.abs(e.clientX - d.x0) + Math.abs(e.clientY - d.y0) : Math.abs(e.clientY - d.y0);
        if (dist < 4) return;
        d.moved = true;
      }
      if (d.kind === "fromMapMany") {
        const day = dayAtX(e.clientX);
        const onGrid = day !== null && (overLane(e.clientY) || minAtY(e.clientY) !== null);
        setHover(onGrid ? { day: day as number, min: 0 } : null);
        setDragChip({ x: e.clientX, y: e.clientY, title: `${d.cards.length} places` });
        return;
      }
      if (d.kind === "move" || d.kind === "fromMap") {
        const t = cardTimes(d.card);
        const dur = t.start && t.end ? toMin(t.end) - toMin(t.start) : null;
        if (d.kind === "move" && overMapPanel(e.clientX, e.clientY)) {
          setOverMap(true); setGhost(null); setHover(null);
          setDragChip({ x: e.clientX, y: e.clientY, title: cardTitle(d.card) });
          return;
        }
        setOverMap(false);
        const onGrid = dayAtX(e.clientX) !== null && (overLane(e.clientY) || minAtY(e.clientY) !== null);
        setDragChip(d.kind === "fromMap" && !onGrid ? { x: e.clientX, y: e.clientY, title: cardTitle(d.card) } : null);
        if (overLane(e.clientY)) {
          const day = dayAtX(e.clientX);
          setGhost(day === null ? null : { id: d.card.id, day, min: null, endMin: null });
          setHover(day === null ? null : { day, min: null });
          return;
        }
        const day = dayAtX(e.clientX); const min = minAtY(e.clientY - d.offY);
        if (day === null || min === null) { setGhost(null); setHover(null); return; }
        setGhost({ id: d.card.id, day, min, endMin: dur !== null ? min + dur : null });
        setHover({ day, min });
      } else if (d.kind === "resizeStart") {
        const g = colsRef.current; if (!g) return;
        const r = g.getBoundingClientRect();
        const t = cardTimes(d.card);
        const end = t.end ? toMin(t.end) : null;
        const min = toMin(resizedStart({ id: d.card.id, startMin: toMin(t.start ?? "07:00:00"), endMin: end }, minutesAtY(e.clientY - r.top, pph)));
        const dayIdx = shownRef.current.findIndex((x) => x.id === d.card.day_id);
        setGhost({ id: d.card.id, day: dayIdx, min, endMin: end });
      } else {
        const g = colsRef.current; if (!g) return;
        const r = g.getBoundingClientRect();
        const endMin = Math.max(toMin(cardTimes(d.card).start ?? "07:00:00") + 30, minutesAtY(e.clientY - r.top, pph));
        const dayIdx = shownRef.current.findIndex((x) => x.id === d.card.day_id);
        setGhost({ id: d.card.id, day: dayIdx, min: toMin(cardTimes(d.card).start ?? "07:00:00"), endMin });
      }
    }
    function onUp(e: PointerEvent) {
      const d = dragRef.current; dragRef.current = null;
      const g = ghost; setGhost(null); setHover(null); setDragChip(null);
      const wasOverMap = overMap; setOverMap(false);
      if (!d) return;
      if (d.moved) { justDraggedRef.current = true; window.setTimeout(() => { justDraggedRef.current = false; }, 0); }
      if (!d.moved) { if (d.kind === "move") setSelectedCard(d.card); return; }
      const dayList = shownRef.current;
      if (d.kind === "move" && wasOverMap && overMapPanel(e.clientX, e.clientY)) {
        void takeOffDay(d.card);
        return;
      }
      if (d.kind === "fromMap") {
        if (!g) return;
        const target = dayList[g.day];
        void putFromMap(d.card, target, g.min);
        return;
      }
      if (d.kind === "fromMapMany") {
        const day = dayAtX(e.clientX);
        const onGrid = day !== null && (overLane(e.clientY) || minAtY(e.clientY) !== null);
        if (!onGrid) return;
        setSelectionEpoch((n) => n + 1);
        void putMany(d.cards, dayList[day as number]);
        return;
      }
      if (d.kind === "move" && g) {
        // An event on set days stays on them (lib/plan/eventDays).
        const { day: target, moved } = eventTarget(d.card, dayList[g.day]);
        if (moved && target.id === d.card.day_id) { toast({ message: onlyOn(d.card, target.date) }); return; }
        if (g.min === null) {
          if (d.card.start_time === null && d.card.day_id === target.id) return;
          void write(d.card, { day_id: target.id, start_time: null, end_time: null }, `Put on ${toastDay(target.date, daysRef.current)}, anytime`);
          return;
        }
        const t = cardTimes(d.card);
        // Out of Anytime (no times yet): as long as that kind of place takes,
        // the same as a pin dropped from the map (lib/week/arrange durationFor).
        const fromAnytime = !t.start && !t.end;
        const block: Block = { id: d.card.id, startMin: t.start ? toMin(t.start) : g.min, endMin: t.end ? toMin(t.end) : fromAnytime ? g.min + durationFor(d.card.place?.type ?? "activity", d.card.place?.sub_type ?? null, g.min, placeShare(d.card.place), isMuseum(d.card.place)) : null };
        const times = movedTimes(block, g.min);
        if (target.id === d.card.day_id && times.start === d.card.start_time) return;
        void write(d.card, { day_id: target.id, start_time: times.start, end_time: times.end }, moved ? onlyOn(d.card, target.date) : `Moved to ${toastDay(target.date, daysRef.current)} ${fmt12(toMin(times.start))}`);
      } else if (d.kind === "resizeStart" && g && g.min !== null) {
        const start = toTime(g.min);
        if (start === d.card.start_time) return;
        void write(d.card, { day_id: d.card.day_id, start_time: start, end_time: d.card.end_time }, `${cardTitle(d.card)} now starts ${fmt12(g.min)}`);
      } else if (d.kind === "resize" && g && g.endMin !== null) {
        const t = cardTimes(d.card);
        const block: Block = { id: d.card.id, startMin: toMin(t.start ?? "07:00:00"), endMin: t.end ? toMin(t.end) : null };
        const end = resizedEnd(block, g.endMin);
        if (end === d.card.end_time) return;
        void write(d.card, { day_id: d.card.day_id, start_time: d.card.start_time, end_time: end }, `${cardTitle(d.card)} now ends ${fmt12(toMin(end))}`);
      }
    }
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => { window.removeEventListener("pointermove", onMove); window.removeEventListener("pointerup", onUp); };
    // dayAtX/minAtY/overLane read refs and nDays; nDays only changes with days, which re-runs via ghost writes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ghost, write, nDays, overMap, pph]);

  // ── events on set days ─────────────────────────────────────────
  // Brennan, 1 Oct 2026: the Bravio delle Botti is on one Sunday; dropping it
  // on Thursday must not plan it for Thursday. Its own day (the nearest, when
  // it runs on several) takes it, and the toast says why.
  const eventTarget = (card: Card, target: DayWithCards) => dayForCard(card, daysRef.current, target);
  const onlyOn = (card: Card, date: string) => onlyOnLine(cardTitle(card), date, dayForCard(card, daysRef.current, daysRef.current.find((x) => x.date === date) ?? daysRef.current[0]).dates);

  // ── the map drops ──────────────────────────────────────────────
  // Pin → week: a new scheduled card at the drop time, as long as that kind
  // of place takes (lib/week/arrange durationFor: dinner two hours, coffee
  // half an hour), or no time in the Anytime lane; the saved pin stays, as on
  // the Map tab. Undo deletes the new card.
  const putFromMap = useCallback(async (card: Card, dropped: DayWithCards, min: number | null) => {
    if (!card.place_id) return;
    // An event on set days goes to its own day (lib/plan/eventDays).
    const { day: target, moved } = eventTarget(card, dropped);
    const startTime = min === null ? null : toTime(min);
    const endTime = min === null ? null : toTime(Math.min(min + durationFor(card.place?.type ?? "activity", card.place?.sub_type ?? null, min, placeShare(card.place), isMuseum(card.place)), HOUR_END * 60 + 45));
    const created = await scheduleCardOnDay(supabase, { tripId: trip.id, dayId: target.id, placeId: card.place_id, place: card.place, startTime, endTime, details: card.details, sourceUrl: card.source_url });
    if (!created) { toast({ message: "Couldn't put it on that day. Try again." }); return; }
    setDays((prev) => prev.map((d) => (d.id === target.id ? { ...d, cards: [...d.cards, created] } : d)));
    toast({
      message: moved ? onlyOn(card, target.date) : min === null ? `Put on ${toastDay(target.date, daysRef.current)}, anytime` : `Put on ${toastDay(target.date, daysRef.current)} ${fmt12(min)}`,
      undo: async () => {
        const { error } = await queuedDelete("cards", { id: created.id });
        if (error) { toast({ message: "Couldn't undo. Try again." }); return; }
        setDays((prev) => prev.map((d) => ({ ...d, cards: d.cards.filter((c) => c.id !== created.id) })));
      },
    });
  }, [supabase, trip.id, toast]);
  // Week → map: the Map tab's unschedule (deletes the scheduled card, makes a
  // saved one if the place had none). Undo reverses both.
  const takeOffDay = useCallback(async (card: Card) => {
    const { ok, created } = await unscheduleCard(supabase, card);
    if (!ok) { toast({ message: "Couldn't take it off the day. Try again." }); return; }
    setDays((prev) => prev.map((d) => ({ ...d, cards: d.cards.filter((c) => c.id !== card.id) })));
    if (created) setSaved((prev) => [...prev, created]);
    const day = daysRef.current.find((d) => d.id === card.day_id);
    toast({
      message: day ? takenOffDayToast(day.date, spansMonths(daysRef.current.map((x) => x.date))) : "Taken off the day · still on your map",
      undo: async () => {
        const { error } = await queuedInsert("cards", {
          id: card.id, day_id: card.day_id, trip_id: card.trip_id,
          start_time: card.start_time, end_time: card.end_time,
          position: card.position, status: card.status, source_url: card.source_url,
          details: card.details, ai_generated: card.ai_generated,
          confirmed: card.confirmed, place_id: card.place_id,
        });
        if (error) { toast({ message: "Couldn't undo. Try again." }); return; }
        setDays((prev) => prev.map((d) => (d.id === card.day_id && !d.cards.some((c) => c.id === card.id) ? { ...d, cards: [...d.cards, card] } : d)));
        if (created) { await queuedDelete("cards", { id: created.id }); setSaved((prev) => prev.filter((c) => c.id !== created.id)); }
      },
    });
  }, [supabase, toast]);

  // ── sheet callbacks ────────────────────────────────────────────
  // A change to "Recommended by" shows on the place's other cards too (lib/recommendedBy).
  const shareName = useCallback((updated: Card) => {
    setSaved((prev) => shareRecommendedBy(prev, updated));
    setDays((prev) => { const next = prev.map((d) => { const cards = shareRecommendedBy(d.cards, updated); return cards === d.cards ? d : { ...d, cards }; }); return next.some((d, i) => d !== prev[i]) ? next : prev; });
  }, []);
  const handleCardUpdate = useCallback((updated: Card) => {
    patchCard(updated.id, updated, updated.day_id);
    shareName(updated);
  }, [patchCard, shareName]);
  const handleCardDelete = useCallback((cardId: string) => {
    const gone = daysRef.current.flatMap((d) => d.cards).find((c) => c.id === cardId);
    setDays((prev) => prev.map((d) => ({ ...d, cards: d.cards.filter((c) => c.id !== cardId) })));
    setSelectedCard((prev) => (prev?.id === cardId ? null : prev));
    if (!gone) return;
    toast({
      // Names what went, so Undo feels safe (6 Oct 2026, delight audit).
      message: `Deleted ${cardTitle(gone)}`,
      undo: async () => {
        const { error } = await queuedInsert("cards", {
          id: gone.id, day_id: gone.day_id, trip_id: gone.trip_id,
          start_time: gone.start_time, end_time: gone.end_time,
          position: gone.position, status: gone.status, source_url: gone.source_url,
          details: gone.details, ai_generated: gone.ai_generated,
          confirmed: gone.confirmed, place_id: gone.place_id,
        });
        if (error) { toast({ message: "Couldn't bring it back. Try again." }); return; }
        setDays((prev) => prev.map((d) => (d.id === gone.day_id && !d.cards.some((c) => c.id === gone.id) ? { ...d, cards: [...d.cards, gone] } : d)));
      },
    });
  }, [toast]);
  const handleCardCopied = useCallback((card: Card) => {
    setDays((prev) => prev.map((d) => (d.id === card.day_id ? { ...d, cards: [...d.cards, card] } : d)));
  }, []);

  // ── arranging (lib/week/arrange) ───────────────────────────────
  // First or last day of the journey, for the planner's hinges (lib/week/dayPlan).
  const edgeOf = (id: string) => { const all = daysRef.current; return { first: all[0]?.id === id, last: all[all.length - 1]?.id === id }; };
  const tintDay = (id: string) => { setActiveDayId(id); window.setTimeout(() => setActiveDayId((cur) => (cur === id ? null : cur)), 2500); };

  // Door 1: several pins → a day. New scheduled cards at arranged times; the
  // saved pins stay. Undo deletes the new cards.
  const putMany = useCallback(async (dropped: Card[], day: Day) => {
    const target = daysRef.current.find((d) => d.id === day.id); if (!target) return;
    // Events on other days go to their own (lib/plan/eventDays); the rest are planned here.
    const onOtherDays = dropped.filter((c) => eventTarget(c, target).moved);
    for (const c of onOtherDays) void putFromMap(c, target, null);
    const picked = dropped.filter((c) => !onOtherDays.includes(c));
    if (!picked.length) return;
    // A place already on that day is not added again (the tray and the drag
    // both write; a second go must not double the day — 25 Sep 2026).
    // Shared with the phone (lib/week/dayPlan): skips places already on this
    // day or planned on another, and a flight home closes the last day.
    const all = daysRef.current;
    const fallback = stayAnchor(all.map((d) => d.id), all.flatMap((d) => d.cards), day.id)
      ?? (trip.destination_lat != null && trip.destination_lng != null ? { lat: trip.destination_lat, lng: trip.destination_lng } : null);
    const { toAdd: withPlace, times, skipped, elsewhere, unplaced } = planBatch(picked, target.cards, fallback, {
      plannedElsewhere: plannedOtherDays(all.flatMap((d) => d.cards), day.id),
      edge: edgeOf(day.id),
    });
    if (withPlace.length === 0) { toast({ message: elsewhere ? `Already planned: ${elsewhere} on other days${skipped ? `, ${skipped} on ${toastDay(target.date, daysRef.current)}` : ""}.` : `Already on ${toastDay(target.date, daysRef.current)}.` }); return; }
    const created: Card[] = [];
    for (const c of withPlace) {
      const t = times.get(c.id);
      const made = await scheduleCardOnDay(supabase, { tripId: trip.id, dayId: day.id, placeId: c.place_id, place: c.place, startTime: t ? t.start : null, endTime: t ? t.end : null, details: c.details, sourceUrl: c.source_url });
      if (made) created.push(made);
    }
    if (created.length === 0) { toast({ message: "Couldn't put them on that day. Try again." }); return; }
    setDays((prev) => prev.map((d) => (d.id === day.id ? { ...d, cards: [...d.cards, ...created] } : d)));
    setMapWide(false); tintDay(day.id);
    const n = created.length;
    toast({
      duration: 12000,
      message: [
        unplaced.length ? `${n} on ${toastDay(target.date, daysRef.current)}; ${unplaced.length} didn't fit, left anytime` : `${n} ${n === 1 ? "place" : "places"} on ${toastDay(target.date, daysRef.current)}, in walking order`,
        skipped ? `${skipped} already there` : "",
        elsewhere ? `${elsewhere} already on other days` : "",
      ].filter(Boolean).join(" · "),
      undo: async () => {
        for (const c of created) await queuedDelete("cards", { id: c.id });
        const ids = new Set(created.map((c) => c.id));
        setDays((prev) => prev.map((d) => ({ ...d, cards: d.cards.filter((c) => !ids.has(c.id)) })));
      },
    });
  }, [supabase, trip.id, trip.destination_lat, trip.destination_lng, toast]); // eslint-disable-line react-hooks/exhaustive-deps

  // Door 2: a day's timeless blocks get times around the timed ones.
  // One planner for the week, the day page and the phone (lib/week/dayPlan):
  // the week used to call the engine itself and missed what the planner knows
  // (ports, all aboard, the first and last day's hinges; 27 Sep 2026).
  const planFallback = trip.destination_lat != null && trip.destination_lng != null ? { lat: trip.destination_lat, lng: trip.destination_lng } : null;
  // That night's stay first, then the journey's centre (lib/week/dayPlan stayAnchor).
  const fallbackFor = (dayId: string) => {
    const all = daysRef.current;
    return stayAnchor(all.map((d) => d.id), all.flatMap((d) => d.cards), dayId) ?? planFallback;
  };
  const applyPlan = useCallback(async (dayId: string, list: { id: string; start_time: string | null; end_time: string | null }[]) => {
    for (const u of list) {
      const next = { start_time: u.start_time, end_time: u.end_time };
      patchCard(u.id, next, dayId);
      await queuedUpdate("cards", { id: u.id }, next);
    }
  }, [patchCard]);
  const arrangeThisDay = useCallback(async (dayId: string) => {
    const day = daysRef.current.find((d) => d.id === dayId); if (!day) return;
    if (!day.cards.some((c) => !cardTimes(c).start)) { toast({ message: "Everything on this day already has a time." }); return; }
    const { updates, before, unplaced } = planExisting(day.cards, "rest", fallbackFor(dayId), edgeOf(dayId));
    if (updates.length === 0) { toast({ message: "No room left on this day." }); return; }
    await applyPlan(dayId, updates);
    tintDay(dayId);
    toast({
      message: givenTimesLine(updates.length, unplaced.length), // not "Tue arranged" (7 Oct 2026, re-audit)
      undo: () => applyPlan(dayId, before),
    });
  }, [applyPlan, toast]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── plan first ─────────────────────────────────────────────────
  const onColumnClick = (e: React.MouseEvent<HTMLDivElement>, dayId: string, dayIdx: number) => {
    if (justDraggedRef.current || readOnly) return;
    const t = e.target as HTMLElement;
    if (t !== e.currentTarget && !t.dataset.hourline) return;   // a block, not the empty hour
    const min = minAtY(e.clientY); if (min === null) return;
    setHourMenu({ dayId, dayIdx, min });
  };
  // The menu's answer. A type makes a blank card of that kind at that hour and
  // opens the card he already has; Travel opens Add travel; Note is the old box.
  const pickHour = async (k: HourMenuPick) => {
    const at = hourMenu; setHourMenu(null);
    if (!at) return;
    if (k === "note") { setDraftText(""); setDraftBlock(at); return; }
    if (k === "travel") { setTravelAt({ dayId: at.dayId, min: at.min }); return; }
    const created = await scheduleCardOnDay(supabase, { tripId: trip.id, dayId: at.dayId, placeId: null, place: null, details: { kind: k } as Card["details"], startTime: toTime(at.min), endTime: toTime(newBlockEnd(at.min)) });
    if (!created) { toast({ message: "Couldn't add it. Try again." }); return; }
    freshRef.current.add(created.id);
    setDays((prev) => prev.map((x) => (x.id === at.dayId ? { ...x, cards: [...x.cards, created] } : x)));
    setSelectedCard(created);
  };
  // Closing the card: one the menu made and nobody filled in goes, quietly.
  // A tick later, so a name committed by the same click has reached the board.
  const closeSelected = () => {
    const id = selectedCard?.id; setSelectedCard(null);
    if (!id || !freshRef.current.delete(id)) return;
    setTimeout(() => {
      const c = daysRef.current.flatMap((d) => d.cards).find((x) => x.id === id);
      if (!c || !isBlankTyped(c)) return;
      setDays((prev) => prev.map((d) => ({ ...d, cards: d.cards.filter((x) => x.id !== id) })));
      void queuedDelete("cards", { id });
    }, 0);
  };
  // Same target test and same snapped minute as onColumnClick, so the slot is
  // where the click lands. Over a block, mid-drag, or on a folded day: none.
  const onColumnMove = (e: React.MouseEvent<HTMLDivElement>, dayIdx: number) => {
    const t = e.target as HTMLElement;
    const onEmpty = t === e.currentTarget || !!t.dataset.hourline;
    const min = canHover && !readOnly && onEmpty && !dragRef.current && !collapsed(dayIdx) ? minAtY(e.clientY) : null;
    setSlot((s) => (min === null ? null : s && s.dayIdx === dayIdx && s.min === min ? s : { dayIdx, min }));
  };
  // A pick from the box's list (6 Oct 2026, taps audit) makes the block
  // already linked to that place, as LinkPlaceSheet would: place_id set, so
  // the pin, address and hours show. A Google row is saved first; if that
  // fails the name still lands, as a plain note, so nothing typed is lost.
  const commitDraft = useCallback(async (pick?: HourPick) => {
    const d = draftBlock; const title = pick ? hourPickName(pick) : draftText.trim();
    setDraftBlock(null);
    if (!d || !title) return;
    let place: Place | null = null;
    if (pick?.kind === "saved") place = pick.place;
    else if (pick?.kind === "google") place = await importPrediction(pick.prediction);
    const created = await scheduleCardOnDay(supabase, { tripId: trip.id, dayId: d.dayId, placeId: place?.id ?? null, place, details: place ? {} : { title }, startTime: toTime(d.min), endTime: toTime(newBlockEnd(d.min)) });
    if (!created) { toast({ message: "Couldn't add it. Try again." }); return; }
    setDays((prev) => prev.map((x) => (x.id === d.dayId ? { ...x, cards: [...x.cards, created] } : x)));
    toast({
      message: place ? `${place.title} at ${fmt12(d.min)}` : `"${title}" at ${fmt12(d.min)}. Open it to link a place.`,
      undo: async () => {
        const { error } = await queuedDelete("cards", { id: created.id });
        if (error) { toast({ message: "Couldn't undo. Try again." }); return; }
        setDays((prev) => prev.map((x) => ({ ...x, cards: x.cards.filter((c) => c.id !== created.id) })));
      },
    });
  }, [draftBlock, draftText, supabase, trip.id, toast]);

  // Door 3: the whole day re-sequenced and re-timed; confirmed bookings stay
  // as fixed points. Undo puts every time back.
  const rearrangeEverything = useCallback(async (dayId: string) => {
    const day = daysRef.current.find((d) => d.id === dayId); if (!day) return;
    const { updates, before, unplaced } = planExisting(day.cards, "all", fallbackFor(dayId), edgeOf(dayId));
    if (updates.length === 0) { toast({ message: "Everything on this day is confirmed." }); return; }
    await applyPlan(dayId, updates);
    tintDay(dayId);
    toast({
      duration: 12000,
      message: givenTimesLine(updates.length, unplaced.length), // not "Tue arranged" (7 Oct 2026, re-audit)
      undo: () => applyPlan(dayId, before),
    });
  }, [applyPlan, toast]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── bulk actions on picked blocks ──────────────────────────────
  const pickedCards = useMemo(() => days.flatMap((d) => d.cards).filter((c) => pickedBlocks.has(c.id)), [days, pickedBlocks]);
  const bulkMoveTo = useCallback(async (day: Day) => {
    const cards = pickedCards; setPickedBlocks(new Set()); setBulkMove(false);
    const before = cards.map((c) => ({ id: c.id, day_id: c.day_id }));
    for (const c of cards) { patchCard(c.id, { day_id: day.id }, day.id); await queuedUpdate("cards", { id: c.id }, { day_id: day.id }); }
    toast({
      message: `${cards.length} moved to ${toastDay(day.date, daysRef.current)}`,
      undo: async () => { for (const b of before) { patchCard(b.id, { day_id: b.day_id }, b.day_id ?? undefined); await queuedUpdate("cards", { id: b.id }, { day_id: b.day_id }); } },
    });
  }, [pickedCards, patchCard, toast]);
  const bulkTakeOff = useCallback(async () => {
    const cards = pickedCards; setPickedBlocks(new Set());
    for (const c of cards) await takeOffDay(c);
  }, [pickedCards, takeOffDay]);
  const bulkDelete = useCallback(async () => {
    const cards = pickedCards; setPickedBlocks(new Set());
    const ids = new Set(cards.map((c) => c.id));
    setDays((prev) => prev.map((d) => ({ ...d, cards: d.cards.filter((c) => !ids.has(c.id)) })));
    for (const c of cards) await queuedDelete("cards", { id: c.id });
    toast({
      message: `${cards.length} deleted`,
      undo: async () => {
        for (const gone of cards) {
          const { error } = await queuedInsert("cards", {
            id: gone.id, day_id: gone.day_id, trip_id: gone.trip_id, start_time: gone.start_time, end_time: gone.end_time,
            position: gone.position, status: gone.status, source_url: gone.source_url, details: gone.details,
            ai_generated: gone.ai_generated, confirmed: gone.confirmed, place_id: gone.place_id,
          });
          if (!error) setDays((prev) => prev.map((d) => (d.id === gone.day_id && !d.cards.some((c) => c.id === gone.id) ? { ...d, cards: [...d.cards, gone] } : d)));
        }
      },
    });
  }, [pickedCards, toast]);

  // ── Plan my trip (28–29 Sep 2026) ───────────────────────────────
  // The plan lands as ordinary cards (no draft, nothing to confirm). Its Undo
  // is the sheet's "Journey planned · Undo", the same as the phone's (19 Dec
  // 2026: the week's own tray, with its count and Where to stay, went; Where to
  // stay is in the ⋯ menu). While it is there, Start here steps aside.
  const [recentPlan, setRecentPlan] = useState<Card[] | null>(null);
  // Find open on the map (WeekMap says so): Start here steps aside.
  const [findShowing, setFindShowing] = useState(false);
  useEffect(() => {
    const on = (e: Event) => setFindShowing(Boolean((e as CustomEvent<boolean>).detail));
    window.addEventListener("roam:find-open", on);
    return () => window.removeEventListener("roam:find-open", on);
  }, []);
  const draftCreated = useCallback((created: Card[]) => {
    setDays((prev) => prev.map((d) => {
      const mine = created.filter((c) => c.day_id === d.id);
      return mine.length ? { ...d, cards: [...d.cards, ...mine] } : d;
    }));
    const newlySaved = created.filter((c) => !c.day_id);
    if (newlySaved.length) setSaved((prev) => [...prev, ...newlySaved.filter((n) => !prev.some((p) => p.id === n.id))]);
    setRecentPlan(created);
  }, []);
  useEffect(() => {
    const onGone = (e: Event) => {
      const ids = new Set((e as CustomEvent<string[]>).detail);
      setDays((prev) => prev.map((d) => ({ ...d, cards: d.cards.filter((c) => !ids.has(c.id)) })));
      setSaved((prev) => prev.filter((c) => !ids.has(c.id)));
      setRecentPlan(null);
    };
    window.addEventListener("roam:draft-removed", onGone);
    return () => window.removeEventListener("roam:draft-removed", onGone);
  }, []);

  // ── the map's callbacks ────────────────────────────────────────
  // A pin's card is either on a day (patch it there) or in the saved pile.
  const mapCardUpdate = useCallback((updated: Card) => {
    if (updated.day_id) patchCard(updated.id, updated, updated.day_id);
    else setSaved((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    shareName(updated);
  }, [patchCard, shareName]);
  // "Put on a day" makes a new scheduled card; the saved one stays, as on the Map tab.
  const mapCardCreated = useCallback((created: Card) => {
    if (!created.day_id) { setSaved((prev) => [...prev, created]); return; }
    setDays((prev) => prev.map((d) => (d.id === created.day_id && !d.cards.some((c) => c.id === created.id) ? { ...d, cards: [...d.cards, created] } : d)));
    // Show where it went (27 Sep 2026): "Put on Mon 16 Aug" from the map left
    // the week on 1 July, and the camp was nowhere to be seen.
    const i = daysRef.current.findIndex((d) => d.id === created.day_id);
    if (i >= 0) { setWeekIdx(pageOf(startsRef.current, i)); tintDay(created.day_id); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const mapCardDelete = useCallback((cardId: string) => {
    const inSaved = saved.find((c) => c.id === cardId);
    if (!inSaved) { handleCardDelete(cardId); return; }
    setSaved((prev) => prev.filter((c) => c.id !== cardId));
    toast({
      message: "Removed from the map",
      undo: async () => {
        const { error } = await queuedInsert("cards", {
          id: inSaved.id, day_id: null, trip_id: inSaved.trip_id,
          start_time: null, end_time: null, position: inSaved.position,
          status: inSaved.status, source_url: inSaved.source_url, details: inSaved.details,
          ai_generated: inSaved.ai_generated, confirmed: inSaved.confirmed, place_id: inSaved.place_id,
        });
        if (error) { toast({ message: "Couldn't bring it back. Try again." }); return; }
        setSaved((prev) => (prev.some((c) => c.id === inSaved.id) ? prev : [...prev, inSaved]));
      },
    });
  }, [saved, handleCardDelete, toast]);
  const pinCards = useMemo(() => [...saved, ...days.flatMap((d) => d.cards)], [saved, days]);
  // Create my trip's home (19 Dec 2026): the first day in view the planner could still fill
  // (createDays). Over, by the browser's own date: none. With no such day the card sits on the
  // first day, for Upload a booking and Find places.
  const [tripEnded, setTripEnded] = useState(false);
  useEffect(() => { setTripEnded(!!trip.end_date && trip.end_date < new Date().toLocaleDateString("en-CA")); }, [trip.end_date]);
  const open = useMemo(() => createDays(days, days.flatMap((d) => d.cards), planKids(trip), tripCities(trip)), [days, trip]);
  const canCreate = open.length > 0 && !tripEnded;
  const weekHasStops = shown.some((d) => d.cards.some((c) => c.status === "in_itinerary" && (c.place?.type === "activity" || c.place?.type === "food")));
  const startDayId = (canCreate ? shown.find((d) => open.includes(d.id))?.id : undefined) ?? shown[0]?.id;

  // ── layout per day ─────────────────────────────────────────────
  // Time on a cruise ship, per day (lib/plan/cruiseDays): painted pale blue on the grid.
  const ship = useMemo(() => shipSpans(days, days.flatMap((d) => d.cards)), [days]);
  /** Where a stretch's "On board" / "At sea" label sits: on stretches of 2 h or more, down the blue to the
   *  first spot clear of the plans, or nowhere (5 Dec 2026, lib/week/labelSpot). */
  const shipLabelSpot = (a: number, z: number, plans: Rect[]): number | null => {
    const a2 = Math.max(a, HOUR_START * 60), z2 = Math.min(z, (HOUR_END + 1) * 60);
    if (z2 - a2 < 120) return null;
    return labelTop(bandSpots((a2 / 60 - HOUR_START) * pph, ((z2 - a2) / 60) * pph), plans);
  };
  // Leave home → the airport, and landing → home (19 Nov 2026, lib/flights/homeLegs): yours only, not a guest's.
  const myHome = useHome(!readOnly);
  // "In the air · lands Toronto 9:30 PM · home ~11:05 PM (Toronto time)": the flight home's label.
  const homeLanding = useCallback((card: Card, lands: string) => {
    const city = zoneCity(homeCode(myHome?.airport ?? null)) ?? "home";
    const drive = myHome ? savedDrive(card.details, myHome.key) : null;
    const plan = homePlan("returning", card.details, null, lands, drive);
    const home = plan && plan.role === "returning" && plan.home ? ` · home ~${formatTimeValue(plan.home)}` : "";
    return `In the air · lands ${city} ${formatTimeValue(lands)}${home} (${city} time)`;
  }, [myHome]);
  // The flight home stays on the trip's clock and says when it lands in Toronto (19 Nov 2026).
  const air = useMemo(() => flightBands(days, days.flatMap((d) => d.cards), HOUR_START, HOUR_END, { home: myHome?.airport ?? null }), [days, myHome]);
  // Connecting flights (19 Nov 2026): the layover hatched over the band, "1 h 25 layover · Frankfurt".
  const layovers = useMemo(() => layoverBands(days, days.flatMap((d) => d.cards), HOUR_START, HOUR_END), [days]);
  const homeStrips = useMemo(() => homeBands(days, days.flatMap((d) => d.cards), myHome?.airport ?? null, myHome?.key ?? null, HOUR_START, HOUR_END), [days, myHome]);
  // The drive to and from home is worked out here too (19 Nov 2026): the flight home showed no
  // drive because nobody had opened its card. Once per flight per visit, saved on the card.
  const drivesAsked = useRef(new Set<string>());
  useEffect(() => {
    if (!myHome || readOnly) return;
    for (const d of days) for (const c of d.cards) {
      if (c.status === "cut" || drivesAsked.current.has(c.id)) continue;
      if (!homeRole(c.details, myHome.airport) || savedDrive(c.details, myHome.key) != null) continue;
      drivesAsked.current.add(c.id);
      void measureHomeDrive(c, myHome, d.date).then(async (h) => {
        if (!h) return;
        const details = { ...(c.details as Record<string, unknown>), home_drive: h };
        const { error } = await queuedUpdate("cards", { id: c.id }, { details });
        if (!error) handleCardUpdate({ ...c, details: details as Card["details"] });
      });
    }
  }, [days, myHome, readOnly, handleCardUpdate]);
  const dateOfDay = useCallback((id: string | null) => days.find((x) => x.id === id)?.date ?? "", [days]);
  const weekdayOf = (iso: string) => new Date(iso + "T00:00:00").toLocaleDateString("en-GB", { weekday: "short" });
  const laidOut = useMemo(() => shown.map((d, di) => {
    const timed: Block[] = []; const untimed: Card[] = []; const ports: Card[] = [];
    for (const c of d.cards) {
      if (ghost && ghost.id === c.id) {
        if (ghost.day !== di) continue;
        if (ghost.min === null) { untimed.push(c); continue; }
        timed.push({ id: c.id, startMin: ghost.min, endMin: ghost.endMin });
        continue;
      }
      // A port is not a block (17 Nov 2026, Don's idea, approved as one flow): it
      // names its day in the header and lights its hours ashore, like working
      // hours in Outlook, so nothing on the grid stands in the plans' way.
      if (isPortCard(c)) { ports.push(c); continue; }
      const t = cardTimes(c);
      if (!t.start) { untimed.push(c); continue; }
      // A flight is its takeoff on the week (19 Nov 2026): the grey band carries the time in the air.
      // The flight home was a 1:45–9:30 block (two clocks) that hid its own "home ~11 PM" label.
      const flight = isPassFlight(c.details, c.place?.sub_type);
      timed.push({ id: c.id, startMin: toMin(t.start), endMin: flight ? null : t.end ? toMin(t.end) : null });
    }
    // a block dragged INTO this day from another
    if (ghost && ghost.day === di && !d.cards.some((c) => c.id === ghost.id)) {
      if (ghost.min === null) { const src = [...saved, ...days.flatMap((x) => x.cards)].find((c) => c.id === ghost.id); if (src) untimed.push(src); }
      else timed.push({ id: ghost.id, startMin: ghost.min, endMin: ghost.endMin });
    }
    // Back-to-back legs draw as one strip (12 Nov 2026, lib/week/travelStrip): the run's
    // first card stands for the whole run; the rest stay real cards, listed on click.
    const legRuns = new Map<string, string[]>();
    const legSpans = timed.filter((b) => b.id !== ghost?.id && isTravelLeg(d.cards.find((c) => c.id === b.id)) && b.endMin !== null);
    for (const r of joinLegs(legSpans.map((b) => ({ id: b.id, startMin: b.startMin, endMin: b.endMin })))) {
      if (r.ids.length < 2) continue;
      legRuns.set(r.lead, r.ids);
      for (let i = timed.length - 1; i >= 0; i--) {
        if (timed[i].id === r.lead) timed[i] = { ...timed[i], startMin: r.startMin, endMin: r.endMin };
        else if (r.ids.includes(timed[i].id)) timed.splice(i, 1);
      }
    }
    // A port that stays carries into the days after it docked: in port all day, then until all aboard (17–18 Nov 2026).
    const carry = days.filter((x) => x.date < d.date).flatMap((x) => x.cards.filter((c) => isPortCard(c) && portDayRole(c, x.date, d.date) !== null));
    return { day: d, placed: placeBlocks(timed, pph), untimed, legRuns, ports, carry };
  }), [shown, days, ghost, saved, pph]);
  const byId = useMemo(() => { const m = new Map<string, Card>(); saved.forEach((c) => m.set(c.id, c)); days.forEach((d) => d.cards.forEach((c) => m.set(c.id, c))); return m; }, [days, saved]);
  // Where you sleep (1 Oct 2026, lib/stays/stayRuns). The Anytime lane went
  // (untimed cards sit in their day's header); a band across the hotel's
  // nights replaced it and was dropped the same day (Brennan: "maybe just
  // check-in and check-out"). A hotel shows as its check-in and check-out
  // blocks, named so.
  const runs = useMemo(() => stayRuns(days.map((d) => ({ date: d.date, cards: d.cards })), trip.end_date), [days, trip.end_date]);
  const blockTitle = (c: Card, date: string) => {
    if (c.place?.sub_type !== "hotel") return cardTitle(c);
    const run = runs.find((r) => r.placeId === c.place_id && (r.checkIn === date || r.checkOut === date));
    return run ? `${run.checkIn === date ? "Check in" : "Check out"} · ${run.title}` : cardTitle(c);
  };

  const hours: number[] = []; for (let h = HOUR_START; h <= HOUR_END; h++) hours.push(h);
  const gridStyle = { gridTemplateColumns: weekColumns(HOURS_W, nDays, COL_MIN, focusIdx), transition: "grid-template-columns 200ms ease" } as const;
  const collapsed = (i: number) => focusIdx >= 0 && i !== focusIdx;

  return (
    // The week is white (17 Nov 2026, Brennan's option B): white is an ordinary day, pale
    // blue is time on a ship (SHIP_BLUE). Grey meant nothing and read as "at sea".
    <div ref={frameRef} className="flex h-[calc(100dvh-64px)] bg-white">
      {/* One scroller for both axes (25 Sep 2026): the header and the Anytime
          lane stick to the top, the hours gutter sticks to the left. Two nested
          scrollers (sideways outside, down inside) left the gutter sliding
          away once the map was widened, because sticky only knows its nearest
          scrolling ancestor. */}
      <div ref={gridRef} data-week-scroll="1" className={`weekScroll flex-1 min-w-0 overflow-auto select-none ${mapWide ? "hidden" : ""}`}>
        <div className="flex flex-col" style={{ minWidth: minWidth }}>
          {/* Entry (27 Sep 2026): the check and its line lived only on the day
              page, and a computer now opens the week — so since the week became
              the owner's day, a new journey was never checked. Same line, same
              rules: before departure, hidden with its ×. */}
          <div className="sticky left-0 pb-2 empty:hidden" style={{ maxWidth: "min(100%, 100vw)" }}>
            <EntryLine trip={trip} days={days} dayDate={days[0]?.date ?? ""} countries={weekCountries} />
          </div>
          <div className="sticky top-0 z-[9]">
          {/* day headers */}
          {/* The headers are also where a card goes to lose its time: drop it
              on a day's header and it sits there, untimed (overLane). */}
          <div ref={laneRef} className="grid border-b bg-white flex-shrink-0" style={{ ...gridStyle, borderColor: "rgba(26,26,46,0.10)" }}>
            <div className="flex items-center justify-center gap-0.5 sticky left-0 z-[8] bg-white">
              {weeks > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() => { setFocusDayId(null); setWeekIdx(Math.max(0, page - 1)); }}
                    disabled={page === 0}
                    aria-label="Previous week"
                    title={`Week ${page + 1} of ${weeks}`}
                    className="relative w-5 h-5 rounded-full flex items-center justify-center disabled:opacity-25 hover:bg-[rgba(26,26,46,0.06)]"
                  >
                    {/* 44 tall in the ~50px header row, and wider only to the
                        52px gutter's edge outside and 1px toward each other,
                        so the arrows never take each other's tap or the first
                        day header's (6 Oct 2026, taps audit). */}
                    <span aria-hidden="true" data-testid="week-prev-target" className="absolute -inset-y-3 -left-[5px] -right-px" />
                    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6" /></svg>
                  </button>
                  <button
                    type="button"
                    onClick={() => { setFocusDayId(null); setWeekIdx(Math.min(weeks - 1, page + 1)); }}
                    disabled={page === weeks - 1}
                    aria-label="Next week"
                    title={`Week ${page + 1} of ${weeks}`}
                    className="relative w-5 h-5 rounded-full flex items-center justify-center disabled:opacity-25 hover:bg-[rgba(26,26,46,0.06)]"
                  >
                    <span aria-hidden="true" data-testid="week-next-target" className="absolute -inset-y-3 -left-px -right-[5px]" />
                    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6" /></svg>
                  </button>
                </>
              )}
            </div>
            {shown.map((d, i) => collapsed(i) ? (
              <button
                key={d.id}
                type="button"
                onClick={() => setFocusDayId(d.id)}
                data-testid="day-strip"
                className="border-l py-2 min-w-0 text-center text-[10.5px] font-semibold leading-tight hover:bg-[#F3EFE4] transition-colors"
                style={{ borderColor: "rgba(26,26,46,0.10)" }}
                title={`${dow(d.date)} ${dayLabel(d.date)}`}
                aria-label={`Open ${dow(d.date)} ${dayLabel(d.date)}`}
              >
                {dow(d.date)}<br /><span className="font-normal text-activity/50">{new Date(d.date + "T00:00:00").getDate()}</span>
              </button>
            ) : (
              <div
                key={d.id}
                // One screen (26 Sep 2026): a day header widens that day in
                // place; again goes back to the week. The map fits the day.
                onClick={() => setFocusDayId((cur) => (cur === d.id ? null : d.id))}
                className="group relative px-2 py-2 border-l min-w-0 cursor-pointer transition-colors hover:bg-[#F3EFE4]"
                title={focusIdx === i ? "Back to the week (Esc)" : "Open this day"}
                data-testid={focusIdx === i ? "day-focused" : "day-header"}
                style={{ borderColor: "rgba(26,26,46,0.10)", background: hover && hover.day === i && hover.min === null ? "rgba(26,26,46,0.06)" : mapDayId === d.id ? "#F3EFE4" : undefined, opacity: mapDayId && mapDayId !== d.id ? 0.55 : 1 }}
              >
                {!readOnly && <button
                  type="button"
                  aria-label="Day actions"
                  onClick={(e) => { e.stopPropagation(); setHeaderMenu((cur) => (cur === d.id ? null : d.id)); }}
                  onPointerDown={(e) => e.stopPropagation()}
                  className={`absolute right-1.5 top-1.5 w-[22px] h-[22px] rounded-full flex items-center justify-center text-[12px] font-bold transition-opacity ${headerMenu === d.id ? "opacity-100" : "opacity-0 group-hover:opacity-100"}`}
                  style={{ background: "rgba(26,26,46,0.06)" }}
                >…</button>}
                {headerMenu === d.id && (
                  <div onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()} className="absolute right-1.5 top-8 z-30 bg-white rounded-[10px] p-1 w-[172px] text-[12.5px] font-normal" style={{ border: "1px solid rgba(26,26,46,0.10)", boxShadow: "0 16px 34px rgba(26,26,46,0.17)" }}>
                    {/* Rename went (17 Nov 2026): the day's name is clicked directly now; one door. */}
                    <button className="w-full text-left px-2.5 py-[7px] rounded-md hover:bg-[#F3EFE4]" onClick={() => { setHeaderMenu(null); void arrangeThisDay(d.id); }}>Give these times</button>
                    <button className="w-full text-left px-2.5 py-[7px] rounded-md hover:bg-[#F3EFE4]" onClick={() => { setHeaderMenu(null); void rearrangeEverything(d.id); }}>Re-plan the whole day</button>
                  </div>
                )}
                {/* A multi-city journey: the city's colour along the top, its name on its first day (lib/trip/cities). */}
                {cityBand(tripCities(trip), d.date) && <span aria-hidden data-testid="week-city" className="absolute left-0 right-0 top-0 h-[3px]" style={{ background: cityBand(tripCities(trip), d.date)!.color, opacity: 0.55 }} />}
                {focusIdx === i ? (
                  <div className="text-[15px] font-semibold leading-tight flex items-baseline gap-2">
                    {new Date(d.date + "T00:00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}
                    <span className="text-[11px] font-normal text-activity/50">{d.cards.length} {d.cards.length === 1 ? "plan" : "plans"} · Esc for the week</span>
                  </div>
                ) : (
                  <div className="text-[13px] font-semibold leading-tight">{dow(d.date)}<span className="ml-1.5 text-[11px] font-medium text-activity/40">{dayLabel(d.date)}</span>{cityBand(tripCities(trip), d.date)?.label && <span data-testid="week-city-name" className="ml-1.5 text-[11px] font-medium" style={{ color: cityBand(tripCities(trip), d.date)!.color }}>{cityBand(tripCities(trip), d.date)!.label}</span>}</div>
                )}
                {renamingDay === d.id ? (
                  <input
                    autoFocus
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") void commitRename(); if (e.key === "Escape") setRenamingDay(null); }}
                    onBlur={() => void commitRename()}
                    onClick={(e) => e.stopPropagation()}
                    onPointerDown={(e) => e.stopPropagation()}
                    placeholder={autoDayTitle(d, i === 0, i === shown.length - 1) ?? "Name this day"}
                    aria-label="Name this day"
                    className="w-full text-[10.5px] mt-0.5 bg-white rounded px-1 outline-none ring-1 ring-[#1A1A2E]"
                  />
                ) : (
                  // One click to name a day (17 Nov 2026, Don's "Day at sea"): the name
                  // itself is the door, and an unnamed day shows "Name this day" on hover.
                  // It used to sit only behind the header's "…".
                  readOnly ? (d.theme ? <span data-testid="day-name" className="block max-w-full text-[10.5px] text-activity/60 truncate mt-0.5">{d.theme}</span> : null) :
                  (d.theme || !(laidOut[i]?.ports.length || laidOut[i]?.carry.length)) ? (
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); setNameDraft(d.theme ?? ""); setRenamingDay(d.id); }}
                    onPointerDown={(e) => e.stopPropagation()}
                    aria-label={d.theme ? `Rename ${d.theme}` : "Give this day a name"}
                    className="block max-w-full min-h-[15px] text-left text-[10.5px] text-activity/60 truncate mt-0.5 hover:text-activity"
                  >
                    <span data-testid="day-name">{d.theme ?? ""}</span>
                    {/* A port day is named by its port (below); the hint is for the others. */}
                    {!d.theme && !(laidOut[i]?.ports.length) && !(laidOut[i]?.carry.length) && <span aria-hidden="true" data-testid="name-day-hint" className="opacity-0 group-hover:opacity-100 transition-opacity border-b border-dashed border-current">Name this day</span>}
                  </button>
                  ) : null
                )}
                {/* The port names its day (17 Nov 2026): "⚓ Grundarfjörður 7am–6pm"; a tap opens its card. */}
                {[...(laidOut[i]?.carry ?? []).map((p) => ({ p, carried: true })), ...(laidOut[i]?.ports ?? []).map((p) => ({ p, carried: false }))].map(({ p, carried }) => (
                  <button
                    key={p.id + (carried ? ":carry" : "")}
                    type="button"
                    data-testid="day-port"
                    data-card-id={p.id}
                    onClick={(e) => { e.stopPropagation(); setSelectedCard(p); }}
                    onPointerDown={(e) => e.stopPropagation()}
                    className="flex items-center gap-1 max-w-full mt-0.5 text-left text-[10.5px] font-semibold text-activity truncate hover:opacity-70"
                  >
                    <span aria-hidden="true" className="inline-flex flex-shrink-0" style={{ color: SHIP_INK }} dangerouslySetInnerHTML={{ __html: getMaterialIconHTML("port", 12) }} />
                    <span className="truncate">{(typeof (p.details as { title?: unknown } | null)?.title === "string" && (p.details as { title: string }).title) || cardTitle(p)}</span>
                    {p.start_time && <span className="font-normal text-activity/60 whitespace-nowrap">{carried
                      ? (portDayRole(p, dateOfDay(p.day_id), d.date) === "leaves" ? `until ${fmt12(toMin(p.end_time!))}` : "in port")
                      : nightsInPort(p) > 0 ? `${fmt12(toMin(p.start_time))} → ${weekdayOf(addIsoDays(d.date, nightsInPort(p)))} ${fmt12(toMin(p.end_time!))}`
                      : `${fmt12(toMin(p.start_time))}${p.end_time && minutesAshore(p) ? `–${fmt12(toMin(p.end_time))}` : ""}`}</span>}
                  </button>
                ))}
                {/* Untimed: on its own day, dashed until it has a time. */}
                {(laidOut[i]?.untimed.length ?? 0) > 0 && (
                  <div className="flex flex-wrap gap-[3px] mt-1.5" data-testid="day-untimed">
                    {laidOut[i].untimed.map((c) => (
                      <div
                        key={c.id}
                        onPointerDown={(e) => onBlockPointerDown(e, c, d.id)}
                        onClick={(e) => e.stopPropagation()}
                        onPointerEnter={() => setHoveredId(c.id)}
                        onPointerLeave={() => setHoveredId((h) => (h === c.id ? null : h))}
                        data-card-id={c.id}
                        className={`text-[10px] font-medium bg-[#FBFAF7] rounded-[5px] px-1.5 py-[3px] truncate max-w-full cursor-grab ${pickedBlocks.has(c.id) ? "ring-2 ring-[#1A1A2E]" : ""}`}
                        style={{ border: "1px dashed rgba(26,26,46,0.22)", borderLeft: `3px solid ${isNote(c) ? "rgba(26,26,46,0.4)" : PIN_COLORS[c.place!.type]}`, opacity: ghost?.id === c.id ? 0.6 : 1 }}
                        title={`${cardTitle(c)} · no time yet`}
                      >{cardTitle(c)}</div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
          </div>
          {/* the hours */}
          <div className="relative">
            <div ref={colsRef} className="grid relative" style={{ ...gridStyle, height: gridHeight(pph) }}>
              <div className="sticky left-0 z-[8] bg-white">
                {hours.map((h) => (
                  <div key={h} className="absolute right-1.5 text-[10px] text-activity/40 tabular-nums" style={{ top: h === HOUR_START ? 2 : (h - HOUR_START) * pph - 6 }}>{h % 12 || 12}{h < 12 ? " am" : " pm"}</div>
                ))}
              </div>
              <div className="contents">
                {laidOut.map(({ day, placed, legRuns, ports }, di) => (
                  <div key={day.id} data-daycol={day.id} onClick={(e) => (collapsed(di) ? setFocusDayId(day.id) : onColumnClick(e, day.id, di))} onMouseMove={(e) => onColumnMove(e, di)} onMouseLeave={() => setSlot(null)} className={`relative border-l min-w-0 transition-colors ${collapsed(di) ? "cursor-pointer hover:bg-[rgba(26,26,46,0.04)]" : "cursor-cell"}`} style={{ borderColor: "rgba(26,26,46,0.10)", background: collapsed(di) ? "rgba(26,26,46,0.02)" : hover && hover.day === di && hover.min !== null ? "rgba(26,26,46,0.04)" : undefined }}>
                    {/* Start here on the first empty day in view (19 Dec 2026, mock option B): Create my
                        trip lives on the empty days, Upload a booking with it on a new journey. Held in
                        view as the hours scroll. Over an empty week it is card-wide, opening leftwards in the right
                        half so it never runs under the map; once days have stops it keeps to its own column, so it
                        never covers them. Clicks stay on it. Not while the tray for a draft just made is up:
                        its Undo is the one thing to do then. */}
                    {day.id === startDayId && !collapsed(di) && !findShowing && !readOnly && !recentPlan && (
                      <div className="sticky top-[150px] z-[12] h-0" onClick={(e) => e.stopPropagation()} onMouseMove={(e) => e.stopPropagation()}>
                        <div className={`absolute top-0 ${weekHasStops ? "" : "w-[312px]"}`} style={weekHasStops ? { left: 6, right: 6 } : di >= Math.ceil(laidOut.length / 2) ? { right: 6 } : { left: 6 }}>
                          <StartHere floating cards={pinCards} place={trip.destination ?? ""} reading={upload.reading} readingLabel={upload.readingLabel} several onUpload={upload.pick}
                            onFind={() => window.dispatchEvent(new Event("roam:open-find"))}
                            onPlan={() => window.dispatchEvent(new Event("roam:create-trip"))}
                            create={canCreate} narrow={weekHasStops} />
                        </div>
                      </div>
                    )}
                    {/* On the ship, pale blue (17 Nov 2026, lib/plan/cruiseDays shipSpans): the grey
                        background means nothing; blue means you're on the water. The blue itself is never a click
                        target; only its label is (18 Nov 2026): it opens the card the stretch starts from. */}
                    {!collapsed(di) && (ship.get(day.id) ?? []).map(([a, z]) => {
                      const a2 = Math.max(a, HOUR_START * 60), z2 = Math.min(z, (HOUR_END + 1) * 60);
                      if (z2 <= a2) return null;
                      // A quiet label on stretches of 2 h or more (17 Nov 2026): the blue alone had to be guessed.
                      const bandTop = (a2 / 60 - HOUR_START) * pph;
                      // Clear of the plans (5 Dec 2026, lib/week/labelSpot): down the band to the first free spot, or none.
                      const labelY = shipLabelSpot(a, z, placed);
                      const label = labelY !== null ? (a <= 0 && z >= 24 * 60 ? "At sea" : "On board") : null;
                      // The port the ship just left (or the boarding card): the label opens that card, the one the
                      // port at the top of the day opens, so its times are where people change them (18 Nov 2026).
                      const source = label ? shipSpanSource(days, days.flatMap((x) => x.cards), day.id, a) : null;
                      return (
                        <div key={a} data-ship={day.id} aria-hidden={source ? undefined : true} className="absolute left-0 right-0 pointer-events-none" style={{ background: SHIP_BLUE, top: bandTop, height: ((z2 - a2) / 60) * pph }}>
                          {label && labelY !== null && (source ? (
                            <button
                              type="button"
                              data-ship-label
                              data-ship-source={source.id}
                              onClick={(e) => { e.stopPropagation(); setSelectedCard(source); }}
                              onPointerDown={(e) => e.stopPropagation()}
                              title={`${label} · open ${cardTitle(source)}`}
                              className="pointer-events-auto absolute left-1.5 flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-medium hover:bg-[rgba(74,111,158,0.14)] hover:underline underline-offset-2"
                              style={{ color: SHIP_INK, top: labelY - bandTop }}
                            >
                              <span className="inline-flex" dangerouslySetInnerHTML={{ __html: getGlyphHTML("directions_boat", 11) }} />
                              {label}
                            </button>
                          ) : (
                            <span data-ship-label className="absolute left-2 flex items-center gap-1 text-[10px] font-medium" style={{ color: SHIP_INK, top: labelY - bandTop + 2 }}>
                              <span className="inline-flex" dangerouslySetInnerHTML={{ __html: getGlyphHTML("directions_boat", 11) }} />
                              {label}
                            </span>
                          ))}
                        </div>
                      );
                    })}
                    {/* Docked (1 Dec 2026, Brennan: "it says at sea or when to get on board, but not when it docks"):
                        a quiet line where the time ashore starts, the pair of the blue's "On board". Opens the port. */}
                    {!collapsed(di) && ports.filter((p) => p.start_time).map((p) => {
                      const m = toMin(p.start_time!);
                      if (m < HOUR_START * 60 || m > (HOUR_END + 1) * 60) return null;
                      // On the docking time, or just above it when a plan starts right then (5 Dec 2026: the Pitons
                      // tour's title sat under it); neither free, it's left out (the port is named at the top of the day).
                      const dockY = (m / 60 - HOUR_START) * pph;
                      const shipLabels: Rect[] = (ship.get(day.id) ?? []).flatMap(([a, z]) => { const y = shipLabelSpot(a, z, placed); return y === null ? [] : [{ top: y, height: LABEL_H }]; });
                      const y = labelTop([dockY + 2, dockY - LABEL_H - 2], [...placed, ...shipLabels]);
                      if (y === null) return null;
                      return (
                        <button
                          key={`dock-${p.id}`}
                          type="button"
                          data-docked={p.id}
                          onClick={(e) => { e.stopPropagation(); setSelectedCard(p); }}
                          onPointerDown={(e) => e.stopPropagation()}
                          className="absolute left-1.5 z-[2] flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-medium hover:bg-[rgba(74,111,158,0.14)] hover:underline underline-offset-2 max-w-[calc(100%-12px)] truncate"
                          style={{ top: y, color: SHIP_INK }}
                        >
                          <span aria-hidden="true" className="inline-flex flex-shrink-0" dangerouslySetInnerHTML={{ __html: getMaterialIconHTML("port", 11) }} />
                          <span className="truncate">Docked in {cardTitle(p)} · {fmt12(m)}</span>
                        </button>
                      );
                    })}
                    {/* In the air (18 Nov 2026, lib/week/flightTime): takeoff to landing, across midnight.
                        The label opens the flight's card; on the takeoff day it sits below the card. */}
                    {!collapsed(di) && (air.get(day.id) ?? []).map((f) => {
                      const airTop = (f.from / 60 - HOUR_START) * pph, airH = ((f.to - f.from) / 60) * pph;
                      // Clear of the plans too (5 Dec 2026, lib/week/labelSpot); its own flight card is the plan above it.
                      const off = f.takeoff ? 26 : 4;
                      const ay = f.label ? labelTop([airTop + off, ...bandSpots(airTop, airH, off + LABEL_H + 4)], placed.filter((b) => b.id !== f.card.id)) : null;
                      return (
                      <div key={`air-${f.card.id}-${f.from}`} data-air={day.id} aria-hidden={f.label ? undefined : true} className="absolute left-0 right-0 pointer-events-none" style={{ background: AIR_GREY, top: airTop, height: airH }}>
                        {f.label && ay !== null && (
                          <button
                            type="button"
                            data-air-label
                            data-air-source={f.card.id}
                            onClick={(e) => { e.stopPropagation(); setSelectedCard(f.card); }}
                            onPointerDown={(e) => e.stopPropagation()}
                            title={`In the air · to ${f.dest}${f.via ? ` · via ${f.via}` : ""} · open the flight`}
                            className="pointer-events-auto absolute left-1.5 flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-medium hover:bg-[rgba(94,96,112,0.14)] hover:underline underline-offset-2 max-w-[calc(100%-12px)] truncate"
                            style={{ color: AIR_INK, top: ay - airTop }}
                          >
                            <span className="inline-flex flex-shrink-0" dangerouslySetInnerHTML={{ __html: getGlyphHTML("flight", 11) }} />
                            <span className="truncate">{f.landsHome ? homeLanding(f.card, f.landsHome) : <>In the air · to {f.dest}{f.via ? ` · via ${f.via}` : ""}</>}</span>
                          </button>
                        )}
                      </div>
                      );
                    })}
                    {!collapsed(di) && (homeStrips.get(day.id) ?? []).map((h) => (
                      <div key={`home-${h.card.id}-${h.kind}-${h.from}`} data-home={h.kind} className="absolute left-0 right-0 pointer-events-none"
                        style={{
                          top: (h.from / 60 - HOUR_START) * pph, height: ((h.to - h.from) / 60) * pph,
                          ...(h.kind === "drive"
                            ? { background: "#EEF3F8", borderLeft: "3px solid #9DB5D3" }
                            : { background: "repeating-linear-gradient(135deg, #F7F7F9 0 6px, #EFEFF3 6px 8px)" }),
                        }}>
                        {h.label && (
                          <button type="button" data-home-label onClick={(e) => { e.stopPropagation(); setSelectedCard(h.card); }} onPointerDown={(e) => e.stopPropagation()}
                            title={`${h.label} · open the flight`}
                            className="pointer-events-auto absolute left-1.5 top-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-medium hover:bg-[rgba(94,96,112,0.14)] max-w-[calc(100%-12px)] truncate"
                            style={{ color: h.kind === "drive" ? SHIP_INK : AIR_INK }}>
                            {h.kind === "drive" ? (h.label.startsWith("Home") ? "🏠 " : "🚗 ") : ""}{h.label}
                          </button>
                        )}
                      </div>
                    ))}
                    {!collapsed(di) && (layovers.get(day.id) ?? []).map((l) => (
                      <div key={`lay-${l.card.id}-${l.from}`} data-layover={day.id} className="absolute left-0 right-0 pointer-events-none"
                        style={{ top: (l.from / 60 - HOUR_START) * pph, height: ((l.to - l.from) / 60) * pph, background: `repeating-linear-gradient(135deg, ${AIR_GREY} 0 6px, #ECECF0 6px 8px)`, borderTop: "1px dashed #C9C9D2", borderBottom: "1px dashed #C9C9D2" }}>
                        {l.label && (
                          <button
                            type="button"
                            data-layover-label
                            onClick={(e) => { e.stopPropagation(); setSelectedCard(l.card); }}
                            onPointerDown={(e) => e.stopPropagation()}
                            title={`${lengthLabel(l.minutes)} layover in ${l.at} · open the next flight`}
                            className="pointer-events-auto absolute left-1.5 top-1/2 -translate-y-1/2 flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-medium hover:bg-[rgba(94,96,112,0.14)] max-w-[calc(100%-12px)] truncate"
                            style={{ color: AIR_INK }}
                          >
                            <span aria-hidden="true">⇄</span>
                            <span className="truncate">{lengthLabel(l.minutes)} layover · {l.at}</span>
                          </button>
                        )}
                      </div>
                    ))}
                    {hours.map((h) => (
                      <div key={h} data-hourline="1" className="absolute left-0 right-0" style={{ top: (h - HOUR_START) * pph, borderTop: "1px solid rgba(26,26,46,0.06)" }}>
                        {/* Half-hour mark (12 Nov 2026): a faint dashed line so 9:40 has somewhere to sit. */}
                        {h < HOUR_END && <div data-halfhour="1" className="absolute left-0 right-0 pointer-events-none" style={{ top: pph / 2 - 1, borderTop: "1px dashed rgba(26,26,46,0.13)" }} />}
                      </div>
                    ))}
                    {canHover && slot && slot.dayIdx === di && !collapsed(di) && !draftBlock && !hourMenu && !ghost && !dragChip && (
                      <div
                        data-testid="hover-slot"
                        aria-hidden
                        className="absolute left-[3px] right-[3px] rounded-[6px] pointer-events-none"
                        style={{ top: ((slot.min - HOUR_START * 60) / 60) * pph, height: pph, background: "rgba(26,26,46,0.05)", border: "1px dashed rgba(26,26,46,0.18)", zIndex: 0, padding: "4px 6px" }}
                      >
                        <div className="text-[9.5px] text-activity/40 tabular-nums">{slotLabel(slot.min, newBlockEnd(slot.min))}</div>
                      </div>
                    )}
                    {hourMenu && hourMenu.dayId === day.id && (
                      <div
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => e.stopPropagation()}
                        data-testid="hour-menu-slot"
                        className="absolute left-[3px] right-[3px] rounded-[6px] z-[21]"
                        style={{ top: ((hourMenu.min - HOUR_START * 60) / 60) * pph, height: pph, background: "rgba(26,26,46,0.05)", border: "1px dashed rgba(26,26,46,0.35)", padding: "4px 6px" }}
                      >
                        <div className="text-[9.5px] text-activity/60 tabular-nums">{fmt12(hourMenu.min)} – {fmt12(newBlockEnd(hourMenu.min))}</div>
                        <WeekHourMenu
                          when={`${new Date(day.date + "T12:00:00").toLocaleDateString("en-US", { weekday: "short" })} · ${fmt12(hourMenu.min)}`}
                          up={((HOUR_END * 60 - hourMenu.min) / 60) * pph < 270}
                          right={di > 0 && di === laidOut.length - 1}
                          onPick={(k) => void pickHour(k)}
                          onClose={() => setHourMenu(null)}
                        />
                      </div>
                    )}
                    {draftBlock && draftBlock.dayId === day.id && (
                      <div
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => e.stopPropagation()}
                        className="absolute left-[3px] right-[3px] rounded-[6px] z-[7]"
                        style={{ top: ((draftBlock.min - HOUR_START * 60) / 60) * pph, height: pph, background: "#F3EFE4", border: "1px dashed rgba(26,26,46,0.35)", borderLeft: "3px solid rgba(26,26,46,0.4)", padding: "4px 6px" }}
                      >
                        <input
                          autoFocus
                          value={draftText}
                          onChange={(e) => setDraftText(e.target.value)}
                          onKeyDown={(e) => {
                            const picked = suggest.onKey(e);
                            if (e.key === "Enter") void commitDraft(picked ?? undefined);
                            if (e.key === "Escape") setDraftBlock(null);
                          }}
                          onBlur={() => void commitDraft()}
                          placeholder="What's the plan?"
                          aria-label="Name the plan"
                          className="w-full bg-transparent text-[11px] font-medium outline-none placeholder:text-activity/40"
                        />
                        <div className="text-[9.5px] text-activity/60 tabular-nums">{fmt12(draftBlock.min)} – {fmt12(newBlockEnd(draftBlock.min))}</div>
                        <HourSuggestList items={suggest.items} savedCount={suggest.savedCount} active={suggest.active} onPick={(p) => void commitDraft(p)} />
                      </div>
                    )}
                    {placed.map((b) => {
                      const c = byId.get(b.id); if (!c) return null;
                      const note = isNote(c);
                      // A typed note with no place yet (10 Nov 2026): its kind's colour, glyph and "place to come".
                      const nk = note ? readNoteKind(c.details) : null;
                      // A strip keeps the shape of its day: coloured bars, no text.
                      if (collapsed(di)) return (
                        <div key={b.id} className="absolute rounded-[3px] pointer-events-none" style={{ top: b.top, height: Math.max(b.height, 12), left: 6, right: 6, background: note ? "rgba(26,26,46,0.18)" : PIN_COLORS[c.place!.type], opacity: 0.55 }} />
                      );
                      const wide = focusIdx === di;
                      const noEnd = b.endMin === null;
                      const t = cardTimes(c);
                      const short = b.height < 34;
                      const isGhost = ghost?.id === c.id;
                      const laneW = 100 / b.lanes;
                      // Travel is a strip, not a card (Brennan, 12 Nov 2026): a dashed
                      // line and "🚗 9:40am My Tuscan Kitchen · 55 min". Leave time
                      // first; the length wraps away when the column is narrow.
                      const run = legRuns.get(c.id);
                      if (run || isTravelLeg(c)) {
                        const legs = (run ?? [c.id]).map((id) => byId.get(id)).filter((x): x is Card => !!x);
                        const last = legs[legs.length - 1] ?? c;
                        const icons = Array.from(new Set(legs.map((x) => iconSubType(x))));
                        const startMin = b.startMin, endMin = b.endMin;
                        const dest = stripDest(legDestTitle(last), runs.map((r) => r.title));
                        const isOn = selectedCard && legs.some((x) => x.id === selectedCard.id);
                        return (
                          <div
                            key={c.id}
                            data-card-id={c.id}
                            data-travel-strip={run ? "joined" : "1"}
                            onPointerDown={(e) => {
                              if (run) { if ((e.target as HTMLElement).closest("[data-leg-menu]")) return; if (e.button === 0) { e.preventDefault(); setLegMenu((m) => (m === c.id ? null : c.id)); } return; }
                              onBlockPointerDown(e, c, day.id);
                            }}
                            onPointerEnter={() => setHoveredId(c.id)}
                            onPointerLeave={() => setHoveredId((h) => (h === c.id ? null : h))}
                            className={`absolute cursor-pointer ${pickedBlocks.has(c.id) ? "ring-2 ring-[#1A1A2E]" : isOn || hoveredId === c.id ? "bg-[rgba(176,84,31,0.06)]" : ""}`}
                            style={{
                              top: b.top, height: b.height,
                              left: `calc(${b.lane * laneW}% + 3px)`, width: `calc(${laneW}% - 6px)`,
                              borderLeft: "2px dashed rgba(26,26,46,0.35)",
                              padding: "1px 0 0 6px", zIndex: legMenu === c.id ? 20 : 1,
                              opacity: isGhost ? 0.9 : 1,
                            }}
                          >
                            <div className={`${b.height >= 34 ? "block break-words" : "flex flex-wrap items-center gap-x-1"} overflow-hidden text-[11px] leading-[16px] pointer-events-none`} style={{ color: "rgba(26,26,46,0.62)", height: b.height >= 34 ? Math.floor((b.height - 2) / 16) * 16 : 16 }}>
                              <span className={b.height >= 34 ? "" : "flex items-center gap-1 min-w-0 flex-shrink"}>
                                <span className={`inline-flex flex-shrink-0 opacity-80 ${b.height >= 34 ? "align-[-2px] mr-1" : ""}`} dangerouslySetInnerHTML={{ __html: icons.map((s) => getMaterialIconHTML(s, 13)).join("") }} />
                                <span className={`font-semibold tabular-nums flex-shrink-0 ${b.height >= 34 ? "mr-1" : ""}`} style={{ color: "rgba(26,26,46,0.85)" }}>{fmt12(startMin)}</span>
                                <span className={b.height >= 34 ? "" : "truncate"} style={{ color: "rgba(26,26,46,0.85)" }}>{dest}</span>{b.height >= 34 ? " " : null}
                              </span>
                              {endMin !== null && endMin > startMin && <span className="whitespace-nowrap">· {stripDuration(endMin - startMin)}</span>}
                            </div>
                            {legMenu === c.id && run && (
                              <div data-leg-menu="1" className="absolute left-2 top-[20px] w-[230px] bg-white rounded-lg py-1" style={{ boxShadow: "0 10px 28px rgba(26,26,46,0.18)", border: "1px solid rgba(26,26,46,0.10)" }}>
                                {legs.map((x) => {
                                  const tx = cardTimes(x);
                                  const len = tx.start && tx.end ? toMin(tx.end) - toMin(tx.start) : null;
                                  return (
                                    <button key={x.id} type="button" onClick={() => { setLegMenu(null); setSelectedCard(x); }}
                                      className="w-full flex items-center gap-1.5 px-2.5 py-1.5 text-left text-[12px] hover:bg-[#F3EFE4]" style={{ color: "#1A1A2E" }}>
                                      <span className="inline-flex opacity-75" dangerouslySetInnerHTML={{ __html: getMaterialIconHTML(iconSubType(x), 14) }} />
                                      <span className="font-semibold tabular-nums">{tx.start ? fmt12(toMin(tx.start)) : ""}</span>
                                      <span className="truncate flex-1">{stripDest(legDestTitle(x), runs.map((r) => r.title))}</span>
                                      {len !== null && len > 0 && <span className="text-[11px]" style={{ color: "rgba(26,26,46,0.55)" }}>{stripDuration(len)}</span>}
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      }
                      const blockColor = note ? (nk?.cardType ? PIN_COLORS[nk.cardType] : "#1A1A2E") : PIN_COLORS[c.place!.type];
                      return (
                        <div
                          key={c.id}
                          onPointerDown={(e) => onBlockPointerDown(e, c, day.id)}
                          onPointerEnter={() => setHoveredId(c.id)}
                          onPointerLeave={() => setHoveredId((h) => (h === c.id ? null : h))}
                          data-card-id={c.id}
                          className={`group absolute rounded-[6px] overflow-hidden cursor-grab ${pickedBlocks.has(c.id) ? "ring-2 ring-[#1A1A2E]" : selectedCard?.id === c.id || hoveredId === c.id ? "ring-1 ring-[#B0541F]" : ""}`}
                          style={{
                            top: b.top, height: b.height,
                            left: `calc(${b.lane * laneW}% + 3px)`, width: `calc(${laneW}% - 6px)`,
                            // A typed note looks like its kind, not like a note (11 Nov 2026). A place is a
                            // soft wash of its kind's colour (17 Nov 2026, option B): white cards vanished on
                            // the white week. Solid, not see-through, so a card on ship blue keeps its colour.
                            background: note && !nk ? "#F3EFE4" : blockTint(blockColor, b.height >= 3 * pph),
                            border: `1px ${noEnd ? "dashed" : "solid"} ${note && !nk ? "rgba(26,26,46,0.10)" : blockEdge(blockColor)}`,
                            // The pin's colour on the edge and its glyph before the
                            // name (Brennan, 25 Sep 2026): three colours the map
                            // already taught, so a glance says food, sight, transit.
                            borderLeft: `3px solid ${note && !nk?.cardType ? "rgba(26,26,46,0.4)" : blockColor}`,
                            boxShadow: isGhost ? "0 10px 24px rgba(26,26,46,0.22)" : "0 1px 2px rgba(26,26,46,0.05)",
                            opacity: isGhost ? 0.9 : 1, zIndex: isGhost ? 6 : 1,
                            padding: short ? "2px 6px" : "4px 6px",
                          }}
                        >
                          {!readOnly && <div onPointerDown={(e) => onStartHandlePointerDown(e, c)} className="absolute left-0 right-0 top-0 h-[6px] cursor-ns-resize" aria-label="Change the start time" />}
                          <div className={`text-[11px] font-medium leading-tight pointer-events-none flex gap-1 ${b.height >= 28 ? "items-start" : "items-center truncate"}`}>
                            {/* Every block leads with a glyph; a plain note's is the page-and-pencil the phone's tile uses (17 Nov 2026). */}
                            <span className="inline-flex flex-shrink-0 opacity-70" dangerouslySetInnerHTML={{ __html: nk ? getGlyphHTML(nk.glyph, 12) : note ? getGlyphHTML("edit_note", 12) : getMaterialIconHTML(iconSubType(c), 12) }} />
                            {/* Names wrap to two lines when the block is tall enough, rather than ending in "…" (1 Dec 2026). */}
                            <span className={b.height >= 28 ? "line-clamp-2 break-words min-w-0" : "truncate"}>{blockTitle(c, day.date)}{nk ? ` · ${PLACE_TO_COME}` : ""}</span>
                          </div>
                          {!short && (b.height >= 50 || blockTitle(c, day.date).length <= 22) && (
                            <div className="text-[9.5px] text-activity/60 truncate tabular-nums pointer-events-none">
                              {isGhost && ghost?.min !== null && ghost ? fmt12(ghost.min) : t.start ? fmt12(toMin(t.start)) : ""}
                              {isGhost && ghost?.endMin != null ? ` – ${fmt12(ghost.endMin)}` : t.end ? ` – ${fmt12(toMin(t.end))}` : " · no end yet"}
                            </div>
                          )}
                          {wide && !short && (c.place?.address || noteLine(c)) && (
                            <div className="text-[10.5px] text-activity/60 truncate pointer-events-none mt-px">
                              {c.place?.address ? shortAddress(c.place.address) : noteLine(c)}
                              {c.place?.rating ? <span style={{ color: "#B45309" }}> · ★ {c.place.rating}</span> : null}
                            </div>
                          )}
                          {wide && b.height >= 70 && c.place && noteLine(c) && (
                            <div className="text-[10.5px] text-activity/80 leading-snug pointer-events-none mt-0.5 line-clamp-2">{noteLine(c)}</div>
                          )}
                          {c.confirmed && <span className="absolute right-1.5 top-1 text-[9px] font-bold pointer-events-none" style={{ color: "#2F7A46" }}>✓</span>}
                          {!readOnly && <div onPointerDown={(e) => onHandlePointerDown(e, c)} className="absolute left-0 right-0 bottom-0 h-[7px] cursor-ns-resize" aria-label="Change the end time">
                            {/* The grab bar only on hover (17 Nov 2026): on every card at once it read as clutter. */}
                            <span className="absolute left-1/2 -translate-x-1/2 bottom-[2px] w-[22px] h-[2px] rounded opacity-0 group-hover:opacity-100 transition-opacity" style={{ background: "rgba(26,26,46,0.18)" }} />
                          </div>}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* The map. 380px from lg, 440px from xl; below lg the week stands alone
          and the Map tab still has the full map. */}
      {/* the seam: a 4px grip, ink while held */}
      {!mapWide && (
        <div
          onPointerDown={onSeamPointerDown}
          className="hidden lg:flex w-[10px] -mx-[5px] relative z-10 cursor-col-resize items-center justify-center flex-shrink-0"
          aria-label="Drag to resize the map"
          role="separator"
          aria-orientation="vertical"
        >
          <span className="w-1 h-9 rounded-sm transition-colors" style={{ background: seamHot ? "#1A1A2E" : "rgba(26,26,46,0.18)" }} />
        </div>
      )}
      <div ref={mapPanelRef} className={mapWide ? "block flex-1 min-w-0 h-full" : mapAlways ? "block flex-shrink-0 h-full" : "hidden lg:block flex-shrink-0 h-full"} style={mapWide ? undefined : { width: mapWidth }}>
        <WeekMap
          readOnly={readOnly}
          onPinDragStart={readOnly ? undefined : onPinDragStart}
          hot={overMap}
          wide={mapWide}
          onToggleWide={() => setMapWide((w) => !w)}
          onPutMany={readOnly ? undefined : putMany}
          onClusterDragStart={readOnly ? undefined : onClusterDragStart}
          selectionEpoch={selectionEpoch}
          showStays={showStays}
          onCloseStays={closeStays}
          onStaysChanged={() => router.refresh()}
          trip={trip}
          days={days}
          cards={pinCards}
          hoveredId={hoveredId}
          activeDayId={mapDayId}
          onHover={setHoveredId}
          onCardUpdate={mapCardUpdate}
          onCardCreated={mapCardCreated}
          onCardDelete={mapCardDelete}
          onDraftCreated={readOnly ? undefined : draftCreated}
        />
      </div>

      {pickedBlocks.size > 0 && !mapWide && (
        <div className="absolute left-1/2 -translate-x-1/2 z-[40] bg-white rounded-full flex items-center gap-1.5 pl-4 pr-1.5 py-1.5" style={{ bottom: 20, boxShadow: "0 8px 24px rgba(26,26,46,0.18)", marginLeft: -(mapWidth / 2) }}>
          <span className="text-[13px] font-semibold whitespace-nowrap">{pickedBlocks.size} {pickedBlocks.size === 1 ? "block" : "blocks"}</span>
          {bulkMove ? (
            <div className="flex items-center gap-1 overflow-x-auto max-w-[420px]">
              {days.map((d) => (
                <button key={d.id} onClick={() => void bulkMoveTo(d)} className="h-8 px-3 rounded-full text-[12.5px] font-medium whitespace-nowrap hover:bg-[#1A1A2E] hover:text-white transition-colors" style={{ background: "rgba(26,26,46,0.06)" }}>{dow(d.date)} {new Date(d.date + "T00:00:00").getDate()}</button>
              ))}
            </div>
          ) : (
            <>
              <button onClick={() => setBulkMove(true)} className="h-8 px-3 rounded-full text-[12.5px] font-medium whitespace-nowrap" style={{ background: "rgba(26,26,46,0.06)" }}>Move to a day</button>
              <button onClick={() => void bulkTakeOff()} className="h-8 px-3 rounded-full text-[12.5px] font-medium whitespace-nowrap" style={{ background: "rgba(26,26,46,0.06)" }}>Take off the day</button>
              <button onClick={() => void bulkDelete()} className="h-8 px-3 rounded-full text-[12.5px] font-medium whitespace-nowrap text-[#B0541F]" style={{ background: "rgba(176,84,31,0.08)" }}>Delete</button>
            </>
          )}
          <button onClick={() => { setPickedBlocks(new Set()); setBulkMove(false); }} aria-label="Clear the selection" className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center flex-shrink-0 hover:bg-gray-200">
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#1A1A2E" strokeWidth="2.5" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
          </button>
        </div>
      )}
      {dragChip && (
        <div
          className="fixed z-[90] pointer-events-none rounded-[6px] bg-white px-2.5 py-1.5 text-[12px] font-medium max-w-[220px] truncate"
          style={{ left: dragChip.x + 14, top: dragChip.y + 10, border: "1px solid rgba(26,26,46,0.10)", borderLeft: "3px solid #1A1A2E", boxShadow: "0 10px 24px rgba(26,26,46,0.22)" }}
        >
          {dragChip.title}
        </div>
      )}
      {selectedCard && (
        <CardBottomSheet
          key={selectedCard.id}
          card={selectedCard}
          readOnly={readOnly}
          onOpenCard={setSelectedCard}
          askKind={freshRef.current.has(selectedCard.id)}
          onClose={closeSelected}
          onCardUpdate={handleCardUpdate}
          onCardDelete={handleCardDelete}
          onCardCopied={handleCardCopied}
          days={days}
          tripDestination={trip.destination}
          partySize={trip.party_size}
          stayCheckOut={runs.find((r) => r.placeId === selectedCard.place_id)?.checkOut ?? null}
          otherStayNights={otherStayNights(runs, selectedCard.place_id)}
          otherPortDays={otherPortDays(days.flatMap((x) => x.cards), dateOfDay, selectedCard.id)}
        />
      )}
      {travelAt && (
        <AddTravelSheet
          dayId={travelAt.dayId}
          tripId={trip.id}
          endPosition={days.find((d) => d.id === travelAt.dayId)?.cards.length ?? 0}
          biasLat={trip.destination_lat}
          biasLng={trip.destination_lng}
          leaveAt={toTime(travelAt.min)}
          onBack={() => setTravelAt(null)}
          onClose={() => setTravelAt(null)}
          onCardCreated={mapCardCreated}
          onCardRemoved={(id) => setDays((prev) => prev.map((x) => ({ ...x, cards: x.cards.filter((c) => c.id !== id) })))}
        />
      )}
      {showDocs && <DocumentsSheet tripId={trip.id} onClose={() => setShowDocs(false)} reading={upload.reading} readingLabel={upload.readingLabel} onImport={readOnly ? undefined : upload.pick} />}
      {upload.element}
    </div>
  );
}
