"use client";

import { looksLikePortCall } from "@/lib/cards/portHint";
import { useEffect, useRef, useCallback, useState, useMemo } from "react";
import { useWalkthrough } from "@/components/onboarding/JourneyGuidanceContext";
import { SUB_TYPE_LABEL } from "@/lib/subTypeLabel";
import TimeSheet from "@/components/day/TimeSheet";
import { CaretDown, Clock, Heart, WarningCircle } from "@phosphor-icons/react";
import type { Card, ChecklistItem, Day, Place } from "@/types/database";
import { createClient } from "@/lib/supabase/client";
import { useToast } from "@/components/ui/Toast";
import { useSheetDrag } from "@/hooks/useSheetDrag";
import { queuedUpdate, queuedDelete } from "@/lib/offline/queuedWrite";
import { applyOverlay } from "@/lib/offline/writeQueue";
import { formatTimeValue } from "@/lib/formatTime";
import { dayChip, spansMonths } from "@/lib/dayChip";
import { scheduleCardOnDay, unscheduleCard } from "@/lib/scheduleCard";
import LovedHeart from "@/components/ui/LovedHeart";
import { readRecommendedBy, recommendedLink, sameSite, syncRecommendedBy } from "@/lib/recommendedBy";
import { streetAndTown } from "@/lib/week/cardText";
import FieldRow, { SectionLabel, NoteDisplay } from "./detail/FieldRow";
import { CostContext } from "./detail/CostPerPersonRow";
import { withoutHoursLine } from "@/lib/plan/notes";
import { readableHours, hoursClash, weekSummary } from "@/lib/places/hoursLine";
import { getOpeningHoursConflict } from "@/lib/openingHours";
import LinkPlaceSheet from "@/components/plan/LinkPlaceSheet";
import dynamic from "next/dynamic";
import { reloadOnStale } from "@/lib/chunkReload";
// Phone speed (5 Oct 2026): booking sheets load when opened, not with the day.
const AttachmentsPanel = dynamic(reloadOnStale(() => import("./AttachmentsPanel")), { ssr: false });
import CardChecklist from "./CardChecklist";
import { readChecklist } from "./cardChecklistModel";
import DayPickerOverlay from "./DayPickerOverlay";
import RepeatDaysOverlay from "./RepeatDaysOverlay";
import PlacePhotoGallery from "./PlacePhotoGallery";
import { NavigationSheet } from "@/components/ui/NavigationSheet";
import { type DirectionsApp, directionsUrl, otherApp, readDirectionsApp, writeDirectionsApp } from "@/lib/directions";

// ── Type-specific detail components ───────────────────────────
import FlightArrivalDetail from "./detail/FlightArrivalDetail";
import { FlightPassTop, FlightPasses, BoardingPassViewer, LayoverRow, ConnectingFlight, useTripFlights } from "./FlightPass";
import { isPersonField, travellersOf, viewFor, withBoardingPass, withPersonField } from "@/lib/flights/travellers";
import { flightPass, isPassFlight } from "@/lib/flights/pass";
import { flightsInAir, connectionsOf } from "@/lib/week/flightTime";
import { CarVoucherTop, CarVoucherBody, useTripRentals } from "./CarVoucher";
import { CruiseTop, CruiseBoardBody, CruiseOffBody, useTripCruise } from "./CruiseCard";
import { cruiseRole } from "@/lib/cruise/voyage";
import { placeShared, forkPlace, isBookingPlace } from "@/lib/places/sharedPlace";
import { zoneCity, airportCode } from "@/lib/flights/airportZones";
import { HomeLegRows, useHome, measureHomeDrive } from "./HomeLeg";
import { homeRole, homePlan, savedDrive } from "@/lib/flights/homeLegs";
import { isRentalCar, rentalVoucher } from "@/lib/cars/voucher";
import { canMarkBooked, dayActions } from "@/lib/cards/menu";
import RestaurantDetail from "./detail/RestaurantDetail";
import SelfDirectedDetail from "./detail/SelfDirectedDetail";
import GuidedDetail from "./detail/GuidedDetail";
import EventDetail from "./detail/EventDetail";
import ChallengeDetail from "./detail/ChallengeDetail";
import WellnessDetail from "./detail/WellnessDetail";

// Legacy fallback components (for sub_types not yet migrated)
import LogisticsDetail from "./detail/LogisticsDetail";
import ActivityDetail from "./detail/ActivityDetail";
import HotelDetail from "./detail/HotelDetail";
import { stayGaps } from "@/lib/stays/flightGap";
import PortDetail from "./detail/PortDetail";
import StayDatesSheet, { type StayDatesValue } from "./StayDatesSheet";
import { isPortCard, nightsInPort, nightsPatch, addIsoDays } from "@/lib/cards/port";
import { withDetails } from "@/lib/cardDetails";
import { UNTITLED_NOTE, cardTitle, deletedToast } from "@/lib/cardTitle";
import TravelLegPanel, { LegRoute, LegEstimateRow, LegParkRow, LegWaysRow, useDefaultFrom } from "./TravelLegPanel";
import { readLegs, runLegs, currentWay, waysLabel, cardModeOf, type Way } from "@/lib/travel/ways";
import RouteEditor, { useRouteCards } from "./RouteEditor";
import { travelEnd } from "./travelEnd";
import { getAuthUser } from "@/lib/supabase/authUser";
import { readPark, inItaly } from "@/lib/travel/park";
import { readEstimate, endAfter, planMinutes, type LegEstimate } from "@/lib/travel/estimate";
import { NoteWhereRow } from "./NoteTypePicker";
import { convertedDetails, readNoteKind, withNoteKind, noteKindFor, noteDefaults, noteKind as noteKindOf, type NoteKind } from "@/lib/cards/noteKinds";
import { getMaterialIconHTML, getGlyphHTML } from "@/lib/mapPins";
import { BookedTag, IndicativeTag, isIndicative } from "./CardBadges";
import { legCapable as cardLegCapable, isTravelLeg, legTitle, legDestTitle, legDurationMins, legModeWord, formatLegDuration, iconSubType, readFrom, readMode, withFrom, withTo, type LegFrom, type LegMode } from "@/lib/travel/leg";
import { sortOptionLists } from "@/lib/sortOptions";
import { TypeSheet } from "./TypeSheet";

/** Read Google's `weekday_text` (seven "Monday: 9:00 AM – 5:00 PM" lines) off
 *  the raw place hours. The bottom sheet is the deliberate lookup surface, so it
 *  always shows the full week when it exists. Returns null when absent/malformed. */
function readWeekdayText(hours: unknown): string[] | null {
  if (typeof hours !== "object" || hours === null) return null;
  const wt = (hours as { weekday_text?: unknown }).weekday_text;
  if (!Array.isArray(wt)) return null;
  const lines = wt.filter((l): l is string => typeof l === "string");
  return lines.length > 0 ? lines : null;
}

interface Props {
  card: Card;
  onClose: () => void;
  /** Called after every successful (or optimistically applied) edit. */
  onCardUpdate?: (card: Card) => void;
  /** Called after the card is permanently deleted. */
  /** `takenOff` when the card came off its day (the place stays saved; `savedId` is the saved copy made for it, if one was). */
  onCardDelete?: (cardId: string, takenOff?: { savedId: string | null }) => void;
  /** Called with the NEW card written by "Copy to another day". The card this
   *  sheet is showing is unchanged — the caller splices the new one into the
   *  target day so the board/agenda updates without a refetch. */
  onCardCopied?: (card: Card) => void;
  /** Days available for assignment (shows "Assign to day" when card is interested) */
  days?: Day[];
  /** Trip destination string (e.g. "Rome, Italy") — used to derive country dial code */
  tripDestination?: string;
  /** trips.party_size — the cost row's "× 2 = €58" (7 Oct 2026). */
  partySize?: number | null;
  /** Guest view — render every section read-only; no edit/add/delete/move
   *  controls, no editable fields, and the confirmation reference is hidden. */
  readOnly?: boolean;
  /** Docked on the right of the sideways week (9 Dec 2026): the same card, beside the week instead of over it. */
  side?: boolean;
  /** A hotel's check-out as the host worked it out (lib/stays/stayRuns), so
   *  the sheet says the same day the week's band does when none is written. */
  stayCheckOut?: string | null;
  /** Night date → another hotel's name, for the hotel picker's dots (lib/stays/stayPick). */
  otherStayNights?: Record<string, string>;
  /** For a port: each date another port covers → its name (the calendar blocks those days). */
  otherPortDays?: Record<string, string>;
  /** Opened from the Add-a-place sheet (6 Oct 2026, taps audit): the button
   *  reads "Add to <label>" and runs the row's own Add, then closes back to
   *  the sheet. Without it, "Put on a day" asks for the day as before. */
  addToDay?: { label: string; onAdd: () => Promise<boolean> };
  /** Open another card in this sheet's place: a flight's layover row opens the connecting flight (19 Nov 2026). */
  onOpenCard?: (card: Card) => void;
  /** Fresh from the week's hour menu (27 Nov 2026): open with "What kind of card?" already up,
   *  so the kind is one click, not a pill to notice. Only a place-less card with no kind yet. */
  askKind?: boolean;
  /** A run of leg cards opened as one ("Leave for Florence"; 28 Nov 2026): this card first. The
   *  card shows every leg, and picking a way joins the run into this one card. */
  run?: Card[];
  /** The run was joined: `kept` holds every leg now, `gone` were archived. */
  onRunJoined?: (kept: Card, before: Card, gone: Card[]) => void;
}

/** Drop the booking/flight confirmation reference so it never renders for a
 *  guest. Other facts (meeting point, includes, contact, transport) are kept. */
function withoutConfirmation(details: Card["details"]): Card["details"] {
  const rest = { ...details };
  delete (rest as Record<string, unknown>).confirmation;
  // A stay's cancel-by and payment are the organiser's business (12 Dec 2026); what's included is kept.
  delete (rest as Record<string, unknown>).cancel_by;
  delete (rest as Record<string, unknown>).payment;
  return rest;
}

// ── Sub-type display labels ────────────────────────────────────
// One table for the names (lib/subTypeLabel): this copy said "Self-Directed"
// and "Guided" where every other screen said Explore and Tour (27 Sep 2026).


// ── Sub-type options per parent type ──────────────────────────
const SUB_TYPE_OPTIONS: Record<string, { value: string; label: string }[]> = sortOptionLists({
  activity: [
    { value: "guided",        label: "Tour"          },
    { value: "challenge",     label: "Race"          },
    { value: "self_directed", label: "Explore"        },
    { value: "wellness",      label: "Wellness"       },
    { value: "event",         label: "Event"          },
    { value: "beach",         label: "Beach"          },
    { value: "camp",          label: "Camp"           },
    { value: "shopping",      label: "Shopping"      },
    { value: "museum",        label: "Museum"        },
    { value: "hike",          label: "Hike"          },
    { value: "park",          label: "Park"          },
    { value: "zoo",           label: "Zoo"           },
    { value: "theme_park",    label: "Theme park"    },
  ],
  food: [
    { value: "restaurant", label: "Restaurant" },
    { value: "coffee",     label: "Coffee"     },
    { value: "dessert",    label: "Dessert"    },
    { value: "bar",        label: "Bar"        },
    { value: "bakery",     label: "Bakery"     },
    { value: "market",     label: "Market"     },
  ],
  logistics: [
    { value: "hotel",            label: "Hotel"            },
    { value: "flight_arrival",   label: "Arrival"          },
    { value: "flight_departure", label: "Departure"        },
    { value: "transit",          label: "Transit"          },
    { value: "port",             label: "Port"             },
    { value: "grocery",          label: "Grocery"          },
    { value: "pet_care",         label: "Pet care"         },
    { value: "medical",          label: "Clinic"           },
    { value: "hospital",         label: "Hospital"         },
    { value: "pharmacy",         label: "Pharmacy"         },
    { value: "car_rental",       label: "Car rental"       },
  ],
});

// ── Type accent colours ────────────────────────────────────────
const TYPE_ACCENT: Record<string, { dot: string; bg: string; text: string }> = {
  logistics: { dot: "bg-gray-400", bg: "bg-slate-50",  text: "text-logistics" },
  activity:  { dot: "bg-gray-400", bg: "bg-teal-50",   text: "text-activity"  },
  food:      { dot: "bg-gray-400", bg: "bg-amber-50",  text: "text-food"      },
};

// The type picker is TypeSheet (18 Nov 2026); the one-per-row dropdown is gone.

// ── Booking badge ──────────────────────────────────────────────
function bookingBadge(details: Record<string, unknown>) {
  const status = details.reservation_status as string | undefined;
  const refundable = details.refundable as boolean | undefined;
  if (status === "reserved") return { label: "Reserved", classes: "bg-green-50 text-green-600 border-green-100" };
  if (details.supplier)      return { label: refundable === false ? "Booked · Non-refundable" : "Booked", classes: "bg-teal-50 text-activity border-teal-100" };
  if (status === "walk-in")  return { label: "Walk-in", classes: "bg-gray-50 text-gray-500 border-gray-100" };
  return null;
}

// ── Time helpers ───────────────────────────────────────────────
function formatTime(t: string | null): string {
  if (!t) return "";
  const [h, m] = t.split(":").map(Number);
  const p = h >= 12 ? "PM" : "AM";
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")} ${p}`;
}

/** Notes as stored, for a card with no Hours row. */
const identityNote = (s: string) => s;

// ── Country dial code helpers ──────────────────────────────────
const COUNTRY_DIAL: Record<string, string> = {
  "italy":           "+39",
  "france":          "+33",
  "spain":           "+34",
  "germany":         "+49",
  "united kingdom":  "+44",
  "uk":              "+44",
  "japan":           "+81",
  "united states":   "+1",
  "usa":             "+1",
  "canada":          "+1",
  "australia":       "+61",
  "portugal":        "+351",
  "greece":          "+30",
  "netherlands":     "+31",
  "switzerland":     "+41",
  "austria":         "+43",
  "belgium":         "+32",
  "mexico":          "+52",
  "brazil":          "+55",
  "thailand":        "+66",
  "indonesia":       "+62",
  "vietnam":         "+84",
  "india":           "+91",
  "morocco":         "+212",
  "turkey":          "+90",
  "egypt":           "+20",
  "south africa":    "+27",
};

/** Derive dial code from an address string or destination (checks last comma segment first). */
function dialCodeFromText(text: string | null | undefined): string | null {
  if (!text) return null;
  const lower = text.toLowerCase();
  // Try last comma-segment first (e.g. "Via Roma 1, 00100 Roma, Italy" → "italy")
  const parts = lower.split(",").map((p) => p.trim());
  for (let i = parts.length - 1; i >= 0; i--) {
    const seg = parts[i];
    for (const [country, code] of Object.entries(COUNTRY_DIAL)) {
      if (seg === country || seg.endsWith(` ${country}`) || seg.startsWith(`${country} `)) {
        return code;
      }
    }
  }
  // Full-text match as fallback
  for (const [country, code] of Object.entries(COUNTRY_DIAL)) {
    if (lower.includes(country)) return code;
  }
  return null;
}

/**
 * Build a normalized tel: href and display string.
 * - Already has country code (+...): use as-is.
 * - Italy (+39): strip leading 0 from local number, then prepend +39.
 * - Others: prepend the dial code directly.
 */
function formatPhone(
  raw: string,
  cardAddress: string | null | undefined,
  tripDestination: string | undefined,
): { href: string; display: string } {
  const stripped = raw.replace(/\s+/g, "");
  if (stripped.startsWith("+")) {
    return { href: `tel:${stripped}`, display: raw };
  }
  const dialCode = dialCodeFromText(cardAddress) ?? dialCodeFromText(tripDestination);
  if (!dialCode) {
    return { href: `tel:${stripped}`, display: raw };
  }
  // Italy rule: local numbers typically start with 0 (area code); strip it.
  const localNum = dialCode === "+39" && stripped.startsWith("0")
    ? stripped.slice(1)
    : stripped;
  const international = `${dialCode}${localNum}`;
  // Display: show dial code visibly, keep original spacing for readability
  const displayNum = dialCode === "+39" && raw.trimStart().startsWith("0")
    ? raw.trimStart().slice(1)
    : raw;
  return { href: `tel:${international}`, display: `${dialCode} ${displayNum.trim()}` };
}

// ── Time picker helpers ───────────────────────────────────────
/** Convert "HH:MM" or "HH:MM:SS" to the value needed by <input type="time"> ("HH:MM") */
function toInputTime(t: string | null): string {
  if (!t) return "";
  return t.slice(0, 5); // "HH:MM"
}

/** Convert <input type="time"> value ("HH:MM") to DB storage format ("HH:MM:SS") */
function toDbTime(v: string): string {
  return v ? `${v}:00` : "";
}

/**
 * Inline editable time field.
 * The visible face is an editorial label when unset ("Add start time") or the
 * shared-formatter time when set ("9:00 AM") — never the browser's native
 * "--:-- --" empty state. A real <input type="time"> sits collapsed underneath
 * as the click target, so clicking the chip reliably opens the native picker.
 */
/** "09:30" + 90 → "11:00". Wraps past midnight; returns null on bad input. */

const isDirections = (u: string) => u.startsWith("https://www.google.com/maps/dir/");

// ── Note detail (free-form textarea) ─────────────────────────
function NoteDetail({ notes, onSave }: { notes: string; onSave: (v: string) => void }) {
  const [draft, setDraft] = useState(notes);
  // As tall as the words (16 Nov 2026): a fixed 200px box left a two-line note
  // floating over a big empty gap. Grows as you type; three lines when empty.
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [draft]);
  return (
    <textarea
      ref={ref}
      data-testid="note-detail"
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => { if (draft !== notes) onSave(draft); }}
      placeholder="Start writing…"
      rows={3}
      className="w-full min-h-[4.5em] overflow-hidden text-[14px] text-gray-700 placeholder-gray-300 resize-none outline-none bg-transparent leading-relaxed"
    />
  );
}

// ── Inline title editor ───────────────────────────────────────
function TitleEditor({
  value,
  onSave,
  autoEdit = false,
  onDone,
  placeholder,
}: {
  /** A card with no name yet (the week's hour menu, 26 Nov 2026): the box shows, empty, saying this. */
  placeholder?: string;
  value: string;
  onSave: (v: string) => void;
  /** Open as the input (a travel card's ⋯ → Rename, 14 Nov 2026). */
  autoEdit?: boolean;
  onDone?: () => void;
}) {
  const [editing, setEditing] = useState(autoEdit);
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    if (!editing) setDraft(value);
  }, [value, editing]);

  const commit = () => {
    setEditing(false);
    const trimmed = draft.trim();
    if (trimmed && trimmed !== value) onSave(trimmed);
    else setDraft(value);
    onDone?.();
  };

  const blank = value === "" && placeholder != null;
  return editing || blank ? (
    <input
      autoFocus={editing}
      placeholder={placeholder}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") { e.preventDefault(); commit(); }
        if (e.key === "Escape") { setDraft(value); setEditing(false); onDone?.(); }
      }}
      className="w-full text-[19px] font-bold text-gray-900 leading-snug bg-gray-50 rounded-md px-1 py-0.5 outline-none border border-gray-200 focus:border-blue-300"
    />
  ) : (
    <h2
      onClick={() => setEditing(true)}
      className="text-[19px] font-bold text-gray-900 leading-snug cursor-pointer hover:bg-gray-50 rounded-md -mx-1 px-1 py-0.5 transition-colors"
    >
      {value}
    </h2>
  );
}

// ── Main component ─────────────────────────────────────────────
/** The top row's 28px discs, finger-sized without looking it (6 Oct 2026,
 *  taps audit): 44 tall into the header's 12px padding, and only 3px each
 *  side — half the 6px gap — so no disc's target reaches its neighbour. */
const DISC_TARGET = "absolute -inset-x-[3px] -inset-y-2";

export default function CardBottomSheet({ card, onClose, onCardUpdate, onCardDelete, onCardCopied, days, tripDestination, partySize = null, readOnly = false, side = false, stayCheckOut = null, otherStayNights = {}, otherPortDays = {}, addToDay, onOpenCard, askKind = false, run, onRunJoined }: Props) {
  // Every field save reverts on refusal; it also says so now (UX audit,
  // Sep 2026, finding 1). Before, eight sites logged to the console only.
  const { toast } = useToast();
  const supabase = createClient();
  const scrollRef = useRef<HTMLDivElement>(null);
  // The whole flight card scrolls as one (27 Nov 2026): the drag asks whichever element scrolls.
  const dragScrollRef = useRef<HTMLElement | null>(null);
  // Axis lock for the photo hero: a touch starts "pending" and only commits to
  // a vertical sheet drag once the gesture has moved far enough to reveal its
  // intent. A horizontally-dominant swipe releases the sheet entirely so the
  // gallery's native scroll-snap owns it — otherwise a diagonal photo swipe
  // drags the sheet down and >120px of drift dismisses it mid-swipe.

  // Local optimistic state
  // Queued-but-unsent edits are laid over the incoming row on open. The Day
  // view already does this for its list, but the sheet is also opened from the
  // Plan board, whose cards come straight from the cached page payload.
  const [localCard, setLocalCard] = useState<Card>(() => withDetails(applyOverlay("cards", card)));
  const [showDayPicker,     setShowDayPicker]     = useState(false);
  const [showMovePicker,    setShowMovePicker]    = useState(false);
  const [showCopyPicker,    setShowCopyPicker]    = useState(false);
  // Move and Copy used to own a permanent 110px shelf at the bottom of the
  // sheet — a quarter of a phone screen, held for two actions used
  // occasionally, while the notes you opened the card to read got a third.
  const [showCardMenu,      setShowCardMenu]      = useState(false);

  // The hero sizes itself to the screen it is on. 150 is right on a normal
  // phone and greedy on a short one — an SE, or any phone with the keyboard
  // up — where the same 150px is a much larger share of what is left.
  const [photoHeight, setPhotoHeight] = useState(150);
  useEffect(() => {
    // Docked beside the sideways week the screen is a third as tall: half the photo (9 Dec 2026).
    const measure = () => setPhotoHeight(side ? 72 : window.innerHeight < 700 ? 110 : 150);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [side]);
  const [isCopying,         setIsCopying]         = useState(false);
  const [showLinkSheet,     setShowLinkSheet]     = useState(false);
  const [showAttachments,   setShowAttachments]   = useState(false);
  const [showEmptyFields,   setShowEmptyFields]   = useState(false);
  // Opened with no place and no name (26 Nov 2026): the blank card the week's
  // hour menu makes. Only such a card offers its kinds in a row; a card that
  // arrived with a name keeps the pill as its one door to the kind.
  const [startedBlank] = useState(() => {
    const t = (card.details as { title?: unknown } | null)?.title;
    return !card.place && !card.place_id && !(typeof t === "string" && t.trim());
  });
  // A place's card has its own walkthrough (directions, files, Add details).
  useWalkthrough(readOnly ? null : "card", { ready: true, used: false });
  const [isDeleting,        setIsDeleting]        = useState(false);
  const [deleteError,       setDeleteError]       = useState<string | null>(null);
  const [showSubTypePicker, setShowSubTypePicker] = useState(false);
  // The word "Note" as a dropdown (10 Nov 2026): a note becomes a real card.
  const [showNotePicker, setShowNotePicker] = useState(() => {
    const d = card.details as { kind?: unknown; kind_sub?: unknown } | null;
    return askKind && !readOnly && !card.place && !card.place_id && typeof d?.kind === "string" && d.kind !== "note" && !d.kind_sub;
  });
  const [askedKindAtOpen] = useState(showNotePicker);
  const [noteBusy, setNoteBusy] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);
  // Deleted, but the sheet is still up so the undo is under the same thumb
  // that pressed delete. See handleDelete.
  const [justDeleted, setJustDeleted] = useState(false);
  const [linkMergeMessage,  setLinkMergeMessage]  = useState<string | null>(null);
  const [navSheetOpen,      setNavSheetOpen]      = useState(false);
  const [addingToDay,       setAddingToDay]       = useState(false);
  // The remembered directions app (6 Oct 2026, taps audit). Read after mount:
  // localStorage never decides the server render.
  const [navApp,            setNavApp]            = useState<DirectionsApp | null>(null);
  // The leg's mode button sits in the top row and opens the pills in the body (16 Nov 2026).
  const [legModesOpen,      setLegModesOpen]      = useState(false);
  useEffect(() => { setNavApp(readDirectionsApp()); }, []);

  // ── Keyboard escape ────────────────────────────────────────
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [onClose]);

  // ── Body scroll lock ───────────────────────────────────────
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);

  // Drag-to-dismiss lives in useSheetDrag, shared with every other sheet.
  // scrollRef is handed over because this sheet scrolls an inner body under a
  // pinned hero — asking the sheet for its own scrollTop would read 0 forever
  // and claim every downward swipe as a dismissal.
  const drag = useSheetDrag(onClose, dragScrollRef);
  // The time is set in the same quick sheet the agenda's chip opens — one
  // time control everywhere (Brennan, Sep 2026). Start and end are written
  // together so a half-saved pair can never show.
  const [timeOpen, setTimeOpen] = useState(false);
  // Whose pass is showing, on a flight card with several people (27 Nov 2026).
  const [passIndex, setPassIndex] = useState(0);
  const [passViewerAt, setPassViewerAt] = useState<number | null>(null);
  // "Add a connecting flight" lives in the ⋯ on a flight card (27 Nov 2026 mock).
  const [connectFromMenu, setConnectFromMenu] = useState(false);
  const passFileRef = useRef<HTMLInputElement>(null);
  const passFor = useRef(0);
  useEffect(() => { setPassIndex(0); setPassViewerAt(null); setConnectFromMenu(false); }, [card.id]);
  const [stayOpen, setStayOpen] = useState(false);
  const saveTimes = useCallback(async (start: string | null, end: string | null) => {
    const prev = localCard;
    const next = { start_time: start ? toDbTime(start) : null, end_time: end ? toDbTime(end) : null };
    const updated = { ...localCard, ...next };
    setLocalCard(updated);
    onCardUpdate?.(updated);
    const { error } = await queuedUpdate("cards", { id: localCard.id }, next);
    if (error) {
      toast({ message: "Couldn't save the time. Try again." });
      setLocalCard(prev);
      onCardUpdate?.(prev);
    }
  }, [localCard, onCardUpdate, toast]);

  // The hotel picker's Done (17 Nov 2026): check-in day, check-out day and both
  // times in one write. A new check-in day moves the card to that day.
  const saveStay = useCallback(async (v: StayDatesValue) => {
    const prev = localCard;
    const day = (days ?? []).find((d) => d.date === v.checkIn);
    const details = { ...(localCard.details as Record<string, unknown>) };
    if (v.checkOut) details.check_out = v.checkOut; else delete details.check_out;
    const patch = {
      ...(day && day.id !== localCard.day_id ? { day_id: day.id } : {}),
      start_time: v.start ? toDbTime(v.start) : null,
      end_time: v.end ? toDbTime(v.end) : null,
      details,
    };
    const updated = { ...localCard, ...patch } as Card;
    setLocalCard(updated);
    onCardUpdate?.(updated);
    const { error } = await queuedUpdate("cards", { id: localCard.id }, patch);
    if (error) {
      toast({ message: "Couldn't save the dates. Try again." });
      setLocalCard(prev);
      onCardUpdate?.(prev);
    }
  }, [localCard, days, onCardUpdate, toast]);

  // A port's calendar Done (18 Nov 2026): the docking day moves the card, the leaving
  // day becomes nights in port (the old overnight flag is cleared), both times in one write.
  const savePort = useCallback(async (v: StayDatesValue) => {
    const prev = localCard;
    const day = (days ?? []).find((d) => d.date === v.checkIn);
    const nights = v.checkOut ? Math.max(0, Math.round((Date.parse(v.checkOut) - Date.parse(v.checkIn)) / 86_400_000)) : 0;
    const patch = {
      ...(day && day.id !== localCard.day_id ? { day_id: day.id } : {}),
      start_time: v.start ? toDbTime(v.start) : null,
      end_time: v.end ? toDbTime(v.end) : null,
      details: nightsPatch(localCard.details, nights),
    };
    const updated = { ...localCard, ...patch } as Card;
    setLocalCard(updated);
    onCardUpdate?.(updated);
    const { error } = await queuedUpdate("cards", { id: localCard.id }, patch);
    if (error) {
      toast({ message: "Couldn't save the dates. Try again." });
      setLocalCard(prev);
      onCardUpdate?.(prev);
    }
  }, [localCard, days, onCardUpdate, toast]);

  // ── Persistence helpers ───────────────────────────────────
  // OFFLINE — time edits and every other single-column save go through the
  // write queue. When the write can't reach Supabase it is stored and replayed
  // on reconnect, and the optimistic value stands instead of being rolled
  // back. Only a real refusal (RLS, a deleted row) reverts, exactly as before.
  const saveTopLevel = useCallback(
    async (field: string, value: unknown) => {
      const prev = localCard;
      const updated = { ...localCard, [field]: value };
      setLocalCard(updated);
      onCardUpdate?.(updated);

      const { error } = await queuedUpdate("cards", { id: localCard.id }, { [field]: value });

      if (error) {
        console.error("Failed to save", field, error.message);
        toast({ message: "Couldn't save that. Try again." });
        setLocalCard(prev);
        onCardUpdate?.(prev);
      }
    },
    [localCard, onCardUpdate, toast]
  );

  const saveDetails = useCallback(
    async (field: string, value: unknown) => {
      // "__top__" prefix routes to a top-level column update instead
      if (field.startsWith("__top__")) {
        return saveTopLevel(field.replace("__top__", ""), value);
      }

      const prev = localCard;
      // Swiped to someone other than the first person: their seat, confirmation and notes are theirs.
      const person = passIndex > 0 && isPersonField(field) && travellersOf(localCard.details as Record<string, unknown>).length > 1;
      const newDetails = (person
        ? withPersonField(localCard.details as Record<string, unknown>, passIndex, field as "seat", (value as string | null) ?? null)
        : { ...localCard.details, [field]: value }) as Card["details"];
      const updated = { ...localCard, details: newDetails };
      setLocalCard(updated);
      onCardUpdate?.(updated);

      // Covers the checklist too — CardChecklist hands the WHOLE array back
      // through this same door, so a tick made offline is queued as one
      // `details` patch and replays intact.
      const { error } = await queuedUpdate("cards", { id: localCard.id }, { details: newDetails });

      if (error) {
        console.error("Failed to save details.", field, error.message);
        toast({ message: "Couldn't save that. Try again." });
        setLocalCard(prev);
        onCardUpdate?.(prev);
      }
    },
    [localCard, onCardUpdate, saveTopLevel, toast, passIndex]
  );

  // ── Travel leg (7 Oct 2026, mock d13) ─────────────────────────
  // Several details keys in one write (from + mode + a named title), which
  // saveDetails' one-field-at-a-time closure would lose to itself.
  const saveDetailsPatch = useCallback(
    async (next: Record<string, unknown>) => {
      const prev = localCard;
      const updated = { ...localCard, details: next as Card["details"] };
      setLocalCard(updated);
      onCardUpdate?.(updated);
      const { error } = await queuedUpdate("cards", { id: localCard.id }, { details: next });
      if (error) {
        console.error("Failed to save the leg.", error.message);
        toast({ message: "Couldn't save that. Try again." });
        setLocalCard(prev);
        onCardUpdate?.(prev);
      }
    },
    [localCard, onCardUpdate, toast]
  );
  // A boarding pass for one person (27 Nov 2026): kept in card-attachments under the
  // journey's folder, named on that person in details.travellers.
  const addBoardingPass = useCallback(async (i: number, file: File) => {
    const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const path = `${localCard.trip_id}/${localCard.id}/pass-${Date.now()}-${safe}`;
    const { error } = await supabase.storage.from("card-attachments").upload(path, file, { contentType: file.type || "application/octet-stream" });
    if (error) { toast({ message: "Couldn't add that boarding pass. Try again." }); return; }
    await saveDetailsPatch(withBoardingPass(localCard.details as Record<string, unknown>, i, { path, name: file.name, type: file.type || null }));
    toast({ message: "Boarding pass added" });
  }, [localCard, saveDetailsPatch, supabase, toast]);
  const removeBoardingPass = useCallback(async (i: number) => {
    const bp = travellersOf(localCard.details as Record<string, unknown>)[i]?.boarding_pass;
    await saveDetailsPatch(withBoardingPass(localCard.details as Record<string, unknown>, i, null));
    // The file goes too; a refusal only leaves an unused file behind.
    if (bp) supabase.storage.from("card-attachments").remove([bp.path]).then(({ error }) => { if (error) console.error("[boarding pass] file not removed", error.message); });
  }, [localCard, saveDetailsPatch, supabase]);

  // A transit place, or any place once the card says how you travel (10 Nov 2026).
  const legCapable = cardLegCapable(localCard);
  const legFrom = readFrom(localCard.details);
  // The simpler travel card (14 Nov 2026, approved mock D): a leg with a start
  // drops what belongs to a place (photo, rating, heart, website, call, link,
  // the type pill) and its separate title. The From and To rows are the top of
  // the card; the time sits with the travel times; Rename and Change type live
  // behind the ⋯. A transit card with no start yet keeps the place layout.
  const legCard = isTravelLeg(localCard) && !!localCard.place;
  // The boarding-pass flight card (19 Nov 2026, approved mocks): a flight that
  // names both airports drops the photo, rating, heart, website, call and link
  // pin; its top is the pass (FlightPass). The landing card of a two-card flight
  // (Tuscany's placeholders) keeps the place layout: the pass is on the takeoff.
  const flightish = !legCard && isPassFlight(localCard.details, localCard.place?.sub_type);
  const [flightsVersion, setFlightsVersion] = useState(0);
  // A hotel reads the journey's flights too (27 Nov 2026, lib/stays/flightGap): landing well before
  // check-in, or flying well after check-out, gets one orange line on the card.
  const hotelish = localCard.place?.sub_type === "hotel" && !!localCard.day_id;
  const tripFlights = useTripFlights(localCard.trip_id, flightish || hotelish, flightsVersion);
  const hotelGaps = useMemo(() => {
    if (!hotelish || !days?.length || !tripFlights.length) return null;
    const d = (localCard.details ?? {}) as { check_out?: unknown; check_out_date?: unknown };
    const iso = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
    const checkInDate = days.find((x) => x.id === localCard.day_id)?.date;
    if (!checkInDate) return null;
    return stayGaps(days, tripFlights, {
      checkInDate, checkInTime: localCard.start_time,
      checkOutDate: iso(d.check_out) ?? iso(d.check_out_date) ?? iso(stayCheckOut), checkOutTime: localCard.end_time,
    });
  }, [hotelish, days, tripFlights, localCard.details, localCard.day_id, localCard.start_time, localCard.end_time, stayCheckOut]);
  const flightCards = flightish ? [...tripFlights.filter((c) => c.id !== localCard.id), localCard] : [];
  const flightSpan = flightish && days ? flightsInAir(days, flightCards).find((s) => s.card.id === localCard.id || s.landing?.id === localCard.id) : undefined;
  const passOn = flightish && flightSpan?.landing?.id !== localCard.id;
  const passView = passOn ? flightPass(localCard, days?.find((d) => d.id === localCard.day_id)?.date ?? null, flightSpan?.landing?.start_time ?? null) : null;
  const passConn = passOn && days ? connectionsOf(days, flightCards, localCard.id) : null;
  // A flight card scrolls as one; every other card scrolls its body under the pinned top.
  useEffect(() => { dragScrollRef.current = wholeScroll ? drag.sheetRef.current : scrollRef.current; });
  // The rental voucher (19 Nov 2026, approved mock): a rental car card reads like the voucher, pick-up → drop-off (CarVoucher).
  const carOn = !legCard && isRentalCar(localCard.place?.sub_type);
  const tripRentals = useTripRentals(localCard.trip_id, carOn);
  const dateOfDay = (id: string | null) => days?.find((x) => x.id === id)?.date ?? null;
  const voucher = carOn ? rentalVoucher(localCard, dateOfDay(localCard.day_id), [...tripRentals.filter((c) => c.id !== localCard.id), localCard].map((c) => ({ card: c, date: dateOfDay(c.day_id) }))) : null;
  // The cruise cards (5 Dec 2026, approved mock v2; components/cards/CruiseCard): boarding and getting off.
  const cruiseAs = !legCard && !passOn && !carOn ? cruiseRole(localCard) : null;
  const tripCruise = useTripCruise(localCard.trip_id, !!cruiseAs);
  const noPhoto = legCard || passOn || carOn || !!cruiseAs;
  // The whole sheet scrolls as one, like the flight pass (5 Dec 2026, Brennan: on a phone the cruise card
  // filled the fixed top and left the scrolling part "you could barely see"; at 660 px it was gone).
  const wholeScroll = passOn || !!cruiseAs || side; // docked: the photo and header scroll away too (9 Dec 2026)
  // Getting to the airport / getting home (19 Nov 2026, approved mock; components/cards/HomeLeg):
  // only on a flight from or to your home airport, only for you.
  const home = useHome(passOn && !readOnly);
  const homeLegRole = home && passOn ? homeRole(localCard.details, home.airport) : null;
  const homeDriveMins = home ? savedDrive(localCard.details, home.key) : null;
  const homeAsked = useRef(false);
  useEffect(() => {
    if (!home || !homeLegRole || homeDriveMins != null || readOnly || homeAsked.current) return;
    homeAsked.current = true;
    void measureHomeDrive(localCard, home, days?.find((d) => d.id === localCard.day_id)?.date ?? null).then((h) => { if (h) void saveDetails("home_drive", h); });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [home, homeLegRole, homeDriveMins, readOnly]);
  const homeLegPlan = homeLegRole && passView ? homePlan(homeLegRole, localCard.details, passView.departs, passView.arrives, homeDriveMins) : null;
  const [renaming, setRenaming] = useState(false);
  // Phone vs desktop (16 Nov 2026): on the phone the ⋯ keeps only what you use
  // on the trip. Move / Repeat / Take off / Rename / Change type stay on desktop.
  const [desktop, setDesktop] = useState(false);
  useEffect(() => {
    const mq = typeof window !== "undefined" && window.matchMedia ? window.matchMedia("(min-width: 768px)") : null;
    if (!mq) return;
    const on = () => setDesktop(mq.matches);
    on(); mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);
  // After a new To: re-time on the next travel times, and ask about the note,
  // which was written for the old place (14 Nov 2026). Never cleared unasked.
  const retimeAfterTo = useRef(false);
  const [staleNoteFor, setStaleNoteFor] = useState<string | null>(null);
  // Last night's stay, offered as the start of a transit card that has none.
  const legSuggestion = useDefaultFrom(localCard.trip_id, localCard.day_id, legCapable && !readOnly);
  // The From / To editor's lists (14 Nov 2026): fetched when it first opens.
  const [editorUsed, setEditorUsed] = useState(false);
  const routeCards = useRouteCards(localCard.trip_id, editorUsed);
  // The header's "From Lusaka · change" opens the search at the top of the
  // body (7 Oct 2026, mock t05); picking a start closes it.
  // Which end's search is open: From or To (12 Nov 2026, the From / To rows).
  const [legOpen, setLegOpen] = useState<"from" | "to" | null>(null);
  const legFromOpen = legOpen === "from";
  // An older leg's From has a place_id but no address saved: read it once.
  const [fromAddress, setFromAddress] = useState<string | null>(null);
  useEffect(() => {
    setFromAddress(null);
    if (!legCapable || !legFrom || legFrom.address || !legFrom.place_id) return;
    let off = false;
    supabase.from("places").select("address").eq("id", legFrom.place_id).maybeSingle()
      .then(({ data }) => { if (!off && data?.address) setFromAddress(data.address as string); });
    return () => { off = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [legCapable, legFrom?.place_id, legFrom?.address]);

  // Car and transit times for this From / To (lib/travel/estimate): asked once
  // per pair, kept on the card, so reopening it costs nothing.
  // A run still made of separate cards shows as one (28 Nov 2026): its legs, to the last card's place.
  const runOn = !!run && run.length > 1 && run[0].id === localCard.id && !readLegs(localCard.details);
  const runEnd = runOn ? run![run!.length - 1] : null;
  const wayLegs = readLegs(localCard.details) ?? (runOn ? runLegs(run!, (c) => legDestTitle(c as Card)) : null);
  const endPlace = runEnd?.place ?? localCard.place;
  const toPt = endPlace?.lat != null && endPlace?.lng != null ? { lat: endPlace.lat, lng: endPlace.lng } : null;
  // The run's estimate is for its whole trip, so it is held here until a way is picked.
  const [runEstimate, setRunEstimate] = useState<LegEstimate | null>(null);
  const legEstimate = legCapable ? (runOn ? runEstimate : readEstimate(localCard.details, legFrom, toPt)) : null;
  // One travel row on the simpler card: once Google has said how this trip can
  // be made, its car / transit pills ARE the choices (Brennan, 14 Nov 2026: "you
  // can't take a ferry across land in Italy"), so no caption and no four-mode
  // list. A tour's own words ("Overland truck") keep their caption.
  // Drive, park, walk (14 Nov 2026, step 3): the car park saved by Add travel.
  const legPark = legCard ? readPark(localCard.details) : null;
  const legMerged = legCard && (!!legEstimate || !!legPark) && !(localCard.details as { mode_label?: unknown } | null)?.mode_label;
  const asked = useRef<string | null>(null);
  useEffect(() => {
    // An estimate saved before the ways existed is asked for again, once (it has no legs).
    if (readOnly || !legCapable || !legFrom || !toPt || (legEstimate && legEstimate.ways)) return;
    const k = `${legFrom.lat},${legFrom.lng}>${toPt.lat},${toPt.lng}`;
    if (asked.current === k) return;
    asked.current = k;
    const date = days?.find((d) => d.id === localCard.day_id)?.date ?? null;
    const hour = localCard.start_time ? Number(localCard.start_time.slice(0, 2)) : 9;
    fetch("/api/travel/estimate", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ from: { lat: legFrom.lat, lng: legFrom.lng }, to: toPt, date, hour, fromTitle: legFrom.title, toTitle: runEnd ? legDestTitle(runEnd) : legDestTitle(localCard) }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((est: LegEstimate | null) => {
        if (!est || (est.drive == null && est.transit == null)) return;
        if (runOn) { setRunEstimate(est); return; }
        setLocalCard((cur) => {
          const next = { ...cur, details: { ...(cur.details as Record<string, unknown>), estimate: est } as Card["details"] } as Card;
          const patch: Record<string, unknown> = { details: next.details };
          // A new To moves the end time to the new trip (Brennan, 14 Nov 2026: the
          // Rome drive kept the farm's 9:40 – 10:40). The way already set, if
          // Google has it; else the drive.
          if (retimeAfterTo.current && cur.start_time) {
            const m = readMode(cur.details);
            const mins = m && m !== "drive" && est.via === m && est.transit != null ? est.transit : (est.drive ?? est.transit);
            if (mins != null) { patch.end_time = toDbTime(endAfter(cur.start_time, planMinutes(mins))); next.end_time = patch.end_time as string; }
          }
          retimeAfterTo.current = false;
          void queuedUpdate("cards", { id: cur.id }, patch);
          onCardUpdate?.(next);
          return next;
        });
      })
      .catch(() => { /* no times: the row just doesn't show */ });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readOnly, legCapable, legFrom?.lat, legFrom?.lng, toPt?.lat, toPt?.lng, !!legEstimate?.ways]);

  // A tap on a way (28 Nov 2026): its legs into this one card, the end time moved to fit, one write.
  // A run of separate cards is joined: this card goes to the run's last place, the others are
  // archived (the day view's toast offers Undo).
  const applyWay = useCallback(async (way: Way) => {
    const prev = localCard;
    const details = { ...(localCard.details as Record<string, unknown>) } as Record<string, unknown>;
    details.mode = cardModeOf(way.legs);
    details.way = way.kind;
    delete details.mode_label;
    if (way.legs.length > 1) { details.legs = way.legs; delete details.park; } else delete details.legs;
    if (legEstimate) details.estimate = legEstimate;
    const patch: Record<string, unknown> = { details };
    if (localCard.start_time) patch.end_time = toDbTime(endAfter(localCard.start_time, planMinutes(way.mins)));
    let gone: Card[] = [];
    let place = localCard.place;
    if (runOn && runEnd) {
      gone = run!.slice(1);
      patch.place_id = runEnd.place_id;
      place = runEnd.place;
      const withNewTo = withTo(details, legDestTitle(runEnd));
      Object.assign(details, withNewTo);
      // Every card's notes come along.
      const notes = run!.map((c) => (c.details as { notes?: unknown } | null)?.notes).filter((n): n is string => typeof n === "string" && !!n.trim());
      if (notes.length) details.notes = Array.from(new Set(notes)).join("\n\n");
    }
    const updated = { ...localCard, ...patch, place } as Card;
    setLocalCard(updated);
    onCardUpdate?.(updated);
    const { error } = await queuedUpdate("cards", { id: localCard.id }, patch);
    if (error) { toast({ message: "Couldn't save that. Try again." }); setLocalCard(prev); onCardUpdate?.(prev); return; }
    if (gone.length) {
      for (const g of gone) await queuedUpdate("cards", { id: g.id }, { archived: true });
      onRunJoined?.(updated, prev, gone);
    }
  }, [localCard, legEstimate, runOn, runEnd, run, onCardUpdate, onRunJoined, toast]);

  // A tap on a time: that mode, and the end time moved to fit. One write.
  const applyEstimate = useCallback(async (mode: LegMode, mins: number) => {
    const prev = localCard;
    const details = { ...(localCard.details as Record<string, unknown>), mode } as Record<string, unknown>;
    if (mode !== readMode(localCard.details)) delete details.mode_label;
    delete details.legs; delete details.way;
    const patch: Record<string, unknown> = { details };
    if (localCard.start_time) patch.end_time = toDbTime(endAfter(localCard.start_time, planMinutes(mins)));
    const updated = { ...localCard, ...patch } as Card;
    setLocalCard(updated);
    onCardUpdate?.(updated);
    const { error } = await queuedUpdate("cards", { id: localCard.id }, patch);
    if (error) { toast({ message: "Couldn't save that. Try again." }); setLocalCard(prev); onCardUpdate?.(prev); }
  }, [localCard, onCardUpdate, toast]);

  // A new To: import the picked place (enriched, deduped), point the card at
  // it; a named A → B title takes the new B. The card stays a leg: with no
  // mode yet it becomes a drive, since a restaurant can't be "transit".
  // A new To ends at a travel end of its own (components/cards/travelEnd, 14
  // Nov 2026), as Add travel does: a picked villa or restaurant is never
  // retyped, and one of your places (no Google id) works as well as Google's.
  const handleLegTo = useCallback(async (to: LegFrom) => {
    setLegOpen(null);
    try {
      const user = await getAuthUser(supabase);
      if (!user) throw new Error("auth");
      const placeId = await travelEnd(supabase, user.id, to);
      const placeRow = {
        id: placeId, title: to.title, type: "logistics", sub_type: "transit", lat: to.lat, lng: to.lng,
        address: to.address ?? null, google_place_id: to.google_place_id ?? null, cover_image_url: null, rating: null, price_level: null,
      };
      const details = withTo(localCard.details, placeRow.title as string);
      if (!readMode(details)) details.mode = "drive";
      // The old car park and the old times belonged to the old place.
      delete details.park; delete details.legs; delete details.way;
      retimeAfterTo.current = true;
      const note = (localCard.details as { notes?: unknown } | null)?.notes;
      if (typeof note === "string" && note.trim()) setStaleNoteFor(legDestTitle(localCard));
      const { error } = await supabase.from("cards").update({ place_id: placeId, details }).eq("id", localCard.id);
      if (error) throw new Error("card");
      const updated = { ...localCard, place_id: placeId, place: placeRow, details } as Card;
      setLocalCard(updated);
      onCardUpdate?.(updated);
    } catch {
      toast({ message: "Couldn't change where this goes. Try again." });
    }
  }, [localCard, onCardUpdate, supabase, toast]);

  // A new From: the old car park and times go with it, as for a new To.
  const handleLegFrom = useCallback((f: LegFrom) => {
    setLegOpen(null);
    const details = withFrom(localCard.details, f);
    delete details.park; delete details.legs; delete details.way;
    retimeAfterTo.current = true;
    void saveDetailsPatch(details);
  }, [localCard.details, saveDetailsPatch]);

  // ⇅ in the editor: the To becomes the From and the other way round; a named
  // "A → B" reads "B → A"; the times follow on the next travel times.
  const swapLeg = useCallback(async () => {
    const p = localCard.place;
    if (!legFrom || !p || p.lat == null || p.lng == null) return;
    setLegOpen(null);
    try {
      const user = await getAuthUser(supabase);
      if (!user) throw new Error("auth");
      const newFrom: LegFrom = { title: legDestTitle(localCard), lat: p.lat, lng: p.lng, ...(localCard.place_id ? { place_id: localCard.place_id } : {}), ...(p.address ? { address: p.address } : {}) };
      const placeId = await travelEnd(supabase, user.id, legFrom);
      const details: Record<string, unknown> = { ...(localCard.details as Record<string, unknown>), from: newFrom };
      delete details.park; delete details.legs; delete details.way;
      if (details.named === true && typeof details.title === "string" && details.title.includes("→")) details.title = `${newFrom.title} → ${legFrom.title}`;
      retimeAfterTo.current = true;
      const { error } = await supabase.from("cards").update({ place_id: placeId, details }).eq("id", localCard.id);
      if (error) throw new Error("card");
      const placeRow = { id: placeId, title: legFrom.title, type: "logistics", sub_type: "transit", lat: legFrom.lat, lng: legFrom.lng, address: legFrom.address ?? null, google_place_id: legFrom.google_place_id ?? null, cover_image_url: null, rating: null, price_level: null };
      const updated = { ...localCard, place_id: placeId, place: placeRow, details } as unknown as Card;
      setLocalCard(updated);
      onCardUpdate?.(updated);
    } catch {
      toast({ message: "Couldn't swap them. Try again." });
    }
  }, [legFrom, localCard, onCardUpdate, supabase, toast]);


  // ── "We loved this" ──────────────────────────────────────────
  // Lives on the PLACE, not the card: you loved the restaurant, not the
  // Tuesday you ate at it, so every card pointing at it inherits the mark.
  // Optimistic, and the whole card reverts if the write is refused.
  const toggleLoved = useCallback(async () => {
    const p = localCard.place;
    if (!p || !localCard.place_id) return;

    const prev    = localCard;
    const next    = !p.loved;
    const lovedAt = next ? new Date().toISOString() : null;
    const updated: Card = {
      ...localCard,
      place: { ...p, loved: next, loved_at: lovedAt },
    };
    setLocalCard(updated);
    onCardUpdate?.(updated);

    const { error } = await supabase
      .from("places")
      .update({ loved: next, loved_at: lovedAt })
      .eq("id", localCard.place_id);

    if (error) {
      console.error("Failed to save loved on places", error.message);
      toast({ message: "Couldn't save that. Try again." });
      setLocalCard(prev);
      onCardUpdate?.(prev);
    }
  }, [localCard, onCardUpdate, supabase, toast]);

  // ── Recommended by ───────────────────────────────────────────
  // The map's add flow writes this at save time; this makes it editable after
  // the fact. Clearing it DELETES the key rather than writing null, matching
  // MapPinPopup — the pin styling reads `!!details.recommended_by`.
  const saveRecommendedBy = useCallback(
    async (value: string) => {
      const trimmed = value.trim();
      const prev = localCard;
      const newDetails = { ...localCard.details } as Record<string, unknown>;
      if (trimmed) newDetails.recommended_by = trimmed;
      else delete newDetails.recommended_by;

      const updated = { ...localCard, details: newDetails as Card["details"] };
      setLocalCard(updated);
      onCardUpdate?.(updated);

      const { error } = await supabase
        .from("cards")
        .update({ details: newDetails })
        .eq("id", localCard.id);

      // The place's other card on this journey holds the same name (lib/recommendedBy).
      if (!error) void syncRecommendedBy(supabase, localCard, trimmed);
      if (error) {
        console.error("Failed to save recommended_by", error.message);
        toast({ message: "Couldn't save that. Try again." });
        setLocalCard(prev);
        onCardUpdate?.(prev);
      }
    },
    [localCard, onCardUpdate, supabase, toast],
  );

  // ── Checklist ────────────────────────────────────────────────
  // The panel hands back the WHOLE array every time — order is meaning here,
  // so there is no per-item write to get out of sequence. Goes through the
  // ordinary details save, which is optimistic and reverts the card if the
  // write is refused; the panel re-seeds itself from that revert.
  const saveChecklist = useCallback(
    (items: ChecklistItem[]) => { void saveDetails("checklist", items); },
    [saveDetails],
  );

  // ── Note → a real card (10 Nov 2026) ─────────────────────────
  // Import the picked Google place (enriched, deduped per user), point the
  // card at it, and rewrite details: notes kept, the note title dropped, a
  // Drive/Train becoming a leg from last night's stay. Time and day untouched.
  const noteFrom = useDefaultFrom(localCard.trip_id, localCard.day_id, localCard.place == null && !readOnly);
  const handleNoteConvert = useCallback(async (kind: NoteKind, googlePlaceId: string) => {
    setNoteBusy(true);
    setNoteError(null);
    try {
      const res = await fetch("/api/places/bulk-import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // The exact kind picked on the note wins (a note typed "Car rental" files the place as one).
        body: JSON.stringify((noteDefaults(localCard.details) ?? kind.defaults)
          ? { google_place_ids: [googlePlaceId], defaults: noteDefaults(localCard.details) ?? kind.defaults }
          : { google_place_ids: [googlePlaceId] }),
      });
      const out = res.ok ? await res.json() : null;
      const placeId: string | undefined = out?.imported?.[0]?.place_id;
      if (!placeId) throw new Error("import");
      const { data: placeRow, error: placeErr } = await supabase.from("places").select("*").eq("id", placeId).single();
      if (placeErr || !placeRow) throw new Error("place");
      const details = convertedDetails(localCard.details as Record<string, unknown>, kind, noteFrom);
      const { error: cardErr } = await supabase.from("cards").update({ place_id: placeId, details }).eq("id", localCard.id);
      if (cardErr) throw new Error("card");
      const updated = { ...localCard, place_id: placeId, place: placeRow, details } as Card;
      setLocalCard(updated);
      onCardUpdate?.(updated);
      setShowNotePicker(false);
    } catch {
      setNoteError("Couldn't add that place. Try again.");
    } finally {
      setNoteBusy(false);
    }
  }, [localCard, noteFrom, onCardUpdate, supabase]);

  const handleNoteKind = useCallback((kind: NoteKind) => {
    setShowNotePicker(false);
    setNoteError(null);
    void saveDetailsPatch(withNoteKind(localCard.details as Record<string, unknown>, kind.key));
  }, [localCard.details, saveDetailsPatch]);

  // ── Link place from map — repoint the card to the selected place ─
  // Clean relink: set place_id to the selected pin's place. If the card
  // already pointed at a different place, this replaces it. Nothing else
  // (day_id, status, position, details) is touched.
  const handleLinkPlace = useCallback(async (place: Card) => {
    setShowLinkSheet(false);

    const updated: Card = {
      ...localCard,
      place_id: place.place_id,
      place:    place.place,
    };

    setLocalCard(updated);
    onCardUpdate?.(updated);
    setLinkMergeMessage("Linked!");
    setTimeout(() => setLinkMergeMessage(null), 3000);

    await supabase.from("cards").update({
      place_id: place.place_id,
    }).eq("id", localCard.id);
  }, [localCard, onCardUpdate, supabase]);

  // ── Delete card ──────────────────────────────────────────────
  const handleDelete = useCallback(async () => {
    setIsDeleting(true);
    const { error } = await queuedDelete("cards", { id: localCard.id });
    setIsDeleting(false);
    if (error) {
      setDeleteError("Couldn't delete — please try again.");
      setTimeout(() => setDeleteError(null), 3000);
      return;
    }
    // The host removes the card and raises the undo toast, which is z-[80]
    // against this sheet's z-60 — it was always drawn ON TOP, and the only
    // reason it was never usable from here is that the sheet closed itself the
    // instant delete succeeded, dropping the traveller onto the board with the
    // undo somewhere behind them (Brennan, Sep 7 2026).
    //
    // So: hold the sheet open for the toast's own six seconds. Undo lands
    // where the finger already is. The sheet closes afterwards either way — if
    // it was undone, the card is back on the board to be reopened; if it was
    // not, there is nothing here to show.
    onCardDelete?.(localCard.id);
    setJustDeleted(true);
  }, [localCard.id, onCardDelete, supabase]);

  useEffect(() => {
    if (!justDeleted) return;
    const t = setTimeout(onClose, 6000);
    return () => clearTimeout(t);
  }, [justDeleted, onClose]);

  // ── Take off this day ────────────────────────────────────────
  // The card leaves the day and the place stays saved (a saved copy is written
  // if none exists). From the host's point of view this is a delete, so the
  // host's six-second undo covers it. Before this, the only way off a day on a
  // phone was deleting the card outright (click audit, batch 5).
  const handleUnschedule = useCallback(async () => {
    setIsDeleting(true);
    const { ok, created } = await unscheduleCard(supabase, localCard);
    setIsDeleting(false);
    if (!ok) {
      setDeleteError("Couldn't take it off the day — please try again.");
      setTimeout(() => setDeleteError(null), 3000);
      return;
    }
    // Said as a take-off, so the host's toast doesn't call it a delete (6 Oct 2026, taps audit).
    onCardDelete?.(localCard.id, { savedId: created?.id ?? null });
    onClose();
  }, [localCard, onCardDelete, onClose, supabase]);

  // ── Assign to day ─────────────────────────────────────────
  const handleAssignToDay = useCallback(
    async (day: Day) => {
      setShowDayPicker(false);
      const prev = localCard;
      const updated = { ...localCard, day_id: day.id, status: "in_itinerary" as Card["status"] };
      setLocalCard(updated);
      onCardUpdate?.(updated);

      const { error } = await supabase
        .from("cards")
        .update({ day_id: day.id, status: "in_itinerary" })
        .eq("id", localCard.id);

      if (error) {
        console.error("Failed to assign to day", error.message);
        toast({ message: "Couldn't save that. Try again." });
        setLocalCard(prev);
        onCardUpdate?.(prev);
      }
    },
    [localCard, onCardUpdate, supabase, toast],
  );

  // ── Move to different day (in_itinerary) ─────────────────────
  const handleMoveToDay = useCallback(
    async (day: Day) => {
      setShowMovePicker(false);
      if (day.id === localCard.day_id) return;
      const prev = localCard;
      const updated = { ...localCard, day_id: day.id };
      setLocalCard(updated);
      onCardUpdate?.(updated);

      const { error } = await supabase
        .from("cards")
        .update({ day_id: day.id })
        .eq("id", localCard.id);

      if (error) {
        console.error("Failed to move to day", error.message);
        toast({ message: "Couldn't save that. Try again." });
        setLocalCard(prev);
        onCardUpdate?.(prev);
        return;
      }
      // Say where it went, with Undo back to the original day, time and
      // position — the move used to close the sheet in silence (7 Oct 2026, taps audit).
      toast({
        // "Wed 25", the month only when the journey spans months (7 Oct 2026, re-audit).
        message: `Moved to ${dayChip(day.date, spansMonths((days ?? []).map((d) => d.date)))}`,
        undo: async () => {
          const { error: undoError } = await queuedUpdate("cards", { id: prev.id }, {
            day_id: prev.day_id, start_time: prev.start_time, end_time: prev.end_time, position: prev.position,
          });
          if (undoError) { toast({ message: "Couldn't move it back. Try again." }); return; }
          onCardUpdate?.(prev);
        },
      });
      // The card is now on another day; the sheet closes the way the map
      // popup's "Add to day" does, instead of staying open on a card that has
      // left the column you were looking at.
      onClose();
    },
    [localCard, onCardUpdate, onClose, supabase, toast, days],
  );

  // ── Repeat on other days (27 Sep 2026) ─────────────────────
  // Copy to every ticked day at once — a day camp is the same card on each
  // weekday. One toast, one Undo for the lot.
  const handleRepeat = useCallback(
    async (targets: Day[]) => {
      setShowCopyPicker(false);
      if (isCopying || targets.length === 0) return;
      setIsCopying(true);
      const made: Card[] = [];
      for (const day of targets) {
        if (day.id === localCard.day_id) continue;
        const created = await scheduleCardOnDay(supabase, {
          tripId: localCard.trip_id, dayId: day.id, placeId: localCard.place_id, place: localCard.place ?? null,
          details: localCard.details, startTime: localCard.start_time, endTime: localCard.end_time, sourceUrl: localCard.source_url,
        });
        if (created) { made.push(created); onCardCopied?.(created); }
      }
      setIsCopying(false);
      const missed = targets.length - made.length;
      toast({
        duration: 12000,
        message: missed ? `On ${made.length} more ${made.length === 1 ? "day" : "days"}; ${missed} couldn't be added` : `On ${made.length} more ${made.length === 1 ? "day" : "days"}`,
        undo: made.length ? async () => {
          for (const c of made) { await queuedDelete("cards", { id: c.id }); onCardDelete?.(c.id); }
        } : undefined,
      });
    },
    [localCard, isCopying, onCardCopied, onCardDelete, supabase, toast],
  );

  // ── Type + sub-type change ─────────────────────────────────
  const handleTypeAndSubTypeChange = useCallback(
    async (newType: string, newSubType: string) => {
      setShowSubTypePicker(false);
      const prev = localCard;
      const updated: Card = {
        ...localCard,
        place: localCard.place
          ? { ...localCard.place, type: newType as Place["type"], sub_type: newSubType }
          : localCard.place,
      };
      setLocalCard(updated);
      onCardUpdate?.(updated);

      if (localCard.place_id) {
        // A place other cards use gets its own copy for this card (19 Nov 2026): retyping a
        // "Dinner at the villa" card had turned Villa Zambaldi itself into a restaurant,
        // and the check-in, check-out and stay with it.
        // Only a booking's place (a stay, a rental desk, a port) forks: correcting an ordinary
        // place's kind ("it's a theme park") should reach the saved pin and every scheduled copy.
        if (isBookingPlace(localCard.place?.sub_type) && await placeShared(supabase, localCard.place_id, localCard.id)) {
          const own = await forkPlace(supabase, localCard.place_id, { type: newType, sub_type: newSubType });
          if (own) {
            const moved: Card = { ...updated, place_id: own.id, place: { ...(updated.place as Place), ...own } };
            setLocalCard(moved);
            onCardUpdate?.(moved);
            const { error: cardErr } = await queuedUpdate("cards", { id: localCard.id }, { place_id: own.id });
            if (!cardErr) return;
          }
          toast({ message: "Couldn't save that. Try again." });
          setLocalCard(prev);
          onCardUpdate?.(prev);
          return;
        }
        const { error: placeErr } = await supabase
          .from("places")
          .update({ type: newType, sub_type: newSubType })
          .eq("id", localCard.place_id);
        if (placeErr) {
          console.error("Failed to save type/sub_type on places", placeErr.message);
          toast({ message: "Couldn't save that. Try again." });
          setLocalCard(prev);
          onCardUpdate?.(prev);
        }
      }
    },
    [localCard, onCardUpdate, supabase, toast],
  );

  const saveTitle = useCallback(
    async (value: string) => {
      // A place other cards use keeps its name; this card takes the new one as its own (19 Nov 2026).
      if (localCard.place_id && await placeShared(supabase, localCard.place_id, localCard.id)) {
        void saveDetailsPatch({ ...(localCard.details as Record<string, unknown>), title: value, named: true });
        return;
      }
      const prev = localCard;
      const updated: Card = {
        ...localCard,
        place: localCard.place ? { ...localCard.place, title: value } : localCard.place,
      };
      setLocalCard(updated);
      onCardUpdate?.(updated);

      if (localCard.place_id) {
        const { error: placeErr } = await supabase
          .from("places")
          .update({ title: value })
          .eq("id", localCard.place_id);
        if (placeErr) {
          console.error("Failed to save title on places", placeErr.message);
          toast({ message: "Couldn't save that. Try again." });
          setLocalCard(prev);
          onCardUpdate?.(prev);
        }
      }
    },
    [localCard, onCardUpdate, supabase, toast, saveDetailsPatch],
  );

  // ── Derived display values ─────────────────────────────────
  const place     = localCard.place ?? null;
  const isNote    = place == null;
  const det       = localCard.details as Record<string, unknown>;
  const noteSnippet = isNote ? (det?.notes as string | undefined) : undefined;
  const displayTitle = cardTitle(localCard) === UNTITLED_NOTE && noteSnippet ? noteSnippet.slice(0, 60) : cardTitle(localCard); // "A note", was "(untitled note)" (6 Oct 2026, delight audit)
  // Where the directions go. The place's own Google id first, so the route
  // lands on the right door (6 Oct 2026, taps audit).
  const navTarget = {
    placeName: place?.title ?? displayTitle,
    placeId: place?.google_place_id ?? (det?.place_id as string | undefined) ?? null,
    lat: place?.lat ?? null,
    lng: place?.lng ?? null,
    address: place?.address ?? null,
  };
  // Unlinked cards default to a muted note accent
  const noteKind  = isNote ? readNoteKind(localCard.details) : null;
  const accent    = isNote
    ? (noteKind?.cardType ? (TYPE_ACCENT[noteKind.cardType] ?? TYPE_ACCENT.logistics) : { dot: "bg-gray-300", bg: "bg-gray-50", text: "text-gray-500" })
    : (TYPE_ACCENT[place.type] ?? TYPE_ACCENT.logistics);
  const typeLabel = isNote
    ? (noteKind?.label ?? "Note")
    : ((place.sub_type ? SUB_TYPE_LABEL[place.sub_type] : undefined) ??
       SUB_TYPE_OPTIONS[place.type]?.[0]?.label ??
       place.type);
  const rating  = legCard ? null : (place?.rating ?? null);
  // Prefer the embedded place (world facts); fall back to card.details for
  // cards saved before the place row carried these fields (transitional).
  const rawPhone = place?.phone ?? (typeof det?.phone === "string" ? (det.phone as string) : null);
  const phone    = rawPhone
    ? formatPhone(rawPhone, place?.address ?? null, tripDestination)
    : null;
  const website = place?.website ?? (typeof det?.website === "string" ? (det.website as string) : null);
  const weekdayText = readWeekdayText(place?.hours);

  // Shut by default; opening it is a deliberate lookup.
  const [hoursOpen, setHoursOpen] = useState(false);

  // The line for the day this card sits on — "Tuesday: 9:00 AM – 6:00 PM" —
  // which is the one line worth showing while the rest stay folded. Google
  // names the days in English and readWeekdayText keeps that naming, so the
  // match is on the same vocabulary. A dateless card (a saved place, not yet on
  // a day) simply has no line to show.
  const cardDayLine = (() => {
    if (!weekdayText) return null;
    const date = days?.find((d) => d.id === localCard.day_id)?.date;
    if (!date) return null;
    const [y, m, d] = date.split("-").map(Number);
    if (!y || !m || !d) return null;
    // Built from parts, not Date.parse: "2026-03-15" parses as UTC and can land
    // on the previous weekday west of Greenwich.
    const weekday = new Date(y, m - 1, d).toLocaleDateString("en-US", { weekday: "long" });
    const line = weekdayText.find((l) => l.startsWith(weekday + ":"));
    if (!line) return null;
    return { weekday, value: line.slice(weekday.length + 2).trim() };
  })();

  // Does the plan clash with the hours (7 Oct 2026, mock t04)? The same check
  // the card row and the map card use; silent with no time, no day or no hours.
  const hoursSignal = place
    ? getOpeningHoursConflict(
        place.hours,
        days?.find((d) => d.id === localCard.day_id)?.date ?? null,
        localCard.start_time,
        place.sub_type,
        localCard.end_time,
      )
    : null;

  const priceLevel = place?.price_level ?? null;

  const badgePriceLabel = place?.type === "food" && priceLevel != null
    ? (["Free", "€", "€€", "€€€", "€€€€"] as const)[priceLevel] ?? null
    : null;

  // Stars and price: on the phone they ride the address line (16 Nov 2026), the
  // way the day row shows them; desktop keeps them in the header row.
  const showRating = rating !== null && place?.sub_type !== "flight_arrival" && place?.sub_type !== "flight_departure";
  const ratingOnAddress = !!place?.address && !(legCapable && place) && (showRating || !!badgePriceLabel);
  // One line on the phone (16 Nov 2026, chunk 4): the street and town, as the day
  // row writes them, cut with "…" if still too long; stars and price never cut.
  // Desktop keeps the full address and wraps as before.
  const fullAddress = place?.address ? place.address.replace(/,\s*[^,]+$/, "") : "";
  const shortAddress = streetAndTown(place?.address) ?? fullAddress;
  const addressLine = (
    <>
      <span data-testid="address-short" className={side ? "min-w-0 truncate" : "md:hidden min-w-0 truncate"}>{shortAddress}</span>
      {!side && <span className="hidden md:inline">{fullAddress}</span>}
      {ratingOnAddress && (
        <span data-testid="address-rating" className="md:hidden shrink-0 whitespace-nowrap" style={{ color: "#B45309", fontWeight: 500 }}>
          {"\u00a0· "}{showRating ? `★ ${rating!.toFixed(1)}` : ""}{showRating && badgePriceLabel ? " · " : ""}{badgePriceLabel ?? ""}
        </span>
      )}
    </>
  );

  const badge = bookingBadge(localCard.details);
  // Booked lives in the ⋯ (6 Oct 2026, designer audit): set once per
  // reservation, so it does not earn a row on the surface. Same write as the
  // old switch — cards.confirmed through saveTopLevel — so the row's Booked
  // badge, the Estimate and Re-plan (which leaves booked cards alone) read it
  // exactly as before.
  // What the ⋯ offers per card (6 Dec 2026, mock approved): lib/cards/menu.
  const menuCard = {
    placeType: place?.type, subType: place?.sub_type, leg: legCard, legMode: readMode(localCard.details),
    flight: flightish, car: carOn, cruise: !!cruiseAs,
    stay: place?.sub_type === "hotel" || !!(localCard.details as { check_out?: unknown } | null)?.check_out,
  };
  const canBook = !readOnly && canMarkBooked(menuCard);
  const canMove = !readOnly && localCard.status === "in_itinerary" && !!days && days.length > 0;
  const dayAct = dayActions(menuCard);
  const showMove = desktop && canMove && dayAct.move && !!days && days.length > 1;
  const showRepeat = desktop && canMove && dayAct.repeat && !!days && days.length > 1;
  const showTakeOff = desktop && canMove && dayAct.takeOff && !!onCardDelete;
  const anyDayAct = showMove || showRepeat || showTakeOff;

  // A note has no place to love and nobody recommended it — both signals are
  // place-linked cards only. A guest sees the heart only once it is set.
  const canLove       = !!place && !!localCard.place_id;
  const isLoved       = place?.loved === true;
  const showLoved     = canLove && (!readOnly || isLoved);
  const recommendedBy = readRecommendedBy(localCard.details);
  const recLink = recommendedLink(localCard.source_url);
  // The saved page is on the place's own site (My Tuscan Kitchen's class page):
  // the 🌐 opens it, and "Source" doesn't repeat it (16 Nov 2026).
  const sourceOnSite = sameSite(website, localCard.source_url);

  // ── Route to sub-type component ───────────────────────────
  // A typed note with no place yet gets its kind's fields (11 Nov 2026).
  // A place-less card's sub-kind brings its own details (26 Nov 2026): until now every
  // typed Food was a restaurant and every Activity an Explore, whatever the pill said.
  const kindType = isNote ? (localCard.details as { kind_type?: unknown } | null)?.kind_type : null;
  const kindSub = isNote ? (localCard.details as { kind_sub?: unknown } | null)?.kind_sub : null;
  const typedKey = noteKind && (noteKind.key === "activity" || noteKind.key === "food") && kindType === noteKind.key && typeof kindSub === "string" && kindSub ? `${noteKind.key}/${kindSub}` : null;
  const key = place ? `${place.type}/${place.sub_type ?? ""}` : (typedKey ?? noteKind?.detailKey ?? "note");
  const detailType = place?.type ?? noteKind?.cardType ?? null;

  function renderDetail() {
    // Read-only (guest): every detail component already renders static when
    // onSaveDetails is absent, so pass undefined. Strip the confirmation
    // reference and never reveal empty fields (there's nothing to fill in).
    // Swiped to another person: their notes and confirmation below the pass (27 Nov 2026).
    const shown = passOn && travellersOf(localCard.details as Record<string, unknown>).length > 1
      ? { ...localCard, details: viewFor(localCard.details as Record<string, unknown>, passIndex) as Card["details"] }
      : localCard;
    const dCard = readOnly
      ? { ...shown, details: withoutConfirmation(shown.details) }
      : shown;
    const onSave = readOnly ? undefined : saveDetails;
    const empty = readOnly ? false : showEmptyFields;
    switch (key) {
      case "logistics/flight_arrival":
        return <FlightArrivalDetail card={dCard} onSaveDetails={onSave} showEmpty={empty} pass={passOn} />;
      case "food/coffee":
      case "food/coffee_dessert":
        // Coffee, bar and restaurant shared one byte-identical component under
        // three names (simplification audit, Sep 2026); one file now.
        return <RestaurantDetail card={dCard} onSaveDetails={onSave} showEmpty={empty} />;
      case "food/bar":
      case "food/cocktail_bar":
        return <RestaurantDetail card={dCard} onSaveDetails={onSave} showEmpty={empty} />;
      case "food/drinks":
        return <RestaurantDetail card={dCard} onSaveDetails={onSave} showEmpty={empty} />;
      case "food/restaurant":
        return <RestaurantDetail card={dCard} onSaveDetails={onSave} showEmpty={empty} />;
      case "activity/self_directed":
        return <SelfDirectedDetail card={dCard} onSaveDetails={onSave} showEmpty={empty} />;
      case "activity/guided":
      case "activity/hosted":
        return <GuidedDetail card={dCard} onSaveDetails={onSave} showEmpty={empty} />;
      case "note":
        return readOnly ? (
          <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-wrap">
            {(dCard.details?.notes as string) ?? ""}
          </p>
        ) : (
          <NoteDetail notes={(localCard.details?.notes as string) ?? ""} onSave={(v) => saveDetails("notes", v)} />
        );
      case "activity/event":
        return <EventDetail card={dCard} onSaveDetails={onSave} showEmpty={empty} />;
      case "activity/challenge":
        return <ChallengeDetail card={dCard} onSaveDetails={onSave} showEmpty={empty} />;
      case "activity/beach":
        // Beaches want the same free-notes sheet a challenge used
        return <ChallengeDetail card={dCard} onSaveDetails={onSave} showEmpty={empty} />;
      case "logistics/flight_departure":
        return <FlightArrivalDetail card={dCard} onSaveDetails={onSave} showEmpty={empty} pass={passOn} />;
      case "logistics/port":
        // Both rows open the hotel calendar for the docking and leaving days (18 Nov 2026); without the journey's days, the time sheet.
        return <PortDetail card={dCard} docksDate={days?.find((d) => d.id === dCard.day_id)?.date ?? null} onSaveDetails={onSave} showEmpty={empty} onEditTime={readOnly ? undefined : () => (days?.length ? setStayOpen(true) : setTimeOpen(true))} />;
      case "logistics/hotel":
        return <HotelDetail card={dCard} onSaveDetails={onSave} showEmpty={empty} stayCheckOut={stayCheckOut} checkInDay={days?.find((x) => x.id === dCard.day_id)?.date ?? null} onEditStay={readOnly || !days?.length ? undefined : () => setStayOpen(true)} gaps={hotelGaps} />;
      case "activity/wellness":
        return <WellnessDetail card={dCard} onSaveDetails={onSave} showEmpty={empty} />;
      default:
        if (detailType === "logistics") return <LogisticsDetail card={dCard} onSaveDetails={onSave} showEmpty={empty} />;
        if (detailType === "activity")  return <ActivityDetail  card={dCard} onSaveDetails={onSave} showEmpty={empty} />;
        return <RestaurantDetail card={dCard} onSaveDetails={onSave} showEmpty={empty} />;
    }
  }

  return (
    <>
    <div
      className={side ? "fixed inset-0 z-[97] flex justify-end pointer-events-none" : "fixed inset-0 z-60 flex items-end"}
      onClick={(e) => !side && e.target === e.currentTarget && onClose()}
    >
      {/* Backdrop; none beside the sideways week, which stays usable. */}
      {!side && <div className="absolute inset-0 bg-black/30 animate-in fade-in duration-200" onClick={onClose} />}

      {/* Sheet */}
      <div
        ref={drag.sheetRef}
        onClick={(e) => e.stopPropagation()}
        // Swipe-to-dismiss is bound to the whole sheet, not just the handle —
        // you shouldn't have to find a 40px strip to close a card. The body
        // still scrolls: the drag is only claimed when it's already at the top.
        onTouchStart={side ? undefined : drag.onTouchStart}
        onTouchMove={side ? undefined : drag.onTouchMove}
        onTouchEnd={side ? undefined : drag.onTouchEnd}
        onTouchCancel={side ? undefined : drag.onTouchCancel}
        className={side ? `relative pointer-events-auto h-full bg-white flex flex-col ${wholeScroll ? "overflow-y-auto overscroll-contain" : "overflow-hidden"} animate-in slide-in-from-right duration-200` : `relative w-full max-w-mobile mx-auto bg-white rounded-t-2xl shadow-sheet h-[95dvh] max-h-[95dvh] flex flex-col ${wholeScroll ? "overflow-y-auto overscroll-contain" : "overflow-hidden"} animate-in slide-in-from-bottom duration-300 ease-spring`}
        style={side ? { width: "min(300px, 40vw)", boxShadow: "-6px 0 18px rgba(26,26,46,0.12)", paddingRight: "env(safe-area-inset-right)" } : { willChange: "transform" }}
      >
        {/* Close. On the sheet rather than in the header row, so it sits over
            the photograph and costs no line — white on the cover's gradient,
            ink on a note card, which has no photo to sit on. */}
        {side && <div className="sticky top-0 h-0 z-30" aria-hidden={false}><button onClick={onClose} aria-label="Close" className="absolute top-2 right-2 w-8 h-8 flex items-center justify-center rounded-full bg-white/90 shadow-sm" style={{ color: "rgba(26,26,46,0.7)" }}><span aria-hidden="true" className="absolute -inset-1.5" /><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg></button></div>}
        {!side && <button
          onClick={onClose}
          aria-label="Close"
          className="absolute top-2 right-2 w-9 h-9 flex items-center justify-center rounded-full opacity-60 hover:opacity-100 transition-opacity"
          style={place && !noPhoto
            ? { zIndex: 30, color: "#fff", filter: "drop-shadow(0 1px 3px rgba(0,0,0,0.55))" }
            : { zIndex: 30, color: "rgba(26,26,46,0.45)" }}
        >
          {/* 44px to the finger, 36 to the eye (6 Oct 2026, taps audit). A note
              card's ⋯ keeps 40px clear of this corner, so it never overlaps. */}
          <span aria-hidden="true" data-testid="sheet-close-target" className="absolute -inset-1" />
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
            <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>}
        <div className="flex-shrink-0">
        {/* Cover photo hero — swipeable gallery (only when card is linked to a
            place). It stays pinned at the top: it is how you recognise the card
            you opened, and scrolling it away cost more than it gave back. What
            it gives up instead is height — 150 rather than 220, which is still
            a photograph and no longer a quarter of a phone screen. */}
        {place && !noPhoto ? (
          <div className="relative w-full overflow-hidden">
            <PlacePhotoGallery
              key={place.id}
              placeId={place.id}
              hasGooglePhotos={!!place.google_place_id}
              fallbackLat={place.lat}
              fallbackLng={place.lng}
              title={place.title}
              height={photoHeight}
              credit={typeof ((place as unknown as { details?: { photo_credit?: unknown } | null }).details)?.photo_credit === "string" ? (place as unknown as { details: { photo_credit: string } }).details.photo_credit : null}
            />
            {/* Gradient overlay so drag handle is visible */}
            <div className="absolute inset-0 bg-gradient-to-b from-black/20 to-transparent pointer-events-none" style={{ zIndex: 20 }} />
            {/* Drag handle on top of photo; none when docked, which can't be pulled away. */}
            {!side && (
              <div className="absolute top-2.5 left-0 right-0 flex justify-center cursor-grab" style={{ zIndex: 21 }}>
                <div className="w-9 h-[3px] rounded-full bg-white/60" />
              </div>
            )}
          </div>
        ) : side ? (
          <div className="pt-2.5" />
        ) : (
          <div className="relative w-full pt-2.5 flex justify-center cursor-grab">
            <div className="w-9 h-[3px] rounded-full bg-gray-200" />
          </div>
        )}

        {/* Header */}
        <div className="px-5 pt-3 pb-4 border-b border-gray-100">
          {/* Top row: type badge + booking badge + [📍 Link] [🗑 Delete] [✕ Close] */}
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2 flex-wrap flex-1 min-w-0">
              {/* Type badge — tappable to change sub-type (only when linked to a place) */}
              <div className="relative">
                {/* A flight's top line is its airline and number (19 Nov 2026); Change type is in the ⋯. */}
                {passView && (
                  <FlightPassTop view={passView} readOnly={readOnly} onSave={(f, v) => void saveDetails(f, v)} />
                )}
                {voucher && (
                  <CarVoucherTop v={voucher} readOnly={readOnly} onSave={(f, v) => void saveDetails(f, v)} />
                )}
                {cruiseAs && (
                  <CruiseTop role={cruiseAs} line={typeof (localCard.details as { cruise_line?: unknown } | null)?.cruise_line === "string" ? (localCard.details as { cruise_line: string }).cruise_line : null} />
                )}
                {!legCard && !passOn && !carOn && !cruiseAs && (
                <button
                  onClick={readOnly ? undefined : () => (place ? setShowSubTypePicker((v) => !v) : setShowNotePicker((v) => !v))}
                  data-testid={place ? undefined : "note-type-button"}
                  className={`relative flex items-center gap-1.5 px-2 py-1 rounded-lg ${accent.bg} ${!readOnly ? "hover:opacity-80 active:opacity-70 transition-opacity cursor-pointer" : "cursor-default"}`}
                >
                  {/* 44px tall (7 Oct 2026, phone harness): the discs' reach (8px
                      above, to 8px under the row), half the 8px gap sideways. */}
                  {!readOnly && <span aria-hidden="true" data-testid="type-pill-target" className="absolute -inset-x-1 -top-2 -bottom-3" />}
                  {/* The kind's icon, not a plain dot (16 Nov 2026): the same glyph as the day row. */}
                  <span
                    aria-hidden="true"
                    data-testid="type-pill-icon"
                    className={`flex items-center ${accent.text}`}
                    // eslint-disable-next-line react/no-danger
                    dangerouslySetInnerHTML={{ __html: place ? getMaterialIconHTML(place.sub_type ?? null, 14) : getGlyphHTML(noteKind?.glyph ?? "edit_note", 14) }}
                  />
                  {side ? <span className="sr-only">{typeLabel}</span> : <span className={`text-[11px] font-semibold ${accent.text}`}>{typeLabel}</span>}
                  {!readOnly && (
                    <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" className={accent.text}>
                      <polyline points="6 9 12 15 18 9" />
                    </svg>
                  )}
                </button>
                )}
                {legCard && !legMerged && (
                  // Not on the simpler card, whose car / transit pills already say how you go.
                  // A travel card's "category" is how you go (16 Nov 2026): the
                  // same button shape as every card's, opening the mode pills.
                  <button
                    type="button"
                    data-testid="leg-mode-pill"
                    onClick={readOnly || legMerged || runOn ? undefined : () => setLegModesOpen((v) => !v)}
                    aria-label={readOnly || legMerged || runOn ? undefined : "Change how you travel"}
                    aria-expanded={readOnly || legMerged || runOn ? undefined : legModesOpen}
                    className={`relative flex items-center gap-1.5 px-2 py-1 rounded-lg bg-gray-100 ${readOnly || legMerged || runOn ? "cursor-default" : "active:opacity-70"}`}
                  >
                    {!readOnly && !legMerged && <span aria-hidden="true" className="absolute -inset-x-1 -top-2 -bottom-3" />}
                    <span aria-hidden="true" className="flex items-center text-[#1A1A2E]"
                      // eslint-disable-next-line react/no-danger
                      dangerouslySetInnerHTML={{ __html: getMaterialIconHTML(iconSubType(localCard), 14) }} />
                    <span className="text-[11px] font-semibold text-[#1A1A2E]">{(runOn && wayLegs ? waysLabel(wayLegs) : legModeWord(localCard.details)) || "How you travel"}</span>
                    {!readOnly && !legMerged && (
                      <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" className="text-[#1A1A2E]"><polyline points="6 9 12 15 18 9" /></svg>
                    )}
                  </button>
                )}
                {showNotePicker && !place && !readOnly && (
                  // The same sheet as every card (19 Nov 2026, his ask: notes had the old dropdown).
                  <TypeSheet
                    currentType={String((localCard.details as Record<string, unknown> | null)?.kind_type ?? noteKind?.cardType ?? "")}
                    currentSubType={((localCard.details as Record<string, unknown> | null)?.kind_sub as string | undefined) ?? null}
                    options={SUB_TYPE_OPTIONS}
                    note={{ on: !noteKind, onPick: () => handleNoteKind(noteKindOf("note")) }}
                    travel={{
                      current: noteKind?.key === "drive" || noteKind?.key === "train" ? noteKind.key : null,
                      onPick: (mode) => {
                        setShowNotePicker(false);
                        void saveDetailsPatch({ ...withNoteKind(localCard.details as Record<string, unknown>, mode), kind_type: "logistics", kind_sub: "transit" });
                      },
                    }}
                    onSelect={(t, st) => {
                      setShowNotePicker(false);
                      void saveDetailsPatch({ ...withNoteKind(localCard.details as Record<string, unknown>, noteKindFor(t, st)), kind_type: t, kind_sub: st });
                    }}
                    onClose={() => setShowNotePicker(false)}
                  />
                )}
                {showSubTypePicker && place && !readOnly && (
                  <TypeSheet
                    currentType={place.type}
                    currentSubType={place.sub_type ?? null}
                    options={SUB_TYPE_OPTIONS}
                    onSelect={handleTypeAndSubTypeChange}
                    onClose={() => setShowSubTypePicker(false)}
                  />
                )}
              </div>
              {badge && !(side && localCard.confirmed) && (
                <span className={`text-[11px] font-semibold px-2 py-1 rounded-lg border ${badge.classes}`}>
                  {badge.label}
                </span>
              )}
              {linkMergeMessage && (
                <span className="text-[11px] font-medium text-teal-600 bg-teal-50 px-2 py-0.5 rounded-full">
                  {linkMergeMessage}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 flex-shrink-0">
              {/* Rating + price — badge row, right of type badge */}
              {/* Phone: on the address line instead, when there is one (16 Nov 2026). */}
              {(rating !== null && place?.sub_type !== "flight_arrival" && place?.sub_type !== "flight_departure" || badgePriceLabel) && (
                <div className={`${ratingOnAddress ? "hidden md:flex" : "flex"} items-center mr-0.5`} style={{ gap: 3 }}>
                  {rating !== null && place?.sub_type !== "flight_arrival" && place?.sub_type !== "flight_departure" && (
                    <>
                      <svg width="10" height="10" viewBox="0 0 24 24" fill="#B45309" stroke="none">
                        <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                      </svg>
                      <span style={{ fontSize: 11, fontWeight: 600, color: "#B45309" }}>{rating.toFixed(1)}</span>
                    </>
                  )}
                  {rating !== null && place?.sub_type !== "flight_arrival" && place?.sub_type !== "flight_departure" && badgePriceLabel && (
                    <span style={{ color: "#D4CFC8", fontSize: 11 }}>·</span>
                  )}
                  {badgePriceLabel && (
                    <span style={{ fontSize: 11, color: "#9CA3AF" }}>{badgePriceLabel}</span>
                  )}
                </div>
              )}
              {/* Loved, website, call, menu — the pill row's worth, as glyphs.
                  Worded pills spent a whole row saying what these shapes say,
                  and sat beside each other as though a heart and a phone number
                  were the same kind of thing. */}
              {showLoved && !noPhoto && (
                readOnly ? (
                  <span className="w-7 h-7 flex items-center justify-center"><LovedHeart size={15} /></span>
                ) : (
                  <button
                    onClick={toggleLoved}
                    aria-pressed={isLoved}
                    aria-label={isLoved ? "We loved this — tap to unset" : "We loved this"}
                    title="We loved this"
                    className="relative w-7 h-7 rounded-full bg-gray-100 flex items-center justify-center hover:bg-gray-200 transition-colors"
                  >
                    <span aria-hidden="true" data-testid="sheet-disc-target" className={DISC_TARGET} />
                    {isLoved ? <LovedHeart size={15} /> : <Heart size={14} weight="light" color="#6B7280" />}
                  </button>
                )
              )}
              {website && !noPhoto && (
                <a
                  // The saved page when it is on the same site — the class you
                  // booked, not the school's home page (16 Nov 2026).
                  href={sourceOnSite ? localCard.source_url! : website}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Website"
                  title="Website"
                  className="relative w-7 h-7 rounded-full bg-gray-100 flex items-center justify-center hover:bg-gray-200 transition-colors"
                >
                  <span aria-hidden="true" className={DISC_TARGET} />
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#6B7280" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="10" />
                    <line x1="2" y1="12" x2="22" y2="12" />
                    <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
                  </svg>
                </a>
              )}
              {phone && !noPhoto && (
                <a href={phone.href} aria-label="Call" title={phone.display} className="relative w-7 h-7 rounded-full bg-gray-100 flex items-center justify-center hover:bg-gray-200 transition-colors">
                  <span aria-hidden="true" className={DISC_TARGET} />
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#6B7280" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07A19.5 19.5 0 0 1 4.69 12a19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 3.6 1.18h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L7.91 8.77a16 16 0 0 0 6.29 6.29l.91-.91a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z" />
                  </svg>
                </a>
              )}
              {/* Paperclip — attachments (logistics and activity cards only) */}
              {!readOnly && !(legCard && readMode(localCard.details) === "drive") && (place?.type === "logistics" || place?.type === "activity") && (
                <button
                  onClick={() => setShowAttachments(true)}
                  className="relative w-7 h-7 rounded-full bg-gray-100 flex items-center justify-center hover:bg-gray-200 transition-colors"
                  aria-label="Attachments"
                >
                  <span aria-hidden="true" className={DISC_TARGET} />
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#6B7280" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
                  </svg>
                </button>
              )}
              {!readOnly && !noPhoto && localCard.status === "in_itinerary" && (
                <button
                  onClick={() => setShowLinkSheet(true)}
                  // A place-less card has the ✕ in this corner. The ⋯ after this button steps clear of
                  // it (mr-10); on a phone there is often no ⋯, and this button sat under the ✕ (26 Nov 2026).
                  className={`relative w-7 h-7 rounded-full bg-gray-100 flex items-center justify-center hover:bg-gray-200 transition-colors${place && !noPhoto ? "" : " last:mr-10"}`}
                  aria-label="Link place from map"
                >
                  <span aria-hidden="true" className={DISC_TARGET} />
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#6B7280" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z" />
                    <circle cx="12" cy="9" r="2.5" />
                  </svg>
                </button>
              )}
              {/* Move / Copy / Take off this day — behind the ⋯. Brennan tried
                  Move and Take-off as header buttons (Sep 2026) and found the
                  row cluttered, so the header keeps its glyphs and the verbs
                  live here. The sheet still closes itself after a move. */}
              {(canBook || (!legCard && navApp && place?.address && directionsUrl(otherApp(navApp), navTarget)) || anyDayAct || (legCard && !readOnly) || (passOn && !readOnly)) && (
                <div className={place && !noPhoto ? "relative" : "relative mr-10" /* a note card has the ✕ in this corner: keep the ⋯ clear of it (Brennan, 25 Sep 2026) */}>
                  <button
                    onClick={() => setShowCardMenu((v) => !v)}
                    aria-expanded={showCardMenu}
                    aria-label="More options"
                    className="relative w-7 h-7 rounded-full bg-gray-100 flex items-center justify-center hover:bg-gray-200 transition-colors"
                  >
                    {/* 44 wide (16 Nov 2026, phone sweep): it was 34. The extra goes
                        right, into the header's own padding, not onto its neighbour. */}
                    <span aria-hidden="true" data-testid="sheet-menu-target" className="absolute -left-[3px] -right-[13px] -inset-y-2" />
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="#6B7280">
                      <circle cx="5" cy="12" r="1.9" /><circle cx="12" cy="12" r="1.9" /><circle cx="19" cy="12" r="1.9" />
                    </svg>
                  </button>
                  {showCardMenu && (
                    <>
                      <div className="fixed inset-0 z-40" onClick={() => setShowCardMenu(false)} />
                      <div
                        role="menu"
                        className="absolute right-0 top-9 z-50 w-44 bg-white rounded-xl border border-gray-200 shadow-lg overflow-hidden"
                      >
                        {showMove && (
                          <button
                            role="menuitem"
                            onClick={() => { setShowCardMenu(false); setShowMovePicker(true); }}
                            className="w-full text-left px-3.5 py-2.5 text-[13px] font-medium text-gray-700 hover:bg-gray-50 transition-colors"
                          >
                            Move to day
                          </button>
                        )}
                        {showRepeat && (
                          <button
                            role="menuitem"
                            disabled={isCopying}
                            onClick={() => { setShowCardMenu(false); setShowCopyPicker(true); }}
                            className="w-full text-left px-3.5 py-2.5 text-[13px] font-medium text-gray-700 hover:bg-gray-50 transition-colors border-t border-gray-100 disabled:opacity-50"
                          >
                            {isCopying ? "Copying…" : "Repeat on other days"}
                          </button>
                        )}
                        {showTakeOff && (
                          <button
                            role="menuitem"
                            disabled={isDeleting}
                            onClick={() => { setShowCardMenu(false); void handleUnschedule(); }}
                            className="w-full text-left px-3.5 py-2.5 text-[13px] font-medium text-gray-700 hover:bg-gray-50 transition-colors border-t border-gray-100 disabled:opacity-50"
                          >
                            Take off this day
                          </button>
                        )}
                        {canBook && (
                          /* "Booked", not "Confirmed": it names what you did.
                             The column stays `confirmed`. The menu stays open
                             so the switch is seen to move. */
                          <button
                            role="menuitemcheckbox"
                            aria-checked={!!localCard.confirmed}
                            onClick={() => saveTopLevel("confirmed", !localCard.confirmed)}
                            className={`w-full flex items-center justify-between px-3.5 py-2.5 text-[13px] font-medium text-gray-700 hover:bg-gray-50 transition-colors${anyDayAct ? " border-t border-gray-100" : ""}`}
                          >
                            Booked
                            <span aria-hidden style={{
                              width: 34, height: 19, borderRadius: 10,
                              backgroundColor: localCard.confirmed ? "#1A1A2E" : "#E5E7EB",
                              transition: "background-color 200ms",
                              position: "relative", flexShrink: 0, display: "inline-block",
                            }}>
                              <span style={{
                                position: "absolute", top: 2,
                                left: localCard.confirmed ? 17 : 2,
                                width: 15, height: 15, borderRadius: "50%",
                                backgroundColor: "white",
                                boxShadow: "0 1px 3px rgba(0,0,0,0.2)",
                                transition: "left 200ms",
                              }} />
                            </span>
                          </button>
                        )}
                        {legCard && !readOnly && (
                          <>
                            <button
                              role="menuitem"
                              onClick={() => { setShowCardMenu(false); setRenaming(true); }}
                              className={`w-full text-left px-3.5 py-2.5 text-[13px] font-medium text-gray-700 hover:bg-gray-50 transition-colors${anyDayAct || canBook ? " border-t border-gray-100" : ""}`}
                            >
                              Rename
                            </button>
                            {desktop && <button
                              role="menuitem"
                              onClick={() => { setShowCardMenu(false); setShowSubTypePicker(true); }}
                              className="w-full text-left px-3.5 py-2.5 text-[13px] font-medium text-gray-700 hover:bg-gray-50 transition-colors border-t border-gray-100"
                            >
                              Change type
                            </button>}
                            {/* Delete card is NOT here (27 Nov 2026): it spent two days in this menu and he
                                asked for it back on the card, at the bottom, where every other card has it. */}
                          </>
                        )}
                        {/* A flight card keeps its rare actions here (27 Nov 2026, approved mock): the bottom
                            of the card is the pass, the airport line and the description. */}
                        {passOn && !readOnly && days && days.length > 0 && !passConn?.after && (
                          <button
                            role="menuitem"
                            onClick={() => { setShowCardMenu(false); setConnectFromMenu(true); }}
                            className="w-full text-left px-3.5 py-2.5 text-[13px] font-medium text-gray-700 hover:bg-gray-50 transition-colors border-t border-gray-100"
                          >
                            Add a connecting flight
                          </button>
                        )}
                        {/* No Change type on a flight or rental car (6 Dec 2026): a flight is always a flight. */}
                        {/* Which app the address opens (16 Nov 2026): was a line under
                            the address on every card; switching is rare, so it lives here. */}
                        {/* The cruise cards keep only Booked (6 Dec 2026, Brennan: "does that card really need all those
                            options"): the day is the cruise's, Delete is on the card, the app switch is rare. */}
                        {!legCard && !cruiseAs && navApp && place?.address && directionsUrl(otherApp(navApp), navTarget) && (
                          <button
                            role="menuitem"
                            onClick={() => {
                              const next = otherApp(navApp);
                              writeDirectionsApp(next);
                              setNavApp(next);
                              setShowCardMenu(false);
                            }}
                            className={`w-full text-left px-3.5 py-2.5 text-[13px] font-medium text-gray-700 hover:bg-gray-50 transition-colors${canBook || desktop ? " border-t border-gray-100" : ""}`}
                          >
                            {navApp === "google" ? "Directions in Waze" : "Directions in Google Maps"}
                          </button>
                        )}
                        {passOn && !readOnly && (
                          <button
                            role="menuitem"
                            disabled={isDeleting}
                            onClick={() => { setShowCardMenu(false); void handleDelete(); }}
                            className="w-full text-left px-3.5 py-2.5 text-[13px] font-medium text-red-600 hover:bg-red-50 transition-colors border-t border-gray-100 disabled:opacity-50"
                          >
                            Delete card
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Title — editable when linked to a place (owner); static otherwise */}
          <div className="mt-2.5">
            {passView ? (
              <>
                <FlightPasses view={passView} details={localCard.details as Record<string, unknown>} readOnly={readOnly}
                  onSave={(f, v) => void saveDetails(f, v)} onTime={() => setTimeOpen(true)}
                  index={passIndex} onIndex={setPassIndex}
                  onAddPass={(i) => { passFor.current = i; passFileRef.current?.click(); }}
                  onOpenPass={(i) => setPassViewerAt(i)} />
                {!readOnly && (
                  <input ref={passFileRef} type="file" accept="image/*,application/pdf" className="hidden" aria-label="Boarding pass"
                    onChange={(e) => { const f = e.target.files?.[0]; e.currentTarget.value = ""; if (f) void addBoardingPass(passFor.current, f); }} />
                )}
                {passViewerAt != null && (
                  <BoardingPassViewer details={localCard.details as Record<string, unknown>} start={passViewerAt} readOnly={readOnly}
                    onRemove={(i) => { setPassViewerAt(null); void removeBoardingPass(i); }} onClose={() => setPassViewerAt(null)} />
                )}
                {passConn?.before && <LayoverRow layover={passConn.before} side="before" onOpen={onOpenCard} />}
                {passConn?.after && <LayoverRow layover={passConn.after} side="after" onOpen={onOpenCard} />}
                {homeLegPlan && passView && (
                  <HomeLegRows plan={homeLegPlan} airportName={(homeLegPlan.role === "leaving" ? passView.from : passView.to).name}
                    readOnly={readOnly} onSave={(f, v) => void saveDetails(f, v)} clockCity={home ? zoneCity(airportCode(home.airport)) : null} />
                )}
              </>
            ) : voucher ? (
              <CarVoucherBody v={voucher} readOnly={readOnly} onSave={(f, v) => void saveDetails(f, v)}
                onPatch={(p) => void saveDetailsPatch({ ...(localCard.details as Record<string, unknown>), ...p })} onTime={() => setTimeOpen(true)} />
            ) : legCard && !renaming ? (
              <>
                {/* The simpler travel card (25 Nov 2026, his mock): the two stops below are
                    the heading. Only a name he typed himself shows above them; an
                    "A → B" name would say the stops twice. The length is on the time line. */}
                {(localCard.details as { named?: boolean } | null)?.named && !legTitle(localCard).includes("→") && (
                  <h2 className="text-[14px] font-medium leading-snug mb-0.5" style={{ color: "rgba(26,26,46,0.62)" }} data-testid="leg-title">
                    {readOnly ? legTitle(localCard) : (
                      <button type="button" onClick={() => setRenaming(true)} aria-label={`Rename ${legTitle(localCard)}`} className="text-left">{legTitle(localCard)}</button>
                    )}
                  </h2>
                )}
              </>
            ) : cruiseAs ? (
              // "Board Silver Spirit", never the terminal's name (5 Dec 2026).
              <h2 className="text-[19px] font-bold text-gray-900 leading-snug" data-testid="cruise-title">{String((localCard.details as { title?: unknown } | null)?.title ?? displayTitle)}</h2>
            ) : isTravelLeg(localCard) ? (
              // A leg's title is its route, "Lusaka → Mfuwe"; renaming it would
              // rename the place it ends at. Change the start below instead.
              readOnly ? (
                <h2 className="text-[19px] font-bold text-gray-900 leading-snug">{legTitle(localCard)}</h2>
              ) : (
                // His own name for the leg (12 Nov 2026): kept in details.title,
                // never the place's name, so the end stays where it was.
                <TitleEditor
                  value={legTitle(localCard)}
                  autoEdit={renaming}
                  onDone={() => setRenaming(false)}
                  onSave={(v) => void saveDetailsPatch({ ...(localCard.details as Record<string, unknown>), title: v, named: true })}
                />
              )
            ) : isNote && noteKind && !readOnly ? (
              // A typed card with no place has a name of its own to give (26 Nov 2026).
              <TitleEditor
                value={typeof (localCard.details as { title?: unknown } | null)?.title === "string" ? ((localCard.details as { title: string }).title).trim() : ""}
                placeholder="What's the plan?"
                // Not while "What kind of card?" is up at the open (26 Nov 2026): on his phone the
                // keyboard rose for this box and covered the picker he had just been shown.
                autoEdit={startedBlank && !askedKindAtOpen}
                onSave={(v) => void saveDetailsPatch({ ...(localCard.details as Record<string, unknown>), title: v })}
              />
            ) : place && !readOnly ? (
              <TitleEditor
                value={cardTitle(localCard)}
                onSave={(v) => saveTitle(v)}
              />
            ) : (
              <h2 className="text-[19px] font-bold text-gray-900 leading-snug">{displayTitle}</h2>
            )}
            {cruiseAs && days && (cruiseAs === "board"
              ? <CruiseBoardBody card={localCard} days={days} cards={tripCruise} readOnly={readOnly} onSave={(f, v) => void saveDetails(f, v)} onTime={() => setTimeOpen(true)} />
              : <CruiseOffBody card={localCard} days={days} cards={tripCruise} readOnly={readOnly} onSave={(f, v) => void saveDetails(f, v)} onTime={() => setTimeOpen(true)} onOpen={onOpenCard ? (id) => { const c = tripCruise.find((x) => x.id === id); if (c) onOpenCard(c); } : undefined} />)}
            {isNote && noteKind && !readOnly && (
              <NoteWhereRow
                kind={noteKind}
                destination={tripDestination}
                busy={noteBusy}
                error={noteError}
                onPick={(gid) => void handleNoteConvert(noteKind, gid)}
              />
            )}
            {/* Know the place: the row above. Don't yet: say what kind it is (26 Nov 2026,
                "some times you will know the place and some times you won't"). A row of
                kinds sat here for a day; he preferred the picker the pill opens (27 Nov:
                "better than what you did on the card"), so this is one line that opens
                that same picker. Only on a card opened blank, until a kind is picked. */}
            {isNote && noteKind && !readOnly && startedBlank && (noteKind.key === "activity" || noteKind.key === "food" || noteKind.key === "logistics") && !kindSub && (
              <button
                type="button"
                data-testid="blank-kind-link"
                onClick={() => setShowNotePicker(true)}
                className="relative mt-2.5 block text-left text-[12px] underline underline-offset-2 hover:text-[#1A1A2E]"
                style={{ color: "rgba(26,26,46,0.62)" }}
              >
                <span aria-hidden="true" className="absolute inset-x-0 -top-3 -bottom-3" />
                Don&rsquo;t know the place yet? Pick what kind it is
              </button>
            )}
            {/* One quiet line under the route, "From Lusaka · change" (7 Oct
                2026, mock t05): it replaced the From and To rows in the body,
                which said the route twice more. The address below stays: it
                is the sheet's only door to directions. */}
            {legCard && place && legOpen && !readOnly ? (
              <RouteEditor
                from={legFrom}
                to={place.lat != null && place.lng != null ? { title: legDestTitle(localCard), lat: place.lat, lng: place.lng, ...(localCard.place_id ? { place_id: localCard.place_id } : {}), ...(place.address ? { address: place.address } : {}) } : null}
                focus={legOpen}
                cards={routeCards}
                dayId={localCard.day_id}
                stay={legSuggestion}
                biasLat={place.lat}
                biasLng={place.lng}
                onPick={(w, picked) => (w === "to" ? void handleLegTo(picked) : handleLegFrom(picked))}
                onSwap={() => void swapLeg()}
                onCancel={() => setLegOpen(null)}
              />
            ) : legCard && place ? (
              <LegRoute
                rows
                heading
                legs={wayLegs}
                start={localCard.start_time}
                from={legFrom}
                fromAddress={fromAddress}
                toTitle={runEnd ? legDestTitle(runEnd) : legDestTitle(localCard)}
                toAddress={runEnd ? runEnd.place?.address : place.address}
                readOnly={readOnly}
                open={legOpen}
                onOpen={(w) => { setLegOpen(w); if (w) setEditorUsed(true); scrollRef.current?.scrollTo?.({ top: 0 }); }}
              />
            ) : legCapable && place && !cruiseAs && (
              <LegRoute
                prominent={legCard}
                from={legFrom}
                fromAddress={fromAddress}
                toTitle={legDestTitle(localCard)}
                toAddress={place.address}
                readOnly={readOnly}
                open={legOpen}
                onOpen={(w) => { setLegOpen(w); if (w) setEditorUsed(true); scrollRef.current?.scrollTo?.({ top: 0 }); }}
                onDirections={() => {
                  const url = navApp ? directionsUrl(navApp, navTarget) : null;
                  if (url) window.open(url, "_blank");
                  else setNavSheetOpen(true);
                }}
              />
            )}
            {/* The address, in words. The sheet had Maps, Website and Call
                buttons but never said where the place was — on a journey
                spanning eight towns that is the first thing you want. The
                country is dropped; the town is the point. */}
            {place?.address && !passOn && !(legCapable && place) && (
              (place.lat != null && place.lng != null) || (localCard.details as Record<string, unknown>)?.place_id != null ? (
                /* The address IS the Maps button now. It was already printed
                   here doing nothing, and the pill it replaces opened this same
                   chooser. Underlined on hover only: it should read as the
                   address first and a control second. */
                <>
                <button
                  type="button"
                  onClick={() => {
                    // Remembered app: straight to the route, no chooser.
                    const url = navApp ? directionsUrl(navApp, navTarget) : null;
                    if (url) window.open(url, "_blank");
                    else setNavSheetOpen(true);
                  }}
                  aria-label={`Directions to ${place.address}`}
                  title="Directions"
                  className="relative flex md:block max-w-full text-left text-[12.5px] leading-snug mt-1 hover:underline"
                  style={{ color: "rgba(26,26,46,0.62)" }}
                >
                  {/* 44px to the finger (16 Nov 2026): up to the title, down over the gap to the time chip. */}
                  <span aria-hidden="true" data-testid="address-target" className="absolute -top-[12px] -bottom-[15px] inset-x-0" />
                  {addressLine}
                </button>
                {/* The "Use … instead" line moved into the ⋯ menu (16 Nov 2026). */}
                </>
              ) : (
                <p className="flex md:block max-w-full text-[12.5px] leading-snug mt-1" style={{ color: "rgba(26,26,46,0.62)" }}>
                  {addressLine}
                </p>
              )
            )}
          </div>

          {/* Editable time row — a leg's too (16 Nov 2026): one time chip on every card.
              Not on a cruise card (5 Dec 2026, "too tall"): its Board / Ship docks time is the chip, and Booked is on the photo. */}
          {!cruiseAs && (

          <div className="flex items-center gap-1 mt-1 flex-wrap -ml-2">
            {/* A hotel has no time chip (17 Nov 2026, Brennan): "3:00 PM – 11:00 AM
                overnight" read as one evening. Its Check-in / Check-out rows
                carry both dates and times; the Check-in row opens the time sheet. */}
            {passOn || carOn || key === "logistics/hotel" || key === "logistics/port" ? null : readOnly ? (
              /* Static time (guest) — no editable chips */
              localCard.start_time && (
                <span className="text-sm text-gray-700 font-medium px-2 py-0.5">
                  {formatTime(localCard.start_time)}
                  {localCard.end_time ? ` – ${formatTime(localCard.end_time)}` : ""}
                </span>
              )
            ) : legCard ? (
              // One line under the stops (25 Nov 2026): leave – arrive · length. A tap on the times changes them.
              <>
              <button
                type="button"
                onClick={() => setTimeOpen(true)}
                aria-label={localCard.start_time ? "Change the time" : "Set a time"}
                className="relative ml-2 text-[14px] text-left"
                style={{ color: "rgba(26,26,46,0.62)" }}
              >
                <span aria-hidden="true" className="absolute inset-x-0 -top-2 -bottom-[15px]" />
                {localCard.start_time ? (
                  <>
                    <span style={{ borderBottom: "1px dashed rgba(26,26,46,0.35)" }}>{formatTimeValue(localCard.start_time)}</span>
                    {(runEnd?.end_time ?? localCard.end_time) ? ` – ${formatTimeValue((runEnd?.end_time ?? localCard.end_time)!)}` : ""}
                  </>
                ) : <span style={{ borderBottom: "1px dashed rgba(26,26,46,0.35)" }}>Set a time</span>}
              </button>
              {legDurationMins(runEnd ? { start_time: localCard.start_time, end_time: runEnd.end_time, details: {} } : localCard) && (
                <>
                  <span aria-hidden="true" className="text-[14px]" style={{ color: "rgba(26,26,46,0.4)" }}>·</span>
                  <span className="text-[14px]" style={{ color: "rgba(26,26,46,0.62)" }} data-testid="leg-length">
                    {formatLegDuration(legDurationMins(runEnd ? { start_time: localCard.start_time, end_time: runEnd.end_time, details: {} } : localCard)!)}{legMerged && !wayLegs && legModeWord(localCard.details) ? ` ${legModeWord(localCard.details).toLowerCase()}` : ""}
                  </span>
                </>
              )}
              </>
            ) : (
              <button
                type="button"
                onClick={() => setTimeOpen(true)}
                className="relative inline-flex items-center gap-1.5 rounded-md px-2 py-1 cursor-pointer transition-colors hover:bg-black/[0.02]"
                style={{ background: "#F7F7F9", boxShadow: "inset 0 0 0 1px rgba(26,26,46,0.10)" }}
                aria-label={localCard.start_time ? "Change the time" : "Set a time"}
              >
                {/* 44px tall (7 Oct 2026, phone harness): 2px up (half the 4px to
                    the address), 14px down over the hours line, which is not a control. */}
                <span aria-hidden="true" data-testid="sheet-time-target" className="absolute inset-x-0 -top-0.5 -bottom-3.5" />
                <Clock size={13} weight="light" color="#1A1A2E" />
                {localCard.start_time ? (
                  <span className="text-[13px] font-medium text-[#1A1A2E]" style={{ fontFamily: "'DM Sans', system-ui, sans-serif" }}>
                    {formatTimeValue(localCard.start_time)}
                    {localCard.end_time ? ` – ${formatTimeValue(localCard.end_time)}` : ""}
                  </span>
                ) : (
                  <span className="text-[13px] italic" style={{ fontFamily: "'DM Sans', system-ui, sans-serif", color: "rgba(26,26,46,0.45)" }}>
                    Set a time
                  </span>
                )}
              </button>
            )}

            {/* Booked, as the day row says it (16 Nov 2026). */}
            {localCard.confirmed === true && !passOn && <span className="ml-1.5"><BookedTag size="sheet" /></span>}
            {/* A flight that is only a plan, not bought (12 Dec 2026). */}
            {isIndicative(localCard) && <span className="ml-1.5"><IndicativeTag size="sheet" /></span>}

            {/* No duration beside the times (6 Oct 2026, designer audit): the
                range already says it. */}

            {/* Overnight warning */}
            {!passOn && !carOn && key !== "logistics/hotel" && key !== "logistics/port" && localCard.start_time && localCard.end_time &&
              toInputTime(localCard.end_time) < toInputTime(localCard.start_time) && (
              <span className="text-[11px] text-amber-500 font-medium ml-0.5">overnight</span>
            )}

            {/* Source link — not when it is the recommendation's own link, which
                sits under Recommended by (16 Nov 2026): one door, not two. */}
            {/* …and not when it is only a Google Maps page (16 Nov 2026): the
                address already opens that. A travel card's route stays. */}
            {localCard.source_url && (isDirections(localCard.source_url) || (recLink && !recommendedBy && !sourceOnSite)) && (
              <>
                <span className="text-gray-300 text-sm">·</span>
                <a
                  href={localCard.source_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1 text-sm text-gray-400 hover:text-gray-600 transition-colors"
                  aria-label={isDirections(localCard.source_url) ? "Directions" : "Source"}
                >
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="10" />
                    <line x1="2" y1="12" x2="22" y2="12" />
                    <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
                  </svg>
                  {/* A travel card links to the route (lib/plan/gettingThere). */}
                  {isDirections(localCard.source_url) ? "Directions" : "Source"}
                </a>
              </>
            )}
          </div>
          )}

          {/* Hours speak up top only when they change the plan (7 Oct 2026,
              delight audit, mock t04). The always-on "Open 8:15 AM – 6:30 PM
              today" line that sat here (73c7213) was as heavy as the time on
              every card, even when the visit fit easily; the week is back at
              the bottom as a quiet Hours row. Closed that day, opening after
              you arrive, or closing before you finish: one sienna line. */}
          {hoursSignal && (() => {
            const { lead, tail } = hoursClash(hoursSignal);
            return (
              <p
                aria-label="Opening hours clash"
                className="mt-1.5 flex items-center gap-1.5 text-[13px] leading-snug"
                style={{ color: "#B0541F" }}
              >
                <WarningCircle size={14} weight="light" className="flex-shrink-0" aria-hidden />
                <span className="truncate">
                  <span className="font-medium">{lead}</span>
                  {tail && <span style={{ opacity: 0.8 }}>{tail}</span>}
                </span>
              </p>
            );
          })()}

          {/* The address used to sit here in grey, truncated mid-street. It
              cost a line of a phone screen to half-say what Maps says properly
              one tap away. */}

        </div>
        </div>{/* end drag/header touch zone */}

        {/* Scrollable detail content */}
        <div className={wholeScroll ? "relative flex-1" : "relative flex-1 min-h-0"}>
          <div ref={scrollRef} className={wholeScroll ? "px-5 pt-1 pb-8" : "absolute inset-0 overflow-y-auto px-5 py-5"}>
            <NoteDisplay.Provider value={weekdayText ? withoutHoursLine : identityNote}>
              {legCapable && place && (!readOnly || legFrom) && !cruiseAs && (
                <TravelLegPanel
                  merged={legMerged}
                  modesOpen={legCard ? legModesOpen : undefined}
                  onModesOpenChange={legCard ? setLegModesOpen : undefined}
                  hideCaption={legCard}
                  from={legFrom}
                  mode={readMode(localCard.details)}
                  modeLabel={legFrom ? legModeWord(localCard.details) : null}
                  durationMins={legFrom ? legDurationMins(localCard) : null}
                  suggestion={legSuggestion}
                  fromOpen={legFromOpen && !legCard}
                  readOnly={readOnly}
                  biasLat={place.lat}
                  biasLng={place.lng}
                  onFromChange={(f: LegFrom) => handleLegFrom(f)}
                  toOpen={legOpen === "to" && !legCard}
                  onToPick={(t: LegFrom) => void handleLegTo(t)}
                  estimate={legEstimate || legPark ? (
                    <>
                    {legPark && (
                      <LegParkRow
                        park={legPark}
                        on={readMode(localCard.details) === "drive"}
                        readOnly={readOnly}
                        italy={inItaly(place.address)}
                        onUse={(mins) => void applyEstimate("drive", mins)}
                      />
                    )}
                    {legEstimate?.ways && legEstimate.ways.length > 0 ? (
                      <LegWaysRow
                        ways={legPark ? legEstimate.ways.filter((w) => w.kind !== "drive") : legEstimate.ways}
                        current={runOn ? null : currentWay(localCard.details)}
                        readOnly={readOnly}
                        onUse={(w) => void applyWay(w)}
                      />
                    ) : legEstimate && (
                    <LegEstimateRow
                      drive={legPark ? null : legEstimate.drive}
                      transit={legEstimate.transit}
                      via={legEstimate.via}
                      rides={legEstimate.rides}
                      mode={readMode(localCard.details)}
                      readOnly={readOnly}
                      onUse={(m, mins) => void applyEstimate(m, mins)}
                    />
                    )}
                    </>
                  ) : null}
                  onModeChange={(m: LegMode) => {
                    // A mode chosen by hand replaces the tour's words for it;
                    // a tap on the one already chosen changes nothing.
                    if (m === readMode(localCard.details)) return;
                    const next: Record<string, unknown> = { ...(localCard.details as Record<string, unknown>), mode: m };
                    delete next.mode_label; delete next.legs; delete next.way;
                    void saveDetailsPatch(next);
                  }}
                />
              )}
              {legCard && place && (place.address || (place.lat != null && place.lng != null)) && (
                // One Start button, as Google Maps has (16 Nov 2026): directions
                // used to hide behind the address line and the ⋯.
                <button
                  type="button"
                  data-testid="leg-start"
                  onClick={() => {
                    const url = navApp ? directionsUrl(navApp, navTarget) : null;
                    if (url) window.open(url, "_blank");
                    else setNavSheetOpen(true);
                  }}
                  className="w-full mb-4 flex items-center justify-center gap-2 rounded-full py-3 text-[15px] font-semibold text-white active:opacity-80"
                  style={{ background: "#1A1A2E" }}
                >
                  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2 4.5 20.3l.7.7L12 18l6.8 3 .7-.7z" /></svg>
                  {navApp === "waze" ? "Waze" : navApp === "google" ? "Google Maps" : "Start"}
                </button>
              )}
              {/* The other app, one tap away (25 Nov 2026): it was a row in the ⋯.
                  It opens that app once and does not change which one the button uses. */}
              {legCard && place && navApp && directionsUrl(otherApp(navApp), navTarget) && (
                <p className="-mt-2 mb-4 text-center text-[13px]" style={{ color: "rgba(26,26,46,0.55)" }}>
                  or{" "}
                  <button
                    type="button"
                    data-testid="leg-start-other"
                    onClick={() => { const url = directionsUrl(otherApp(navApp), navTarget); if (url) window.open(url, "_blank"); }}
                    className="relative font-medium underline underline-offset-2"
                    style={{ color: "#1A1A2E" }}
                  >
                    <span aria-hidden="true" className="absolute -inset-x-4 -top-2 -bottom-5" />
                    {otherApp(navApp) === "waze" ? "Waze" : "Google Maps"}
                  </button>
                </p>
              )}
              {/* The note was written for the old place (14 Nov 2026): one tap clears it, nothing is cleared unasked. */}
              {legCard && staleNoteFor && !readOnly && (localCard.details as { notes?: string } | null)?.notes && (
                <div className="mb-3 rounded-xl px-3.5 py-2.5 text-[12.5px] leading-snug" style={{ background: "#FBF5EE", color: "#7A4A1F" }} data-testid="leg-stale-note">
                  The note below was written for {staleNoteFor}.{" "}
                  <button type="button" className="underline underline-offset-2 font-medium" onClick={() => { const d = { ...(localCard.details as Record<string, unknown>) }; delete d.notes; void saveDetailsPatch(d); setStaleNoteFor(null); }}>Clear note</button>
                  {" · "}
                  <button type="button" className="underline underline-offset-2" onClick={() => setStaleNoteFor(null)}>Keep it</button>
                </div>
              )}
              <CostContext.Provider value={{ destination: tripDestination, partySize }}>
                {/* A town visited for the day on a hand-built cruise: one tap makes it a Port,
                    so the week paints the ship's time around it (lib/cards/portHint, 17 Nov 2026). */}
                {!readOnly && looksLikePortCall(localCard) && (
                  <button type="button" data-testid="port-hint" onClick={() => { const prev = { type: place!.type, sub: place!.sub_type ?? "" }; void handleTypeAndSubTypeChange("logistics", "port").then(() => toast({ message: "Marked as a port", undo: () => void handleTypeAndSubTypeChange(prev.type, prev.sub) })); }}
                    className="mb-4 w-full text-left text-[13.5px] px-3.5 py-3 rounded-xl" style={{ background: "#F3F6F9", color: "#1A1A2E" }}>
                    Is this a port of call? <span className="underline underline-offset-2 font-medium">Mark it as a port</span>
                  </button>
                )}
                {/* A connection is added from the flight you're looking at (19 Nov 2026, approved frame 2). */}
                {passView && !readOnly && !passConn?.after && days && days.length > 0 && connectFromMenu && (
                  <div className="-mt-3 mb-3">
                    <ConnectingFlight fromMenu onDone={() => setConnectFromMenu(false)} card={localCard} view={passView} days={days} onAdded={(c) => {
                      onCardCopied?.(c);
                      setFlightsVersion((v) => v + 1);
                      toast({ message: "Connecting flight added" });
                    }} />
                  </div>
                )}
                {/* No notes, checklist or Recommended by on a cruise card (5 Dec 2026, Brennan: "you
                    don't need a notes, checklist or recommended by on either of those cards"). */}
                {!cruiseAs && renderDetail()}
              </CostContext.Provider>
            </NoteDisplay.Provider>

            {/* Notes, always reachable. The detail components render notes
                when there are any and hide the empty row until "Add details"
                is on; this row fills that gap so a first note is one tap, not
                a hunt for the gate. It steps aside when the component's own
                empty row is showing, so the field never appears twice. */}
            {/* Not on a travel card (16 Nov 2026): its italic "Add a note…" was the
                one empty box on the leg; a note is still in Add details. */}
            {place && !legCard && !cruiseAs && !readOnly && !showEmptyFields && !(localCard.details as { notes?: string } | null)?.notes && (
              <div className="mt-5 pt-4 border-t border-gray-100">
                <FieldRow
                  value=""
                  placeholder="Add a note…"
                  multiline
                  onSave={(v) => saveDetails("notes", v.trim())}
                />
              </div>
            )}

            {/* Checklist — the card's own list of things to tick off, the
                Trello shape: many small checklists in context, not one long
                trip-level one. Below the notes (Brennan, 25 Sep 2026): the note
                is what you read first; the list is what you work through.
                A guest reads it; only the owner works it.
                A card WITHOUT one shows nothing here: the empty "Add a
                checklist" row is an empty field, and empty fields wait behind
                "Add details" like Recommended by (Brennan, 24 Sep 2026).
                Never on a hotel (Brennan, 21 Dec 2026: "just going to be noise"). */}
            {(() => {
              if (localCard.place?.sub_type === "hotel") return null;
              const items = readChecklist(localCard.details);
              const has = items !== null && items.length > 0;
              if (cruiseAs || (!has && (readOnly || !showEmptyFields))) return null;
              return <CardChecklist items={items} onSave={readOnly ? undefined : saveChecklist} />;
            })()}

            {/* Recommended by — a person, not a rating. The map's add flow can
                set it at save time; this is where it gets added or corrected
                afterwards, so a place saved before you knew who sent you there
                can still be credited. Follows the sheet's field convention:
                hidden when empty until "Add details" is on. */}
            {/* Shown when set, or when "Add details" is on. Brennan tried it
                always-on (Sep 2026) and found the card cluttered; the casual
                place to add a recommender is the map popup, which edits it
                inline. */}
            {place && !cruiseAs && (recommendedBy || (!readOnly && showEmptyFields)) && (
              <div className="mt-5 pt-4 border-t border-gray-100">
                <SectionLabel>Recommended by</SectionLabel>
                <FieldRow
                  value={recommendedBy}
                  placeholder="Who recommended this…"
                  onSave={readOnly ? undefined : saveRecommendedBy}
                />
                {/* Back to what you saw (16 Nov 2026): the TikTok, the article. */}
                {recommendedBy && recLink && (
                  <a
                    href={recLink.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="recommended-link"
                    className="relative inline-flex items-center gap-1 mt-1 min-h-[44px] text-[13.5px] underline underline-offset-2"
                    style={{ color: "rgba(26,26,46,0.62)", textDecorationColor: "rgba(26,26,46,0.25)" }}
                  >
                    Open on {recLink.host} ↗
                  </a>
                )}
              </div>
            )}

            {/* Weekly hours, folded, back at the bottom where they sat before
                73c7213 (7 Oct 2026, mock t04). The row shows the card's day;
                a tap opens the week. Past-midnight closes read "(next day)"
                or "midnight" (044d3b2). */}
            {weekdayText && (
              <div className="mt-5 pt-4 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setHoursOpen((v) => !v)}
                  aria-expanded={hoursOpen}
                  aria-label="Opening hours"
                  className="relative w-full flex items-center gap-1.5 mb-2 text-left"
                >
                  {/* 44px tall (7 Oct 2026, phone harness): up over the rule into
                      empty space, 4px down; Add details takes 12 of the 16px between. */}
                  <span aria-hidden="true" data-testid="hours-target" className="absolute inset-x-0 -top-[21px] -bottom-1" />
                  <Clock size={14} weight="light" className="text-activity/50" />
                  <span className="text-[12px] font-medium text-activity">Hours</span>
                  {!hoursOpen && cardDayLine && (
                    <span data-testid="hours-summary" className="text-[12.5px] text-activity/60 truncate ml-1">
                      {/* The day is Closed and the warning above says so: show the
                          week instead of repeating it (16 Nov 2026). */}
                      {/^closed$/i.test(cardDayLine.value.trim()) ? (weekSummary(weekdayText) ?? readableHours(cardDayLine.value)) : readableHours(cardDayLine.value)}
                    </span>
                  )}
                  <CaretDown
                    size={12}
                    weight="bold"
                    className="ml-auto text-activity/40 flex-shrink-0"
                    style={{ transform: hoursOpen ? "rotate(180deg)" : "none", transition: "transform 150ms" }}
                  />
                </button>
                <ul className="space-y-1" hidden={!hoursOpen}>
                  {weekdayText.map((line, i) => {
                    const idx = line.indexOf(": ");
                    const day = idx >= 0 ? line.slice(0, idx) : line;
                    const value = idx >= 0 ? readableHours(line.slice(idx + 2)) : "";
                    return (
                      <li key={i} className="flex justify-between gap-4 text-[12.5px] leading-snug">
                        <span className="text-activity/50">{day}</span>
                        <span className="text-activity/80 text-right">{value}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {/* The Booked switch moved into the ⋯ menu at the top (6 Oct 2026). */}

            {/* Add details / collapse toggle — owner only, not shown for notes */}
            {/* Not on a drive (25 Nov 2026): notes, a checklist and Recommended by are not
                what a drive needs. A train, bus or ferry keeps it for its ticket. */}
            {!readOnly && !cruiseAs && !(legCard && (readMode(localCard.details) ?? "drive") === "drive") && ((place && place.sub_type !== "note") || noteKind) && (
              <button
                onClick={() => setShowEmptyFields((v) => !v)}
                data-walk="card-add-details"
                className="relative mt-4 flex items-center gap-1.5 text-[12px] text-gray-400 hover:text-gray-600 transition-colors"
              >
                <span aria-hidden="true" data-testid="add-details-target" className="absolute -inset-x-1 -top-3 -bottom-[14px]" />
                <span className="w-4 h-4 rounded-full border border-gray-300 flex items-center justify-center flex-shrink-0 text-[10px] font-bold leading-none">
                  {showEmptyFields ? "−" : "+"}
                </span>
                {showEmptyFields ? "Hide empty fields" : "Add details"}
              </button>
            )}

            {/* Delete, at the end of everything. It used to be a trash glyph in
                the header between the paperclip and the phone number, which is
                one slip from losing a card you meant to call. Down here you
                have to arrive at it. Still instant — every host has a six-second
                undo, and a confirm dialog would be a second, stricter model for
                one act. */}
            {!readOnly && passOn && !justDeleted ? null : !readOnly && justDeleted ? (
              <p className="mt-7 w-full py-3 text-center text-[13px] font-medium" style={{ color: "rgba(26,26,46,0.45)" }}>
                {deletedToast(localCard)} — undo above{/* named, was "Card deleted" (6 Oct 2026, delight audit) */}
              </p>
            ) : !readOnly ? (
              <button
                onClick={handleDelete}
                disabled={isDeleting}
                className="mt-7 w-full py-3 rounded-xl border border-[rgba(26,26,46,0.10)] text-[13px] font-medium
                           text-[rgba(26,26,46,0.45)] hover:text-red-500 hover:border-red-200 hover:bg-red-50/50
                           disabled:opacity-40 transition-colors"
              >
                {isDeleting ? "Deleting…" : "Delete card"}
              </button>
            ) : null}
          </div>
          {/* Gradient fade to hint at more content below */}
          {!passOn && <div className="absolute bottom-0 left-0 right-0 h-8 bg-gradient-to-t from-white to-transparent pointer-events-none" />}
        </div>

        {/* Bottom action area. Rendered only when it has something to say —
            an empty one still drew its top border and reserved padding, which
            is the shelf we just removed reappearing as a stripe. */}
        {(!!deleteError
          || (!readOnly && localCard.status === "interested" && !!days && days.length > 0)) && (
        <div className="flex-shrink-0 border-t border-gray-100 bg-white">
          {/* Assign to Day — only for unplaced cards */}
          {!readOnly && localCard.status === "interested" && days && days.length > 0 && (
            <div className="px-5 pt-4 pb-2">
              {addToDay ? (
                /* From the add sheet the day is already known (6 Oct 2026,
                   taps audit): one tap adds, then back to the sheet. */
                <button
                  onClick={async () => {
                    if (addingToDay) return;
                    setAddingToDay(true);
                    const ok = await addToDay.onAdd();
                    setAddingToDay(false);
                    if (ok) onClose();
                  }}
                  disabled={addingToDay}
                  className="w-full py-3 rounded-xl bg-activity text-white text-[14px] font-bold active:scale-[0.98] transition-all disabled:opacity-60"
                >
                  Add to {addToDay.label}
                </button>
              ) : (
              <button
                onClick={() => setShowDayPicker(true)}
                className="w-full py-3 rounded-xl bg-activity text-white text-[14px] font-bold active:scale-[0.98] transition-all"
              >
                Put on a day
              </button>
              )}
            </div>
          )}

          {/* The delete-confirm panel that used to live here is gone: delete is
              instant with the host's undo (one model everywhere, simplification
              audit). Only the error line survives, for a failed delete. */}
          {deleteError && (
            <p className="text-[11px] text-red-500 text-center px-5 py-3">{deleteError}</p>
          )}
        </div>
        )}

        {/* Attachments panel */}
        {showAttachments && (
          <AttachmentsPanel
            card={localCard}
            onClose={() => setShowAttachments(false)}
            onCardUpdate={(updated) => { setLocalCard(updated); onCardUpdate?.(updated); }}
            // A booking's check-out and the rest of its package land on other
            // days: the host splices them in as it does a copied card.
            onCardsAdded={(cards) => cards.forEach((c) => onCardCopied?.(c))}
          />
        )}

        {/* Link place sheet — a card with no linked place has no type, so the
            picker shows every saved place (null = no filter). */}
        {showLinkSheet && (
          <div className="absolute inset-0 z-30">
            <LinkPlaceSheet
              mode="link"
              tripId={localCard.trip_id}
              cardType={place?.type ?? null}
              onLink={handleLinkPlace}
              onClose={() => setShowLinkSheet(false)}
            />
          </div>
        )}

        {/* Move to day picker overlay */}
        {showMovePicker && days && (
          <DayPickerOverlay
            title="Move to day"
            days={days}
            currentDayId={localCard.day_id}
            onSelect={handleMoveToDay}
            onClose={() => setShowMovePicker(false)}
          />
        )}

        {/* Copy to day picker overlay — same list, different verb */}
        {showCopyPicker && days && (
          <RepeatDaysOverlay
            days={days}
            currentDayId={localCard.day_id}
            onConfirm={handleRepeat}
            onClose={() => setShowCopyPicker(false)}
          />
        )}

        {/* Day picker overlay */}
        {showDayPicker && days && (
          <DayPickerOverlay
            title="Put on a day"
            days={days}
            onSelect={handleAssignToDay}
            onClose={() => setShowDayPicker(false)}
          />
        )}
      </div>
    </div>

    <NavigationSheet
      isOpen={navSheetOpen}
      onClose={() => setNavSheetOpen(false)}
      placeName={navTarget.placeName}
      placeId={navTarget.placeId}
      lat={navTarget.lat}
      lng={navTarget.lng}
      address={navTarget.address}
      onRemember={setNavApp}
    />
      {timeOpen && (
        <TimeSheet card={localCard} onClose={() => setTimeOpen(false)} onSave={saveTimes} />
      )}
      {stayOpen && days?.length && isPortCard(localCard) ? (() => {
        const dates = days.map((d) => d.date).sort();
        const docks = days.find((d) => d.id === localCard.day_id)?.date ?? dates[0];
        return (
          <StayDatesSheet
            port
            title={cardTitle(localCard)}
            tripStart={dates[0]}
            tripEnd={dates[dates.length - 1]}
            // Opened with both days picked (the same day counts), so the first tap starts again, as for a hotel.
            initial={{ checkIn: docks, checkOut: addIsoDays(docks, nightsInPort(localCard)), start: localCard.start_time, end: localCard.end_time }}
            otherNights={otherPortDays}
            onSave={savePort}
            onClose={() => setStayOpen(false)}
          />
        );
      })() : stayOpen && days?.length ? (() => {
        const dates = days.map((d) => d.date).sort();
        const checkIn = days.find((d) => d.id === localCard.day_id)?.date ?? dates[0];
        const dd = localCard.details as { check_out?: unknown; check_out_date?: unknown };
        const iso = (x: unknown) => (typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x) ? x : null);
        return (
          <StayDatesSheet
            title={cardTitle(localCard)}
            tripStart={dates[0]}
            tripEnd={dates[dates.length - 1]}
            initial={{ checkIn, checkOut: iso(dd.check_out) ?? iso(dd.check_out_date) ?? iso(stayCheckOut), start: localCard.start_time, end: localCard.end_time }}
            otherNights={otherStayNights}
            onSave={saveStay}
            onClose={() => setStayOpen(false)}
          />
        );
      })() : null}
    </>
  );
}
