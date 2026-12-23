"use client";

// ── Plan a journey ────────────────────────────────────────────────────────
// The whole "Plan a journey" screen, with no opinion about where it is being
// rendered. /trips/new mounts it as a page (so a bookmark or a shared link
// still works); the New-journey overlay mounts the very same component over
// whatever the traveller was already looking at. There is exactly one copy of
// this form logic.
//
// Host contract (see components/ui/Overlay.tsx): a flex column — a
// flex-shrink-0 header, then a `flex-1 min-h-0 overflow-y-auto` body holding
// every text input, with deep bottom padding so a phone keyboard can never
// bottom out a field behind itself.

import { calendarGrid } from "@/lib/calendarGrid";
import { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo } from "react";
import { dropdownPlacement, DROPDOWN_GAP, type Placement } from "@/lib/ui/dropdownPlacement";
import { newJourneyHref } from "@/lib/tripHref";
import { isPhone } from "@/lib/device";
import { matchRegions, REGIONS } from "@/lib/places/regions";
import { getAuthUser } from "@/lib/supabase/authUser";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { isCruiseName } from "@/lib/places/inferType";
import { useToast } from "@/components/ui/Toast";
import { NESTED_SHEET_ATTR } from "@/components/ui/Overlay";
import type { NewJourneySeed } from "@/lib/newJourneySeed";
import {
  computeOpenWindows,
  isoOf,
  addDays,
} from "@/lib/yearView/openWindows";
import type { OpenWindow, TravelWindowRow } from "@/lib/yearView/openWindows";
import { isHouseholdOwner } from "@/lib/household";
import { SCHOOL_CALENDAR } from "@/lib/yearView/schoolCalendar";
import PartyPicker from "@/components/trip/PartyPicker";
import SettingsGlyph from "./SettingsGlyph";
import { BOXED_ROWS } from "@/components/ui/boxedRows";
import { partyFrom, agesFrom, ageForward, partySize as sizeOf, type Party } from "@/lib/party";
import { useMonthSlide } from "@/hooks/useMonthSlide";
import ExtraCity from "./ExtraCity";
import { checkCities } from "@/lib/trip/cities";
import { tripDates } from "@/lib/tripDates";
import { canCreateJourney, type Entitlement, isPaymentRequired } from "@/lib/paywall/allowance";
import JourneyPaywall from "@/components/trip/JourneyPaywall";

const UNSPLASH_KEY = process.env.NEXT_PUBLIC_UNSPLASH_ACCESS_KEY;

// The user's journeys, read once when the picker opens so the verdict line
// can say "you're already going somewhere then".
interface PickerTrip {
  id: string;
  title: string;
  start_date: string;
  end_date: string;
  archived: boolean;
}

// Verdict tones — the same four-tone palette the year strip's heat row uses
const VERDICT_STYLE = {
  good: { bg: "#DCE8D4", fg: "#3F5D33" },
  mid:  { bg: "#EDE9D8", fg: "#6B6538" },
  bad:  { bg: "#F5DAD2", fg: "#93402A" },
} as const;

interface DestinationPrediction {
  description: string;
  place_id: string;
  structured_formatting?: {
    main_text: string;
    secondary_text?: string;
  };
}

interface SelectedDestination {
  name: string;
  placeId: string;
  lat: number;
  lng: number;
}

// ── Formatting helpers ────────────────────────────────────────────────────

function suggestTripName(cityName: string, startDate: string): string {
  if (!cityName || !startDate) return "";
  const city = cityName.split(",")[0].trim();
  const [y, m] = startDate.split("-");
  const month = new Date(Number(y), Number(m) - 1, 1).toLocaleString("en-US", { month: "long" });
  return `${city} ${month} ${y}`;
}

function fmtDate(dateStr: string): string {
  return new Date(dateStr + "T00:00:00").toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

// "Aug 18–29" inside one month, "Aug 28 – Sep 2" across two
function fmtRange(startIso: string, endIso: string): string {
  const a = new Date(startIso + "T00:00:00");
  const b = new Date(endIso + "T00:00:00");
  return a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear()
    ? `${a.toLocaleDateString("en-US", { month: "short" })} ${a.getDate()}–${b.getDate()}`
    : `${fmtDate(startIso)} – ${fmtDate(endIso)}`;
}

function countDays(start: string, end: string): number {
  const s = new Date(start + "T00:00:00");
  const e = new Date(end + "T00:00:00");
  return Math.max(1, Math.round((e.getTime() - s.getTime()) / 86400000) + 1);
}


const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

interface Props {
  /** Optional destination catalog for an isolated practice journey. */
  practiceDestinations?: { name: string; lat: number; lng: number }[];
  /** Dates and/or destination handed over by a deep link or an in-app trigger. */
  seed?: NewJourneySeed | null;
  /**
   * Chrome only. "page" draws the standalone screen — full height, and the
   * desktop card measure around the form. "overlay" leaves both to the host,
   * which is already a card.
   */
  variant?: "page" | "overlay";
  /** Back / close. Defaults to router.back(). */
  onDismiss?: () => void;
  /** Called with the new journey's id and where to land (Day 1 of its
   *  Agenda). Defaults to navigating there. */
  onCreated?: (tripId: string, landing: string) => void;
}

export default function NewJourneyForm({
  seed = null,
  variant = "page",
  onDismiss,
  onCreated,
  practiceDestinations,
}: Props) {
  const router = useRouter();
  const { toast } = useToast();
  const overlay = variant === "overlay";

  const seededDates = seed?.start && seed?.end ? { start: seed.start, end: seed.end } : null;
  const seededDest =
    seed?.destDisplay && seed.destLat != null && seed.destLng != null
      ? { display: seed.destDisplay, lat: seed.destLat, lng: seed.destLng }
      : null;

  const dismiss = useCallback(() => {
    if (onDismiss) onDismiss();
    else router.back();
  }, [onDismiss, router]);

  // Destination autocomplete — pre-seeded from a deep link exactly as an
  // autocomplete pick would set it (display value + coords; no placeId, which
  // only feeds the details lookup). Still fully editable.
  const [destInput,       setDestInput]       = useState(seededDest?.display ?? "");
  const [suggestions,     setSuggestions]     = useState<DestinationPrediction[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  // Where the list goes so it can be seen over a phone's keyboard
  // (lib/ui/dropdownPlacement): measured against what is actually visible.
  const destRowRef = useRef<HTMLDivElement>(null);
  const [destPlace, setDestPlace] = useState<(Placement & { left: number; width: number; y: number }) | null>(null);
  // Who to invite, typed while planning; the invites go out the moment the
  // journey exists (Brennan, Sep 2026: share right off the bat).
  const [inviteEmails, setInviteEmails] = useState("");
  // The description just picked: the fetch below must not re-open the list
  // for it while the details call is still in flight.
  const lastPicked = useRef<string | null>(null);
  const [destination,     setDestination]     = useState<SelectedDestination | null>(
    seededDest
      ? { name: seededDest.display, placeId: "", lat: seededDest.lat, lng: seededDest.lng }
      : null
  );
  const [loadingDetails,  setLoadingDetails]  = useState(false);
  const sessionToken = useRef(crypto.randomUUID());
  const debounceRef  = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Cover state
  const [coverUrl,         setCoverUrl]         = useState<string | null>(null);
  const [,                 setCoverError]       = useState(false);
  const [,                 setFetchingCover]    = useState(false);

  // Form fields
  const [tripName,      setTripName]      = useState("");
  const [tripNameDirty, setTripNameDirty] = useState(false);
  const [startDate,     setStartDate]     = useState(seededDates?.start ?? "");
  const [endDate,       setEndDate]       = useState(seededDates?.end ?? "");
  // Adults, kids with ages, seniors (lib/party). Starts from the last journey.
  const [party,         setParty]         = useState<Party>({ adults: 1, seniors: 0, kids: [] });
  // More cities (20 Dec 2026, Brennan's mock): each starts the day the one
  // before ends, so only its last day is picked (lib/trip/cities).
  const [extra, setExtra] = useState<{ name: string; lat: number | null; lng: number | null; end: string }[]>([]);
  const [cityPick, setCityPick] = useState<number | null>(null);
  const cityStart = useCallback((k: number) => (k === 0 ? endDate : extra[k - 1]?.end ?? ""), [endDate, extra]);
  const tripEnd = extra.length ? extra[extra.length - 1].end || endDate : endDate;
  // A city whose last day is no longer after its start (an earlier city moved) loses its dates.
  useEffect(() => {
    setExtra((prev) => {
      let from = endDate, changed = false;
      const next = prev.map((c) => {
        const ok = !c.end || (!!from && c.end > from);
        if (!ok) changed = true;
        const out = ok ? c : { ...c, end: "" };
        from = out.end;
        return out;
      });
      return changed ? next : prev;
    });
  }, [endDate, extra]);
  // A cruise is decided when the journey is planned (Brennan, 27 Sep 2026),
  // so it is asked here; Settings changes it later. It follows the name
  // ("… cruise") until the row itself is tapped.
  const [cruiseTap, setCruiseTap] = useState<boolean | null>(null);
  const cruise = cruiseTap ?? isCruiseName(tripName);
  // Travellers starts where the last journey left it. A family app that
  // opens on "1" every time is a form to correct, not a plan (new-journey
  // audit, Sep 2026). Only until the traveller touches the control.
  const partyTouched = useRef(false);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const supabase = createClient();
      // The journey this person made last, not the one that starts latest, and never an
      // archived one or a journey someone shared with them (20 Dec 2026).
      const user = (await supabase.auth.getSession()).data.session?.user;
      if (!user) return;
      const { data } = await supabase
        .from("trips")
        .select("party_size, party_ages, start_date")
        .eq("user_id", user.id)
        .is("archived_at", null)
        .not("party_size", "is", null)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      const last = data as { party_size?: number | null; party_ages?: number[] | null; start_date?: string | null } | null;
      if (!cancelled && last?.party_size && last.party_size > 0) setLastParty({ size: last.party_size, ages: last.party_ages ?? null, start: last.start_date ?? null });
    })();
    return () => { cancelled = true; };
  }, []);
  // The last journey's travellers, aged to this journey's dates once they are
  // picked (lib/party ageForward): a year later, the kids are a year older.
  const [lastParty, setLastParty] = useState<{ size: number; ages: number[] | null; start: string | null } | null>(null);
  useEffect(() => {
    if (!lastParty || partyTouched.current) return;
    setParty(partyFrom(lastParty.size, ageForward(lastParty.ages, lastParty.start, startDate || new Date().toISOString().slice(0, 10))));
  }, [lastParty, startDate]);
  const [saving,        setSaving]        = useState<false | "plan" | "self">(false);
  const [saveError,     setSaveError]     = useState<string | null>(null);

  // The paywall (lib/paywall/allowance): the first journey is free. Checked
  // as the form opens so nobody fills it in to be refused at the end; the
  // database trigger is the real gate, and its refusal lands here too. The
  // practice journey (demo) writes to an isolated store and is never gated.
  const [locked, setLocked] = useState(false);
  useEffect(() => {
    if (practiceDestinations) return;
    let cancelled = false;
    (async () => {
      const supabase = createClient();
      const user = await getAuthUser(supabase).catch(() => null);
      if (!user) return;
      const [{ data: profile }, { data: owned }] = await Promise.all([
        supabase.from("users").select("has_paid, trip_credits, pass_until").eq("id", user.id).maybeSingle(),
        supabase.from("trips").select("title").eq("user_id", user.id),
      ]);
      if (!cancelled && owned && !canCreateJourney(profile as Entitlement | null, owned as { title: string | null }[])) setLocked(true);
    })();
    return () => { cancelled = true; };
  }, [practiceDestinations]);

  // Date picker state — the calendar opens on the seeded start month when
  // dates were handed over, otherwise on the current month
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [calYear,  setCalYear]  = useState(() =>
    seededDates ? Number(seededDates.start.slice(0, 4)) : new Date().getFullYear()
  );
  const [calMonth, setCalMonth] = useState(() =>
    seededDates ? Number(seededDates.start.slice(5, 7)) - 1 : new Date().getMonth()
  );
  const [pickStart, setPickStart] = useState<string | null>(null);
  const [pickEnd,   setPickEnd]   = useState<string | null>(null);
  const [pickPhase, setPickPhase] = useState<"start" | "end">("start");

  // Planning context for the picker — the user's journeys (for the overlap
  // warning) and their saved ideal windows (which feed the quick chips
  // alongside the school/stat calendar). Fetched once, the first time the
  // picker opens; this is already a client component.
  const [pickerTrips,   setPickerTrips]   = useState<PickerTrip[]>([]);
  const [pickerWindows, setPickerWindows] = useState<TravelWindowRow[]>([]);
  const [pickerReady,   setPickerReady]   = useState(false);
  const [isOwner,       setIsOwner]       = useState(false);
  const pickerFetched = useRef(false);

  useEffect(() => {
    if (!showDatePicker || pickerFetched.current) return;
    pickerFetched.current = true;
    let cancelled = false;
    (async () => {
      const supabase = createClient();
      const { data: { session } } = await supabase.auth.getSession();
      if (!cancelled) setIsOwner(isHouseholdOwner(session?.user?.id));
      // RLS scopes both reads to the signed-in user
      const { data: tripRows } = await supabase
        .from("trips")
        .select("id, title, start_date, end_date, archived");
      // Undated journeys can't overlap anything — drop them at the door
      if (!cancelled && tripRows) {
        setPickerTrips(
          tripRows.filter((t): t is PickerTrip => !!t.start_date && !!t.end_date)
        );
      }
      try {
        const { data: winRows } = await supabase
          .from("travel_windows")
          .select("id, label, start_date, end_date")
          .order("start_date", { ascending: true });
        if (!cancelled && winRows) setPickerWindows(winRows as TravelWindowRow[]);
      } catch {
        // No saved windows is not an error — the school/stat chips stand alone
      }
      if (!cancelled) setPickerReady(true);
    })();
    return () => { cancelled = true; };
  }, [showDatePicker]);

  // Same rolling 12-month horizon the "Your year" strip plans against
  const todayStr = useMemo(() => {
    const n = new Date();
    return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`;
  }, []);
  const { todayD, winEnd } = useMemo(() => {
    const now = new Date();
    return {
      todayD: new Date(now.getFullYear(), now.getMonth(), now.getDate()),
      winEnd: addDays(new Date(now.getFullYear(), now.getMonth() + 12, 1), -1),
    };
  }, []);

  // The school-break and PA-day chips come from Brennan's kids' school board
  // (lib/household.ts), so only his account gets them; for anyone else they
  // would be someone else's holidays.
  const openWindows = useMemo(
    () =>
      isOwner
        ? computeOpenWindows({ trips: pickerTrips, travelWindows: pickerWindows, todayD, winEnd, calendar: SCHOOL_CALENDAR })
        : [],
    [isOwner, pickerTrips, pickerWindows, todayD, winEnd]
  );

  // Chips: EVERY open window in the rolling year, soonest first, in a
  // horizontal scroller. Capping at four hid most of the year — from late
  // August that left exactly one PA day and no March break, which reads as
  // missing data rather than a cap. Held back until the journeys read lands,
  // so a window a journey already covers never flashes up as free.
  const quickWindows = useMemo(
    () => (pickerReady ? openWindows : []),
    [pickerReady, openWindows]
  );

  // The chip strip scrolls by thumb on a phone; on desktop a mouse has no
  // horizontal gesture, so a vertical wheel over the strip scrolls it and the
  // arrows nudge it a chip-width at a time.
  const chipScrollerRef = useRef<HTMLDivElement>(null);
  const handleChipWheel = useCallback((e: React.WheelEvent<HTMLDivElement>) => {
    const el = chipScrollerRef.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;
    if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return; // already horizontal
    el.scrollLeft += e.deltaY;
  }, []);
  const nudgeChips = useCallback((dir: 1 | -1) => {
    chipScrollerRef.current?.scrollBy({ left: dir * 160, behavior: "smooth" });
  }, []);

  // Year row — this year and the next two
  const yearOptions = useMemo(() => {
    const y = new Date().getFullYear();
    return [y, y + 1, y + 2];
  }, []);

  // Verdict on the picked range: a booked journey outranks everything, then
  // a clean fit inside an open window, then a near miss. Nothing notable
  // gets no line rather than a shrug.
  const verdict = useMemo(() => {
    if (!pickStart || !pickEnd || !pickerReady) return null;
    const days = countDays(pickStart, pickEnd);
    const dayLabel = `${days} day${days !== 1 ? "s" : ""}`;

    const clash = pickerTrips.find(
      (t) => !t.archived && t.start_date <= pickEnd && t.end_date >= pickStart
    );
    if (clash) {
      return {
        tone: "bad" as const,
        text: `Overlaps ${clash.title} · ${fmtRange(clash.start_date, clash.end_date)}`,
      };
    }

    const inside = openWindows.find(
      (w) => isoOf(w.start) <= pickStart && isoOf(w.end) >= pickEnd
    );
    if (inside) {
      return {
        tone: "good" as const,
        text: `${inside.name} · ${dayLabel} · no journey booked`,
      };
    }

    // Partly overlapping, or butted right up against, an open window
    const near = openWindows.find(
      (w) =>
        isoOf(addDays(w.start, -1)) <= pickEnd && isoOf(addDays(w.end, 1)) >= pickStart
    );
    if (near) {
      const overlapping = isoOf(near.start) <= pickEnd && isoOf(near.end) >= pickStart;
      return {
        tone: "mid" as const,
        text: `${dayLabel} · ${overlapping ? "partly in" : "just outside"} ${near.name} (${fmtRange(isoOf(near.start), isoOf(near.end))})`,
      };
    }
    return null;
  }, [pickStart, pickEnd, pickerReady, pickerTrips, openWindows]);

  // Auto-suggest trip name when destination or start date changes
  useEffect(() => {
    if (!tripNameDirty && destination && startDate) {
      setTripName(suggestTripName(destination.name, startDate));
    }
  }, [destination, startDate, tripNameDirty]);

  // Debounced city autocomplete. The second guard keeps the dropdown from
  // popping open when the input merely reflects an already-confirmed
  // destination (e.g. seeded from a wishlist link on mount).
  useEffect(() => {
    if (destInput.length < 2 || destInput === lastPicked.current || (destination && destInput === destination.name)) {
      setSuggestions([]);
      setShowSuggestions(false);
      return;
    }
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(async () => {
      try {
        const res  = await fetch(
          `/api/places/autocomplete?input=${encodeURIComponent(destInput)}&sessiontoken=${sessionToken.current}&types=(regions)`,
        );
        const data = await res.json() as { predictions?: DestinationPrediction[] };
        // Continents and multi-country regions first (lib/places/regions).
        const regions: DestinationPrediction[] = matchRegions(destInput).map((r) => ({
          description: r.name, place_id: `region:${r.name}`,
          structured_formatting: { main_text: r.name, secondary_text: "Several countries" },
        }));
        setSuggestions([...regions, ...(data.predictions ?? [])]);
        setShowSuggestions(true);
      } catch { /* ignore */ }
    }, 300);
  }, [destInput, destination]);

  // Brennan, 2 Oct 2026: "the keyboard is so high that you can't see that it's
  // giving you a suggestion of the place below it unless you scroll down."
  // The list is fixed to the field's measured box and goes above it when the
  // keyboard leaves no room below; it follows the keyboard and any scroll.
  useLayoutEffect(() => {
    if (!showSuggestions) { setDestPlace(null); return; }
    const measure = () => {
      const row = destRowRef.current;
      if (!row) return;
      const r = row.getBoundingClientRect();
      const vv = window.visualViewport;
      const view = vv ? { offsetTop: vv.offsetTop, height: vv.height } : { offsetTop: 0, height: window.innerHeight };
      const p = dropdownPlacement({ top: r.top, bottom: r.bottom }, view);
      setDestPlace({ ...p, left: r.left, width: r.width, y: p.side === "below" ? r.bottom + DROPDOWN_GAP : r.top - DROPDOWN_GAP });
    };
    measure();
    const vv = window.visualViewport;
    vv?.addEventListener("resize", measure);
    vv?.addEventListener("scroll", measure);
    window.addEventListener("resize", measure);
    document.addEventListener("scroll", measure, true);
    return () => {
      vv?.removeEventListener("resize", measure);
      vv?.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
      document.removeEventListener("scroll", measure, true);
    };
  }, [showSuggestions, suggestions.length]);

  const handleSelectSuggestion = useCallback(async (p: DestinationPrediction) => {
    lastPicked.current = p.description;
    setDestInput(p.description);
    setSuggestions([]);
    setShowSuggestions(false);
    setLoadingDetails(true);
    setCoverError(false);
    try {
      // A region (Europe, the Caribbean) is Roam's own: no Google place behind it.
      const region = p.place_id.startsWith("region:") ? REGIONS.find((r) => r.name === p.description) : undefined;
      const res  = region ? null : await fetch(
        `/api/places/details?place_id=${encodeURIComponent(p.place_id)}&sessiontoken=${sessionToken.current}`,
      );
      const data = res ? await res.json() as { result?: { geometry?: { location?: { lat: number; lng: number } } } } : null;
      const loc = region ? { lat: region.lat, lng: region.lng } : data?.result?.geometry?.location;
      if (loc) {
        setDestination({
          name:    p.description,
          placeId: region ? "" : p.place_id,
          lat:     loc.lat,
          lng:     loc.lng,
        });
        sessionToken.current = crypto.randomUUID();

        // Auto-fetch Unsplash cover for the destination
        if (UNSPLASH_KEY) {
          setFetchingCover(true);
          fetch(
            `https://api.unsplash.com/search/photos?query=${encodeURIComponent(p.description + " travel landmark")}&per_page=1&orientation=landscape`,
            { headers: { Authorization: `Client-ID ${UNSPLASH_KEY}` } },
          )
            .then((r) => r.json())
            .then((d: { results?: { urls?: { regular?: string } }[] }) => {
              const url = d.results?.[0]?.urls?.regular ?? null;
              if (url) setCoverUrl(url);
            })
            .catch(() => { /* ignore */ })
            .finally(() => setFetchingCover(false));
        }
      }
    } catch { /* ignore */ } finally {
      setLoadingDetails(false);
    }
  }, []);


  // Dates display
  const dateRangeDisplay = startDate && endDate
    ? `${fmtDate(startDate)} → ${fmtDate(endDate)}`
    : startDate
    ? `${fmtDate(startDate)} → …`
    : "Select dates";
  const nightCount = startDate && endDate ? Math.max(0, countDays(startDate, endDate) - 1) : null;

  // Calendar picker helpers
  const openDatePicker = () => {
    if (startDate) {
      const d = new Date(startDate + "T00:00:00");
      setCalYear(d.getFullYear());
      setCalMonth(d.getMonth());
    } else {
      setCalYear(new Date().getFullYear());
      setCalMonth(new Date().getMonth());
    }
    setPickStart(startDate || null);
    setPickEnd(endDate || null);
    setPickPhase("start");
    setCityPick(null);
    setShowDatePicker(true);
  };

  // A later city's dates: the same calendar, its first day fixed, one tap for the last.
  const openCityPicker = (k: number) => {
    const from = cityStart(k);
    if (!from) return;
    const d = new Date((extra[k].end || from) + "T00:00:00");
    setCalYear(d.getFullYear());
    setCalMonth(d.getMonth());
    setPickStart(from);
    setPickEnd(extra[k].end || null);
    setPickPhase("end");
    setCityPick(k);
    setShowDatePicker(true);
  };

  const prevMonth = () => {
    if (calMonth === 0) { setCalMonth(11); setCalYear((y) => y - 1); }
    else setCalMonth((m) => m - 1);
  };
  const nextMonth = () => {
    if (calMonth === 11) { setCalMonth(0); setCalYear((y) => y + 1); }
    else setCalMonth((m) => m + 1);
  };  // Swipe the month left or right; the arrows stay (6 Oct 2026, Brennan:
  // "scroll left and right without using the arrows").
  // The month slides with the finger and on the arrows (hooks/useMonthSlide, 20 Dec 2026).
  const monthSlide = useMonthSlide({ onNext: nextMonth, onPrev: prevMonth });


  // One tap fills the range and moves the calendar to it
  const handleQuickWindow = (w: OpenWindow) => {
    setPickStart(isoOf(w.start));
    setPickEnd(isoOf(w.end));
    setPickPhase("start");
    setCalYear(w.start.getFullYear());
    setCalMonth(w.start.getMonth());
  };

  const handleDayClick = (dateStr: string) => {
    if (cityPick !== null) { if (pickStart && dateStr > pickStart) setPickEnd(dateStr); return; }
    if (pickPhase === "start") {
      setPickStart(dateStr);
      setPickEnd(null);
      setPickPhase("end");
    } else {
      if (pickStart && dateStr < pickStart) {
        setPickStart(dateStr);
        setPickEnd(null);
      } else {
        setPickEnd(dateStr);
        setPickPhase("start");
        // The second tap finishes the range but picking both does not close
        // the sheet: Done does (Brennan, 2 Oct 2026: "people need to do their
        // start and end date and then press Done"). The Sep 2026 click audit
        // had made the second tap close it, which also hid the overlap line.
      }
    }
  };

  const handleDateDone = () => {
    if (cityPick !== null) {
      const k = cityPick;
      if (pickEnd) setExtra((prev) => prev.map((c, i) => (i === k ? { ...c, end: pickEnd } : c)));
      setCityPick(null);
      setShowDatePicker(false);
      return;
    }
    if (pickStart) setStartDate(pickStart);
    if (pickEnd) setEndDate(pickEnd);
    else if (pickStart) setEndDate(pickStart);
    setShowDatePicker(false);
  };

  // Escape closes the innermost thing first. Inside an overlay this listener
  // runs alongside the shell's, which skips Escape while a nested sheet is
  // marked open — so one keypress closes the picker, not the whole screen.
  useEffect(() => {
    if (!showDatePicker) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setShowDatePicker(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [showDatePicker]);

  const calCells = calendarGrid(calYear, calMonth);
  const calNights = pickStart && pickEnd ? Math.max(0, countDays(pickStart, pickEnd) - 1) : null;
  const calSummary = pickStart && pickEnd
    ? `${fmtDate(pickStart)} → ${fmtDate(pickEnd)} · ${calNights} night${calNights !== 1 ? "s" : ""}`
    : pickStart
    ? `${fmtDate(pickStart)} → …`
    : "Select start date";

  const extraDone = extra.every((c) => c.lat != null && c.lng != null && !!c.end);
  const isValid = !!destination && !!tripName.trim() && !!startDate && !!endDate && endDate >= startDate && extraDone;
  const canAddCity = !practiceDestinations && !!destination && !!startDate && !!endDate && endDate > startDate && extraDone && extra.length < 6;

  // planForMe (19 Dec 2026, Brennan): "Plan it for me" opens the journey with its
  // days being filled (the phone's map, the computer's week, both ?create=1, which
  // plays the ending and leaves "Journey planned · Undo"); "I'll plan it myself"
  // opens it empty, as before.
  const handleCreate = useCallback(async (planForMe = false) => {
    if (!isValid || saving || !destination) return;
    setSaving(planForMe ? "plan" : "self");
    setSaveError(null);

    const supabase = createClient();
    const user = await getAuthUser(supabase);
    if (!user) {
      setSaving(false);
      setSaveError("You're signed out. Sign in and try again."); // 6 Oct 2026, delight audit
      return;
    }

    const tripId = crypto.randomUUID();

    const { error: tripErr } = await supabase.from("trips").insert({
      id:              tripId,
      user_id:         user.id,
      title:           tripName.trim(),
      destination:     destination.name,
      destination_lat: destination.lat,
      destination_lng: destination.lng,
      start_date:      startDate,
      end_date:        tripEnd,
      // Several cities, in order (lib/trip/cities); null for one.
      cities: extra.length && destination
        ? checkCities([
            { name: destination.name, lat: destination.lat, lng: destination.lng, start: startDate, end: endDate },
            ...extra.map((c, k) => ({ name: c.name, lat: c.lat as number, lng: c.lng as number, start: cityStart(k), end: c.end })),
          ])
        : null,
      party_size:      sizeOf(party),
      party_ages:      agesFrom(party, null),
      cruise,
      status:          "planning",
      // Persist manually chosen cover immediately so it's visible on the trip
      ...(coverUrl ? { cover_image_url: coverUrl } : {}),
    });

    if (tripErr) {
      setSaving(false);
      if (isPaymentRequired(tripErr)) { setLocked(true); return; }
      setSaveError("Couldn't create journey — please try again.");
      return;
    }

    // tripDates counts in UTC: local midnights lost the last day across the
    // spring clock change (6 Oct 2026).
    const days = tripDates(startDate, tripEnd).map((date, i) => ({
      id:         crypto.randomUUID(),
      trip_id:    tripId,
      date,
      day_number: i + 1,
    }));
    if (days.length > 0) {
      // Unchecked, this left a journey with no days and a screen that said
      // "No days in this trip yet." with nothing to do (UX audit, Sep 2026).
      const { error: daysErr } = await supabase.from("days").insert(days);
      if (daysErr) {
        toast({
          message: "The journey was created but its days weren't. Open Journey settings and save the dates to add them.",
          duration: 8000,
        });
      }
    }

    // Only fire the background cover fetch if we don't already have one
    if (!coverUrl) {
      fetch("/api/trips/fetch-cover", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ trip_id: tripId }),
      }).catch(() => { /* ignore */ });
    }

    // The journey exists — open it. The overlay host closes itself first, so
    // the traveller lands on the new map, not on the map behind a sheet.
    // A new journey lands on Day 1 of the Agenda, where "Add a place" writes
    // straight onto the day; the Map, with its intro card and its dropdown,
    // was 13 taps to the same result (UX audit, Sep 2026, finding 11).
    // Invites, if any were typed. Each one makes (or reuses) the journey's
    // share link server-side; a failure says so and points at Settings.
    const invitees = inviteEmails.split(/[,\s;]+/).map((x) => x.trim()).filter((x) => /^\S+@\S+\.\S+$/.test(x));
    if (invitees.length > 0) {
      const results = await Promise.all(invitees.map((email) =>
        fetch("/api/share/send-invite", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ trip_id: tripId, email }),
        }).then((r) => r.json() as Promise<{ sent?: boolean }>).catch(() => ({ sent: false }))
      ));
      const sent = results.filter((r) => r.sent).length;
      toast({
        message: sent === invitees.length
          ? (sent === 1 ? `Invited ${invitees[0]}` : `Invited ${sent} people`)
          : `Invited ${sent} of ${invitees.length}. The rest can be sent from Share in Settings.`,
        duration: 6000,
      });
    }

    // One step to where it opens (lib/tripHref): the week on a computer, Day 1 on a phone.
    const landing = newJourneyHref(tripId, { phone: isPhone(navigator.userAgent, null), planForMe, firstDayId: days[0]?.id });
    // From a share (30 Nov 2026): back to the share screen, which pins the place on this journey.
    if (seed?.then) router.push(`${seed.then}&into=${tripId}`);
    else if (onCreated) onCreated(tripId, landing);
    else router.push(landing);
  }, [isValid, saving, destination, tripName, startDate, endDate, tripEnd, extra, cityStart, party, cruise, coverUrl, inviteEmails, router, onCreated, toast, seed?.then]);

  return (
    <div className={overlay ? "flex-1 min-h-0 flex flex-col bg-white" : "flex flex-col min-h-dvh bg-white"}>

      {/* Header. Same row in both hosts; only the dismiss glyph changes —
          a back chevron on the page, a close cross in the overlay. */}
      <div className="flex items-center h-11 border-b border-gray-100 flex-shrink-0 relative bg-white sticky top-0 z-10">
        <button
          onClick={dismiss}
          className="flex items-center justify-center w-11 h-11 text-gray-500 hover:text-gray-800 transition-colors flex-shrink-0"
          aria-label={overlay ? "Close" : "Back"}
        >
          {overlay ? (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
              stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          ) : (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none"
              stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="15 18 9 12 15 6" />
            </svg>
          )}
        </button>
        <span className="absolute left-0 right-0 text-center text-[16px] font-semibold text-[#1A1A2E] pointer-events-none">
          Plan a journey
        </span>
      </div>

      {/* Scrollable body. The form is a phone-shaped column by design — as a
          page on desktop it centres in a card-width measure instead of
          stretching form rows across a 1900px screen; in an overlay the host
          is already that card, so the measure is dropped. pb-24 is the phone
          keyboard's room to scroll the last field clear. */}
      <div
        className={[
          "flex-1 min-h-0 overflow-y-auto pb-24 w-full scroll-pb-24",
          overlay
            ? ""
            : "md:max-w-[620px] md:mx-auto md:my-8 md:rounded-2xl md:border md:border-black/[0.07] md:shadow-[0_1px_2px_rgba(26,26,46,0.04)] md:overflow-hidden",
        ].join(" ")}
      >

        {locked && <JourneyPaywall onDismiss={dismiss} />}
        <div className={locked ? "hidden" : undefined}>

        {/* No cover step (3 Oct 2026, Brennan): one is fetched for the destination
            automatically, and it can be changed in the journey's settings. */}
        {/* One box of rows, each named by its icon: Settings' own look (23 Dec 2026). No overflow-hidden:
            the destination's suggestions hang over the edge. */}
        <div className={`mx-5 mt-4 ${BOXED_ROWS}`}>

          {/* Name */}
          <div className="flex items-center px-4 min-h-[52px] py-2">
            <SettingsGlyph name="pen" />
            <input
              type="text"
              value={tripName}
              onChange={(e) => { setTripName(e.target.value); setTripNameDirty(true); }}
              placeholder="Journey name"
              aria-label="Journey name"
              className="flex-1 min-w-0 text-[15px] text-[#1A1A2E] bg-transparent outline-none placeholder:text-[rgba(26,26,46,0.5)]"
            />
          </div>

          {/* Destination */}
          <div ref={destRowRef} data-testid="dest-row" className="flex items-center px-4 min-h-[52px] py-2 relative">
            <SettingsGlyph name="pin" />
            {practiceDestinations ? <select aria-label="Practice destination" value={destination?.name ?? ''} onChange={e => {
              const picked = practiceDestinations.find(p => p.name === e.target.value);
              if (picked) { setDestInput(picked.name); setDestination({ ...picked, placeId: '' }); setCoverUrl(null); }
            }} className="flex-1 min-w-0 text-[15px] text-[#1A1A2E] bg-transparent outline-none">
              {practiceDestinations.map(p => <option key={p.name} value={p.name}>{p.name}</option>)}
            </select> : <input

              type="text"
              value={destInput}
              onChange={(e) => {
                setDestInput(e.target.value);
                if (destination && e.target.value !== destination.name) {
                  setDestination(null);
                  setCoverUrl(null);
                  setCoverError(false);
                }
              }}
              onFocus={() => { if (suggestions.length > 0) setShowSuggestions(true); }}
              // Typing "Lisbon" and moving on without tapping the suggestion
              // left "Plan this journey" grey with no reason given. Leaving the
              // field (or pressing Enter) now takes the top suggestion, which
              // is what the person meant nearly every time.
              onBlur={() => { if (!destination && !loadingDetails && suggestions[0]) void handleSelectSuggestion(suggestions[0]); }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !destination && suggestions[0]) {
                  e.preventDefault();
                  void handleSelectSuggestion(suggestions[0]);
                }
              }}
              placeholder="City, Country"
              aria-label="Destination"
              autoComplete="off"
              className="flex-1 min-w-0 text-[15px] text-[#1A1A2E] bg-transparent outline-none placeholder:text-[rgba(26,26,46,0.5)]"
            />}
            <div className="ml-2 flex-shrink-0 w-4 flex items-center justify-center">
              {loadingDetails && (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#9CA3AF" strokeWidth="2" strokeLinecap="round" className="animate-spin">
                  <path d="M21 12a9 9 0 1 1-6.219-8.56" />
                </svg>
              )}
              {destination && !loadingDetails && (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#0D9488" strokeWidth="2.5" strokeLinecap="round">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              )}
            </div>
            {/* Suggestions dropdown */}
            {showSuggestions && suggestions.length > 0 && (
              <>
                <div className="fixed inset-0 z-10" onPointerDown={() => setShowSuggestions(false)} />
                <div
                  data-testid="dest-suggestions"
                  data-side={destPlace?.side ?? "below"}
                  className={destPlace
                    ? "fixed z-20 bg-white rounded-xl shadow-sheet border border-gray-100 overflow-y-auto overscroll-contain"
                    : "absolute left-0 right-0 top-full mt-1 z-20 bg-white rounded-xl shadow-sheet border border-gray-100 overflow-hidden"}
                  style={destPlace ? {
                    left: destPlace.left, width: destPlace.width, top: destPlace.y, maxHeight: destPlace.maxHeight,
                    transform: destPlace.side === "above" ? "translateY(-100%)" : undefined,
                  } : undefined}
                >
                  {suggestions.map((s) => (
                    <button
                      key={s.place_id}
                      onPointerDown={(e) => e.preventDefault()}
                      onClick={() => handleSelectSuggestion(s)}
                      className="w-full text-left px-4 py-3 hover:bg-gray-50 transition-colors border-b border-gray-50 last:border-0"
                    >
                      <p className="text-[13px] font-semibold text-gray-900 leading-tight">
                        {s.structured_formatting?.main_text ?? s.description.split(",")[0]}
                      </p>
                      {s.structured_formatting?.secondary_text && (
                        <p className="text-[11px] text-gray-400 mt-0.5">{s.structured_formatting.secondary_text}</p>
                      )}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>

          {/* Dates */}
          <button
            onClick={openDatePicker}
            aria-label={`Dates: ${dateRangeDisplay}`}
            className="w-full flex items-center px-4 min-h-[52px] py-2 text-left"
          >
            <SettingsGlyph name="calendar" />
            <span className={`flex-1 text-[15px] ${startDate ? "text-[#1A1A2E]" : "text-[rgba(26,26,46,0.5)]"}`}>
              {dateRangeDisplay}
            </span>
            {nightCount !== null && (
              <span className="text-[15px] flex-shrink-0" style={{ color: "rgba(26,26,46,0.5)" }}>
                {nightCount} night{nightCount !== 1 ? "s" : ""}
              </span>
            )}
            <span aria-hidden="true" className="text-[14px] flex-shrink-0 ml-2" style={{ color: "rgba(26,26,46,0.5)" }}>›</span>
          </button>

          {extra.map((c, k) => (
            <ExtraCity
              key={k}
              index={k}
              start={cityStart(k)}
              value={c}
              onPlace={(p) => setExtra((prev) => prev.map((x, i) => (i === k ? { ...x, name: p?.name ?? x.name, lat: p?.lat ?? null, lng: p?.lng ?? null } : x)))}
              onDates={() => openCityPicker(k)}
              onRemove={() => setExtra((prev) => prev.filter((_, i) => i !== k))}
            />
          ))}
          {canAddCity && (
            <button
              type="button"
              onClick={() => setExtra((prev) => [...prev, { name: "", lat: null, lng: null, end: "" }])}
              className="w-full flex items-center px-4 min-h-[52px] py-2 text-left text-[15px]"
              style={{ color: "#B0541F" }}
            >
              <span className="w-6 mr-3.5 flex-shrink-0" />+ Add a city
            </button>
          )}

          <PartyPicker party={party} onChange={(p) => { partyTouched.current = true; setParty(p); }} />

          {/* Cruise — the ship is the stay: the Budget prices a fare, and
              Where to stay goes away. */}
          <button
            type="button"
            onClick={() => setCruiseTap(!cruise)}
            aria-pressed={cruise}
            aria-label="Cruise"
            className="w-full flex items-center px-4 min-h-[52px] py-2 text-left"
          >
            <SettingsGlyph name="ship" />
            <span className="flex-1 min-w-0 text-[15px] text-[#1A1A2E]">Cruise</span>
            <span className={`relative w-9 h-5 rounded-full transition-colors flex-shrink-0 ${cruise ? "bg-activity" : "bg-gray-200"}`}>
              <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all ${cruise ? "left-[18px]" : "left-0.5"}`} />
            </span>
          </button>

          {/* Invite — the share link only exists once the journey does, so
              the emails are taken here and sent right after Create. */}
          <div className="flex items-center px-4 min-h-[52px] py-2">
            <SettingsGlyph name="mail" />
            <input
              value={inviteEmails}
              onChange={(e) => setInviteEmails(e.target.value)}
              inputMode="email"
              autoComplete="off"
              placeholder="Emails, separated by commas"
              aria-label="Invite people by email"
              className="flex-1 min-w-0 bg-transparent outline-none text-[15px] text-[#1A1A2E] placeholder:text-[rgba(26,26,46,0.5)]"
            />
          </div>

        </div>

        {saveError && (
          <div className="mx-5 mt-3 px-3 py-2.5 bg-red-50 border border-red-100 rounded-xl">
            <p className="text-[13px] text-red-600 font-medium">{saveError}</p>
          </div>
        )}

        {/* Create buttons (19 Dec 2026, Brennan): Roam plans the days, or you do.
            From a share the place goes straight onto the journey, so one button. */}
        <div className={`px-5 mt-6 ${overlay ? "" : "md:mb-6"}`}>
          {seed?.then ? (
            <button
              onClick={() => void handleCreate(false)}
              disabled={!isValid || !!saving}
              className="w-full py-3 bg-[#1A1A2E] text-white text-[14px] font-semibold rounded-full disabled:opacity-40 active:scale-[0.99] transition-all"
            >
              {saving ? "Creating journey…" : "Plan this journey"}
            </button>
          ) : (
            <>
              <button
                onClick={() => void handleCreate(true)}
                disabled={!isValid || !!saving}
                className="w-full py-3 bg-[#1A1A2E] text-white text-[14px] font-semibold rounded-full disabled:opacity-40 active:scale-[0.99] transition-all"
              >
                {saving === "plan" ? "Creating journey…" : "Plan it for me"}
              </button>
              <button
                onClick={() => void handleCreate(false)}
                disabled={!isValid || !!saving}
                className="w-full mt-2.5 py-3 bg-white text-[#1A1A2E] text-[14px] font-semibold rounded-full border border-[rgba(26,26,46,0.2)] disabled:opacity-40 active:scale-[0.99] transition-all"
              >
                {saving === "self" ? "Creating journey…" : "I\u2019ll plan it myself"}
              </button>
            </>
          )}
        </div>

        </div>
      </div>

      {/* Date range picker sheet */}
      {showDatePicker && (
        <div {...NESTED_SHEET_ATTR}>
          <div
            className="fixed inset-0 bg-black/40 z-[90]"
            onClick={() => setShowDatePicker(false)}
          />
          <div
            className="fixed bottom-0 left-0 right-0 bg-white rounded-t-2xl z-[90] max-w-mobile mx-auto flex flex-col"
            style={{ maxHeight: "90%" }}
          >
            {/* Drag handle */}
            <div className="flex justify-center pt-3 pb-1 flex-shrink-0">
              <div className="w-9 h-1 bg-gray-200 rounded-full" />
            </div>

            {/* Sheet title */}
            <p className="text-center font-display italic text-base text-gray-900 pb-3 flex-shrink-0">
              {cityPick !== null ? `Dates in ${(extra[cityPick]?.name ?? "").split(",")[0]}` : "Select dates"}
            </p>
            {/* The cities before this one, shaded on the calendar. */}
            {cityPick !== null && (
              <p className="text-center text-[11px] pb-2 -mt-1 flex-shrink-0" style={{ color: "rgba(26,26,46,0.6)" }} data-testid="city-key">
                <span aria-hidden className="inline-block w-2.5 h-2.5 rounded-sm align-[-1px] mr-1.5" style={{ background: "rgba(13,148,136,0.18)" }} />
                {[destination?.name ?? "", ...extra.slice(0, cityPick).map((c) => c.name)].map((n) => n.split(",")[0]).join(" · ")}
              </p>
            )}

            <div className="flex-1 min-h-0 overflow-y-auto px-4 pb-2">
              {/* Quick windows — every school break, long weekend and saved
                  ideal window in the rolling year with no journey on it. */}
              {quickWindows.length > 0 && cityPick === null && (
                <div className="relative mb-3">
                  <div
                    ref={chipScrollerRef}
                    onWheel={handleChipWheel}
                    className="flex gap-1.5 overflow-x-auto scrollbar-none pr-6"
                  >
                    {quickWindows.map((w) => {
                      const wStart = isoOf(w.start);
                      const wEnd   = isoOf(w.end);
                      const active = pickStart === wStart && pickEnd === wEnd;
                      // Month prefix so a row of "PA day" chips is tellable apart
                      const mon = w.start.toLocaleDateString("en-US", { month: "short" });
                      return (
                        <button
                          key={w.key}
                          onClick={() => handleQuickWindow(w)}
                          title={`${fmtRange(wStart, wEnd)} · ${w.days} days`}
                          className={`flex-shrink-0 text-[11px] font-semibold rounded-full px-2.5 py-1.5 border whitespace-nowrap transition-colors ${
                            active
                              ? "bg-[#1A1A2E] text-[#F5F4F1] border-[#1A1A2E]"
                              : "bg-[#EDECE8] text-[#1A1A2E] border-black/10"
                          }`}
                        >
                          <span className={active ? "opacity-60" : "opacity-40"}>{mon}</span>
                          {" "}{w.name}
                        </button>
                      );
                    })}
                  </div>
                  {/* Right-edge fade — signals there are more windows to scroll */}
                  <div
                    className="absolute right-0 top-0 bottom-0 w-6 pointer-events-none"
                    style={{ background: "linear-gradient(to left, #fff, transparent)" }}
                  />
                  {/* A mouse can't swipe a strip: arrows do on desktop what a
                      thumb does on a phone. Hidden on touch, where they'd just
                      cover chips. */}
                  <button
                    type="button"
                    onClick={() => nudgeChips(-1)}
                    aria-label="Earlier windows"
                    className="hidden md:flex absolute left-0 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-white border border-black/10 shadow-sm items-center justify-center text-[#1A1A2E]"
                  >
                    ‹
                  </button>
                  <button
                    type="button"
                    onClick={() => nudgeChips(1)}
                    aria-label="Later windows"
                    className="hidden md:flex absolute right-0 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-white border border-black/10 shadow-sm items-center justify-center text-[#1A1A2E]"
                  >
                    ›
                  </button>
                </div>
              )}

              {/* Year row — three taps' reach instead of twelve "next month" */}
              <div className="flex gap-1 mb-2">
                {yearOptions.map((y) => (
                  <button
                    key={y}
                    onClick={() => setCalYear(y)}
                    aria-pressed={y === calYear}
                    className={`text-[10px] font-semibold rounded-md px-2.5 py-1 transition-colors ${
                      y === calYear
                        ? "bg-[#1A1A2E] text-[#F5F4F1]"
                        : "bg-[#1A1A2E]/[0.05] text-[rgba(26,26,46,0.5)]"
                    }`}
                  >
                    {y}
                  </button>
                ))}
              </div>

              {/* Month navigation */}
              <div className="flex items-center justify-between mb-4">
                <button
                  onClick={monthSlide.prev}
                  className="w-8 h-8 flex items-center justify-center text-gray-400 hover:text-gray-700 transition-colors"
                  aria-label="Previous month"
                >
                  ‹
                </button>
                <span className="text-[14px] font-semibold text-gray-800">
                  {MONTHS[calMonth]} {calYear}
                </span>
                <button
                  onClick={monthSlide.next}
                  className="w-8 h-8 flex items-center justify-center text-gray-400 hover:text-gray-700 transition-colors"
                  aria-label="Next month"
                >
                  ›
                </button>
              </div>

              {/* Day-of-week headers */}
              <div className="grid grid-cols-7 mb-1">
                {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
                  <div
                    key={i}
                    className="h-7 flex items-center justify-center text-[9px] text-gray-400 uppercase"
                  >
                    {d}
                  </div>
                ))}
              </div>

              {/* Calendar grid */}
              <div ref={monthSlide.box} className="overflow-hidden">
              <div className="grid grid-cols-7" data-testid="month-grid" style={monthSlide.style} {...monthSlide.handlers}>
                {calCells.map((dateStr, i) => {
                  if (!dateStr) return <div key={`e-${i}`} className="h-9" />;
                  const dayNum = parseInt(dateStr.split("-")[2]);
                  const isStartSel = dateStr === pickStart;
                  const isEndSel   = dateStr === pickEnd;
                  const isSelected = isStartSel || isEndSel;
                  const inRange    = !!(pickStart && pickEnd && dateStr > pickStart && dateStr < pickEnd);
                  // A new journey can't start on a day already gone: those
                  // days show but don't take a tap, and today wears a ring.
                  // A later city: days before it are the cities already chosen, shaded, and take no tap.
                  const isEarlier = cityPick !== null && !!pickStart && dateStr >= startDate && dateStr < pickStart;
                  const isPast  = dateStr < todayStr || (cityPick !== null && !!pickStart && dateStr < pickStart);
                  const isToday = dateStr === todayStr;
                  return (
                    <div
                      key={dateStr}
                      className={`relative h-9 flex items-center justify-center ${inRange ? "bg-[#1A1A2E]/10" : ""}`}
                      style={isEarlier ? { background: "rgba(13,148,136,0.18)" } : undefined}
                    >
                      <button
                        onClick={() => handleDayClick(dateStr)}
                        disabled={isPast}
                        aria-disabled={isPast}
                        className={`w-8 h-8 flex items-center justify-center text-[13px] transition-colors rounded-md ${
                          isSelected
                            ? "bg-[#1A1A2E] text-white"
                            : isPast
                              ? "text-gray-300 cursor-default"
                              : "text-gray-800 hover:bg-gray-100"
                        }`}
                        style={isToday && !isSelected ? { boxShadow: "inset 0 0 0 1.5px #B0541F", color: "#B0541F" } : undefined}
                      >
                        {dayNum}
                      </button>
                    </div>
                  );
                })}
              </div>
              </div>

              {/* Verdict — is this range any good? */}
              {verdict && cityPick === null && (
                <div
                  className="mt-3 rounded-lg px-2.5 py-2 text-[11px] leading-[1.5]"
                  style={{
                    background: VERDICT_STYLE[verdict.tone].bg,
                    color:      VERDICT_STYLE[verdict.tone].fg,
                  }}
                >
                  {verdict.text}
                </div>
              )}
            </div>

            {/* Footer — summary + Done */}
            <div className="flex-shrink-0 flex items-center justify-between px-5 py-4 border-t border-gray-50">
              <p className="font-display italic text-[12px] text-gray-400 flex-1 pr-3">
                {calSummary}
              </p>
              <button
                onClick={handleDateDone}
                disabled={!pickStart || !pickEnd}
                className="bg-[#1A1A2E] text-white text-xs font-semibold rounded-full px-5 py-2 disabled:opacity-40 active:scale-95 transition-all"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
