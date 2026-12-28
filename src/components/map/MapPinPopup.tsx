"use client";

import { useState, useCallback, useEffect, useRef, type ReactNode } from "react";
import { thumbSrc } from "@/lib/places/photoWarm";
import { SUB_TYPE_LABEL } from "@/lib/subTypeLabel";
import { TypeSheet } from "@/components/cards/TypeSheet";
import { dayChip, spansMonths } from "@/lib/dayChip";
import { BookmarkSimple, CalendarBlank, CaretRight, Heart, PencilSimple } from "@phosphor-icons/react";
import Link from "next/link";
import type { Card, CardType, Day } from "@/types/database";
import { createClient } from "@/lib/supabase/client";
import { queuedDelete } from "@/lib/offline/queuedWrite";
import { useToast } from "@/components/ui/Toast";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { scheduleCardOnDay, unscheduleCard } from "@/lib/scheduleCard";
import { dayForCard, onlyOnLine } from "@/lib/plan/eventDays";
import { PIN_COLORS, getMaterialIconHTML } from "@/lib/mapPins";
import { readRecommendedBy, recommendedLink, syncRecommendedBy } from "@/lib/recommendedBy";
import PlacePhotoGallery from "@/components/cards/PlacePhotoGallery";
import { renderEmphasis } from "@/components/cards/detail/FieldRow";
import { noteLead } from "@/lib/noteLead";
import { createPortal } from "react-dom";
import { NavigationSheet } from "@/components/ui/NavigationSheet";
import { directionsUrl, googleDirectionsUrl, readDirectionsApp } from "@/lib/directions";
import { sortOptionLists } from "@/lib/sortOptions";
import { NewJourneyLink } from "@/components/overlays/AppOverlays";
import type { NewJourneySeed } from "@/lib/newJourneySeed";
import { googleReviewCount, googleSummary, googleTypeLabel, reviewCountLabel } from "@/lib/world/googleFacts";

/** The world map's wishlist pin (9 Dec 2026): the trip card, plus Google's kind, description and
 *  review count, "Plan a journey" there, and Remove takes it off the wishlist. No day, no note editing. */
export interface WishlistMode {
  planSeed: NewJourneySeed;
  onRemove: () => void;
  /** Wikipedia's first sentence, shown when Google has no description (a city, a region). */
  about?: string | null;
  /** The computer's Remove words; a past place says "Remove from map". */
  removeLabel?: string;
  /** A past place: "Visited 2014", or "Add year" to set it (his ask, 9 Dec 2026). */
  visited?: { year: number | null; onSetYear: (year: number) => void };
  /** Wishlist or Been, switched on the card (his ask, 9 Dec 2026: search only ever saved to the wishlist). */
  kind?: { value: "wish" | "been"; onChange: (k: "wish" | "been") => void };
}

/**
 * "https://vt.tiktok.com/ZSVWDnuF8/" → "TikTok".
 *
 * The domain is the part you recognise; the subdomain and the path are noise on
 * a chip this size. Named sites get their own capitalisation because "Tiktok"
 * and "Youtube" look like typos.
 */
function sourceLabel(url: string): string {
  const KNOWN: Record<string, string> = {
    tiktok: "TikTok",
    instagram: "Instagram",
    youtube: "YouTube",
    reddit: "Reddit",
    lonelyplanet: "Lonely Planet",
    tripadvisor: "Tripadvisor",
    airbnb: "Airbnb",
  };
  try {
    const host = new URL(url).hostname.replace(/^www\./, "");
    const parts = host.split(".").filter(Boolean);
    const name = parts.length > 1 ? parts[parts.length - 2] : parts[0];
    if (!name) return "Source";
    return KNOWN[name] ?? name.charAt(0).toUpperCase() + name.slice(1);
  } catch {
    // A stored value that isn't a URL still deserves a working chip.
    return "Source";
  }
}

// ── Constants ────────────────────────────────────────────────
// One table for the names (lib/subTypeLabel): this copy said "Self-Directed"
// and "Guided" where every other screen said Explore and Tour (27 Sep 2026).

const SUB_TYPE_OPTIONS: Record<CardType, { label: string; value: string }[]> = sortOptionLists({
  activity:  [
    { label: "Tour",          value: "guided"        },
    { label: "Race",          value: "challenge"     },
    { label: "Explore",       value: "self_directed"  },
    { label: "Wellness",      value: "wellness"       },
    { label: "Event",         value: "event"          },
    { label: "Beach",         value: "beach"          },
    { label: "Camp",          value: "camp"           },
    { label: "Shopping",      value: "shopping"       },
    { label: "Museum",        value: "museum"         },
    { label: "Hike",          value: "hike"           },
    { label: "Park",          value: "park"           },
    { label: "Zoo",           value: "zoo"            },
    { label: "Theme park",    value: "theme_park"     },
  ],
  food:      [
    { label: "Restaurant", value: "restaurant" },
    { label: "Coffee",     value: "coffee"     },
    { label: "Dessert",    value: "dessert"    },
    { label: "Bar",        value: "bar"        },
    { label: "Bakery",     value: "bakery"     },
    { label: "Market",     value: "market"     },
  ],
  logistics: [
    { label: "Hotel",   value: "hotel"          },
    { label: "Arrival",   value: "flight_arrival"   },
    { label: "Departure", value: "flight_departure" },
    { label: "Transit", value: "transit"        },
    { label: "Port",    value: "port"           },
    { label: "Grocery", value: "grocery"        },
    { label: "Pet care", value: "pet_care"      },
    { label: "Clinic",     value: "medical"    },
    { label: "Hospital",   value: "hospital"   },
    { label: "Pharmacy",   value: "pharmacy"   },
    { label: "Car rental", value: "car_rental" },
  ],
});

const POPUP_W = 300;
/** The opened card on a phone held sideways: the photo's width beside the words, and the card's height. */
const BESIDE_W = 190;
const BESIDE_H = 212;
const PIN_R   = 14;
const ARROW_H = 8;
const GAP     = 4;

// ── The rating: one star and the number (6 Oct 2026, designer audit — five
// stars beside "4.7" said it twice). The card sheet's star.
function OneStar() {
  return (
    <svg aria-hidden width="12" height="12" viewBox="0 0 24 24" fill="#B45309" stroke="none" data-testid="rating-star">
      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
    </svg>
  );
}

// ── Inline type/sub-type editor ──────────────────────────────
function TypeEditor({
  card,
  onSaved,
  onCancel,
}: {
  card: Card;
  onSaved: (updated: Card) => void;
  onCancel: () => void;
}) {
  const supabase = createClient();

  const [saving, setSaving] = useState(false);

  // Commit on selection. Category lives on the PLACE, so this is one update
  // and the popup restyles through onSaved; the card's details are untouched.
  const commit = useCallback(async (t: CardType, st: string) => {
    if (saving || !card.place_id) return;
    setSaving(true);
    const { error } = await supabase
      .from("places")
      .update({ type: t, sub_type: st })
      .eq("id", card.place_id);
    setSaving(false);
    if (!error && card.place) {
      onSaved({ ...card, place: { ...card.place, type: t, sub_type: st } });
    }
  }, [saving, card, supabase, onSaved]);

  // The same type sheet as the card (19 Nov 2026, his ask: the map had its own older pills).
  return (
    <TypeSheet
      currentType={card.place!.type}
      currentSubType={card.place!.sub_type ?? null}
      options={SUB_TYPE_OPTIONS}
      onSelect={(t, st) => { void commit(t as CardType, st).then(onCancel); }}
      onClose={onCancel}
    />
  );
}

// ── Tap-to-edit detail (notes, recommended by) ───────────────
// One field, one write. Both "who told you about this" and "what you wanted
// to remember" used to be reachable only from the card sheet or, for the
// recommender, buried inside the type editor behind a pencil labelled "Edit
// type". On the map you're looking at the pin, so the pin is where you edit.
// Each save merges a single key into `details` and hands the card back up so
// the pin restyles (recommended pins draw differently) without a reload.
function DetailsField({
  card,
  fieldKey,
  value,
  render,
  emptyLabel,
  placeholder,
  multiline,
  accent,
  onSaved,
  startEditing,
}: {
  card: Card;
  fieldKey: "notes" | "recommended_by";
  value: string | null;
  render: (v: string) => ReactNode;
  emptyLabel: string;
  placeholder: string;
  multiline?: boolean;
  accent: string;
  onSaved?: (updated: Card) => void;
  /** Open in the editor at once (the phone's pencil disc). */
  startEditing?: boolean;
}) {
  const supabase = createClient();
  const [editing, setEditing] = useState(!!startEditing);
  const [draft, setDraft]     = useState(value ?? "");
  const [saving, setSaving]   = useState(false);
  const [failed, setFailed]   = useState(false);

  const open = () => { setDraft(value ?? ""); setFailed(false); setEditing(true); };

  const save = useCallback(async () => {
    if (saving) return;
    setSaving(true);
    const prev = (card.details as Record<string, unknown> | null) ?? {};
    const next = { ...prev };
    const trimmed = draft.trim();
    if (trimmed) next[fieldKey] = trimmed;
    else delete next[fieldKey];
    const { error } = await supabase.from("cards").update({ details: next }).eq("id", card.id);
    setSaving(false);
    if (error) {
      console.error(`[Roam] Saving ${fieldKey} failed:`, error.message);
      setFailed(true);
      return;
    }
    // The place's other card on this journey holds the same name (lib/recommendedBy).
    if (fieldKey === "recommended_by") void syncRecommendedBy(supabase, card, trimmed);
    onSaved?.({ ...card, details: next });
    setEditing(false);
  }, [saving, draft, fieldKey, card, supabase, onSaved]);

  if (editing) {
    const shared = "w-full px-2 py-1 text-[11px] text-gray-700 bg-white border border-gray-200 rounded-lg placeholder-gray-400 focus:outline-none focus:border-gray-300 transition-colors";
    return (
      <div className="mt-1.5 mb-1">
        {multiline ? (
          <textarea
            autoFocus
            rows={4}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={placeholder}
            className={`${shared} resize-none leading-snug`}
          />
        ) : (
          <input
            autoFocus
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") save(); if (e.key === "Escape") setEditing(false); }}
            placeholder={placeholder}
            className={shared}
          />
        )}
        {failed && <p className="text-[11px] text-red-600 mt-1">Couldn&apos;t save — try again.</p>}
        <div className="flex gap-2 mt-1.5">
          <button
            onClick={save}
            disabled={saving}
            className="flex-1 py-1 rounded-lg text-[11px] font-semibold text-white transition-colors disabled:opacity-60"
            style={{ background: accent }}
          >
            {saving ? "Saving…" : "Save"}
          </button>
          <button
            onClick={() => setEditing(false)}
            className="px-3 py-1 rounded-lg text-[11px] font-medium text-gray-500 bg-white border border-gray-200 hover:bg-gray-50 transition-colors"
          >
            Cancel
          </button>
        </div>
      </div>
    );
  }

  // Read-only viewers (shared journeys) see the value and no affordance.
  if (!onSaved) return value ? <>{render(value)}</> : null;

  return value ? (
    <button onClick={open} className="block w-full text-left group" aria-label={`Edit ${fieldKey === "notes" ? "note" : "recommender"}`}>
      {render(value)}
      <span className="sr-only">Tap to edit</span>
    </button>
  ) : (
    <button
      onClick={open}
      className="mt-1 text-[11px] text-gray-400 hover:text-gray-600 transition-colors underline underline-offset-2 decoration-[rgba(26,26,46,0.25)]"
    >
      {emptyLabel}
    </button>
  );
}

// ── Shared card body ─────────────────────────────────────────
function CardBody({
  card,
  onClose,
  onCardUpdate,
  onCardDelete,
  onCardCreated,
  onPickMore,
  onPutOnDay,
  days,
  tripId,
  wishlist,
  small,
  onOpened,
}: {
  card: Card;
  onClose: () => void;
  onCardUpdate?: (updated: Card) => void;
  /** `takenOff` when a scheduled card came off its day (the place stays saved; `savedId` is the saved card made for it, if one was). */
  onCardDelete?: (cardId: string, takenOff?: { savedId: string | null }) => void;
  onCardCreated?: (created: Card) => void;
  /** The discoverable door into picking several pins (phone, 25 Sep 2026). */
  onPickMore?: () => void;
  /** The host puts this pin on the day, timed, with Undo (7 Oct 2026). */
  onPutOnDay?: (day: Day) => Promise<void> | void;
  days?: Day[];
  tripId?: string;
  wishlist?: WishlistMode;
  small?: boolean;
  /** The photo is up (or away again): the host gives a sideways card the room for it. */
  onOpened?: (open: boolean) => void;
}) {
  const { toast } = useToast();
  const supabase         = createClient();
  const place            = card.place!;
  const details          = card.details as Record<string, unknown> | null;

  // "We loved this" lives on the PLACE, so every card pointing at it inherits
  // the mark. Optimistic; the card reverts if the write is refused. Setting it
  // was previously only possible from the card sheet, which made the map — the
  // screen you're actually on when you remember loving somewhere — a dead end.
  const lovedBusy = useRef(false);
  const toggleLoved = useCallback(async () => {
    if (!card.place_id || !onCardUpdate || lovedBusy.current) return;
    lovedBusy.current = true;
    try {
    const next = !place.loved;
    const lovedAt = next ? new Date().toISOString() : null;
    onCardUpdate({ ...card, place: { ...place, loved: next, loved_at: lovedAt } });
    const { error } = await supabase
      .from("places")
      .update({ loved: next, loved_at: lovedAt })
      .eq("id", card.place_id);
    if (error) {
      toast({ message: "Couldn't save that. Try again." });
      onCardUpdate({ ...card, place });
    }
    } finally {
      lovedBusy.current = false;
    }
  }, [card, place, onCardUpdate, supabase, toast]);
  // Prefer the embedded place (world facts); fall back to card.details for
  // cards saved before the place row carried these fields (transitional).
  const phone            = place?.phone ?? (details?.phone as string | undefined) ?? undefined;
  const rating           = place.rating ?? undefined;
  const website          = place?.website ?? (details?.website as string | undefined) ?? undefined;
  const recommendedBy    = readRecommendedBy(details);
  const notesRaw         = details?.notes;
  const notes            = typeof notesRaw === "string" && notesRaw.trim() ? notesRaw.trim() : null;
  const google           = wishlist ? ((place as { details?: unknown }).details as Record<string, unknown> | null) : null;
  const googleText       = googleSummary(google);
  const summary          = googleText ?? wishlist?.about ?? null;
  const reviewCount      = googleReviewCount(google);
  const subTypeLabel     = wishlist ? googleTypeLabel(google) : place.sub_type ? (SUB_TYPE_LABEL[place.sub_type] ?? place.sub_type) : null;

  const [isEditing, setIsEditing]               = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showItineraryMsg, setShowItineraryMsg]   = useState(false);
  const [isDeleting, setIsDeleting]               = useState(false);
  const [deleteError, setDeleteError]             = useState<string | null>(null);
  const [showDayList, setShowDayList]             = useState(false);
  // The note and the recommender fold to one line (Brennan, 24 Sep 2026:
  // "the comments need to be collapsed so that the card itself isn't super big").
  const [notesOpen, setNotesOpen]                 = useState(false);
  // The photos fold too: a 64px tile beside the name opens the swipeable
  // gallery above the card (Brennan, 24 Sep 2026: "the overall card itself
  // just needs to be smaller").
  const [photosOpen, setPhotosOpen]               = useState(false);
  // Desktop keeps the big swipeable photo at the top (Brennan, 24 Sep 2026:
  // "the desktop you can leave the big picture at the top to scroll
  // through"); the phone folds it behind the 44px tile.
  const [desktop, setDesktop]                     = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const apply = () => setDesktop(mq.matches && !small);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [small]);
  const hero = desktop || photosOpen;
  // The phone has no "Add a note" line on the face; a pencil disc on the
  // action row opens the note straight into the editor.
  const [noteAuto, setNoteAuto]                   = useState(false);
  const source = card.source_url && card.source_url !== website ? card.source_url : null;
  // The page that made you want to go (16 Nov 2026): it opens from the one
  // Recommended-by line, "Open ↗"; a Google Maps link doesn't count.
  const recLink = recommendedLink(source);
  // "more" opens the note and, on the phone, the photo; "less" folds both (16 Nov 2026).
  const openMore = () => { setNotesOpen(true); if (!desktop) { setPhotosOpen(true); onOpened?.(true); } };
  // A phone held sideways: too short for the photo above the words, so it sits beside them.
  const beside = !!small && photosOpen;
  // "👍 Recommended by TikTok ↗" as ONE line (16 Nov 2026: "shouldn't the recommended
  // by TikTok and open TikTok be consolidated?"): with a page, the whole line opens it.
  const recLine = (recommendedBy || recLink) ? (() => {
    const inner = (
      <>
        <span aria-hidden="true" className="material-symbols-outlined" style={{ fontSize: 15, color: "rgba(26,26,46,0.5)" }}>thumb_up</span>
        {recommendedBy ? (
          <>
            <span className="font-medium text-gray-800">Recommended by</span>
            <span className="text-gray-500 truncate">{recommendedBy}</span>
          </>
        ) : <span className="text-gray-500 truncate">Where you saw it</span>}
        {recLink && <span aria-hidden="true" className="flex-shrink-0 text-gray-400">↗</span>}
      </>
    );
    const cls = "relative flex items-center gap-1.5 mt-2 pt-2 min-h-[32px] text-[12px] leading-snug whitespace-nowrap";
    const style = { borderTop: "1px solid rgba(26,26,46,0.06)" };
    return recLink ? (
      <a href={recLink.url} target="_blank" rel="noopener noreferrer" data-testid="pin-rec-line" aria-label={`${recommendedBy ? `Recommended by ${recommendedBy}` : "Where you saw it"}: open ${sourceLabel(recLink.url)}`} className={cls} style={style}>{inner}</a>
    ) : (
      <p data-testid="pin-rec-line" className={cls} style={style}>{inner}</p>
    );
  })() : null;
  // "Remove" beside "more" / "Less" on the phone (16 Nov 2026): it must stay one tap
  // away (a map tap can add a place by accident) but no longer costs its own row.
  const canRemove = !desktop && (!!onCardDelete || !!wishlist) && !showDeleteConfirm && !showItineraryMsg && !showDayList;
  const removeLink = canRemove ? (
    <button type="button" onClick={handleTrashClick} data-testid="pin-remove"
      className="relative underline underline-offset-2 decoration-[rgba(26,26,46,0.25)] hover:text-gray-600 text-[11.5px] text-gray-400">
      {/* On the world map's card it sits under the ✕: its target grows down, not up into that one's. */}
      <span aria-hidden="true" className={`absolute ${wishlist?.kind ? "-inset-x-3 -top-1 -bottom-3" : "-inset-3"}`} />Remove
    </button>
  ) : null;
  // Wishlist | Been, both in view with the one it is on lit, so moving a place back is the same tap
  // (9 Dec 2026; links that only named the other side lost that for a day, 22 Dec: "it's hard to go
  // back"). On a phone it starts the card's one line, the discs end it, and Remove waits beside Less.
  const kindSwitch = wishlist?.kind ? <KindSwitch kind={wishlist.kind} /> : null;
  const closeMore = () => { setNotesOpen(false); setNoteAuto(false); if (!desktop) { setPhotosOpen(false); onOpened?.(false); } };
  const [scheduling, setScheduling]               = useState(false);
  // Directions (6 Oct 2026, taps audit): the same as the card sheet's address
  // (lib/directions). A remembered app opens straight on the route; none
  // remembered opens the chooser with "Remember my choice". It was a Google
  // place search, two more taps to a route.
  const [navOpen, setNavOpen]                     = useState(false);
  const navTarget = {
    placeName: place.title,
    placeId: place.google_place_id ?? (details?.place_id as string | undefined) ?? null,
    lat: place.lat ?? null,
    lng: place.lng ?? null,
    address: place.address ?? null,
  };
  const openDirections = () => {
    const app = readDirectionsApp();
    const url = app ? directionsUrl(app, navTarget) : null;
    if (url) window.open(url, "_blank");
    else setNavOpen(true);
  };
  // The doors, small (16 Nov 2026): directions in ink as the trip's main one,
  // then website and call; 34px to the eye, 44 to the finger. On the phone they
  // ride the more / less line, so the kind and the stars keep their full width.
  const doors = !desktop ? (
                <span className="ml-auto flex items-center gap-1 flex-shrink-0" data-testid="pin-doors">
                  {googleDirectionsUrl(navTarget) && !wishlist && (
                    <button type="button" onClick={openDirections} aria-label="Directions" title="Directions"
                      className="relative w-[34px] h-[34px] rounded-full flex items-center justify-center" style={{ background: "#1A1A2E", color: "#fff" }}>
                      <span aria-hidden="true" className="absolute -inset-[5px]" />
                      <span aria-hidden="true" className="material-symbols-outlined" style={{ fontSize: 18, fontVariationSettings: "'FILL' 1" }}>directions</span>
                    </button>
                  )}
                  {wishlist && (
                    <NewJourneyLink seed={wishlist.planSeed} title="Plan a journey" ariaLabel={`Plan a journey to ${place.title}`}
                      className="relative w-[34px] h-[34px] rounded-full flex items-center justify-center" style={{ background: "#1A1A2E" }}>
                      <span aria-hidden="true" className="absolute -inset-[5px]" />
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
                    </NewJourneyLink>
                  )}
                  {website && (
                    <a href={website} target="_blank" rel="noopener noreferrer" aria-label="Website" title="Website"
                      className="relative w-[34px] h-[34px] rounded-full bg-gray-100 flex items-center justify-center" style={{ color: "#1A1A2E" }}>
                      <span aria-hidden="true" className="absolute -inset-[5px]" />
                      <span aria-hidden="true" className="material-symbols-outlined" style={{ fontSize: 17 }}>language</span>
                    </a>
                  )}
                  {phone && (
                    <a href={`tel:${phone}`} aria-label="Call" title={phone}
                      className="relative w-[34px] h-[34px] rounded-full bg-gray-100 flex items-center justify-center" style={{ color: "#1A1A2E" }}>
                      <span aria-hidden="true" className="absolute -inset-[5px]" />
                      <span aria-hidden="true" className="material-symbols-outlined" style={{ fontSize: 17 }}>call</span>
                    </a>
                  )}
                </span>
  ) : null;

  // Door 2: place this pin onto a day as a new in_itinerary card via the shared
  // helper. The interested card behind the pin is untouched.
  const canAddToDay = !!(days && days.length > 0 && tripId && card.place_id);
  // Already on a day (6 Oct 2026, taps audit): the chip says which and opens
  // it, instead of offering "Put on a day" again.
  const onDay = card.status === "in_itinerary" && card.day_id
    ? days?.find((d) => d.id === card.day_id) ?? null
    : null;

  const handleAddToDay = useCallback(async (chosen: Day) => {
    if (!tripId || !card.place_id || scheduling) return;
    // The journey Map hands this to the lasso's own code (7 Oct 2026, taps
    // audit): the pin is timed from the hotel around the day's busy hours, and
    // the toast says "Put on Tue 25 Aug · 3:00 PM" with Undo. Without the
    // prop it goes on untimed, as before.
    if (onPutOnDay) { onClose(); await onPutOnDay(chosen); return; }
    // An event on set days goes to its own day (lib/plan/eventDays).
    const { day, moved, dates } = dayForCard(card, days ?? [], chosen);
    setScheduling(true);
    // Its details go with it, as the week's drop does: an event keeps the date line that holds it to its day.
    const newCard = await scheduleCardOnDay(supabase, {
      tripId, dayId: day.id, placeId: card.place_id, place: card.place, details: card.details,
    });
    setScheduling(false);
    if (newCard) {
      // Hand the scheduled card back so its pin lands on the map now, in the
      // filled "scheduled" styling — not on the next page load.
      onCardCreated?.(newCard);
      onClose();
      // The popup closed and the pin changed colour; nothing said which day.
      toast({ message: moved ? onlyOnLine(card.place?.title ?? "It", day.date, dates) : `Put on ${dayChip(day.date, spansMonths((days ?? []).map((d) => d.date)))}` });
    } else {
      toast({ message: "Couldn't put it on that day. Try again." });
    }
  }, [tripId, card, days, scheduling, supabase, onCardCreated, onClose, toast, onPutOnDay]);

  // A scheduled pin used to refuse ("remove it from your day plan first")
  // and offer nothing to do it with. It now offers the action itself.
  function handleTrashClick() {
    if (wishlist) { wishlist.onRemove(); onClose(); return; }
    // The phone asks one plain question for every place (16 Nov 2026, the
    // mock he approved): remove it, and if it is on a day it comes off that day too.
    if (desktop && card.status === "in_itinerary") {
      setShowItineraryMsg(true);
    } else {
      setShowDeleteConfirm(true);
    }
  }

  const handleUnschedule = useCallback(async () => {
    setIsDeleting(true);
    const { ok, created } = await unscheduleCard(supabase, card);
    setIsDeleting(false);
    if (!ok) {
      setDeleteError("Couldn't take it off the day — please try again.");
      setTimeout(() => setDeleteError(null), 3000);
      return;
    }
    if (created) onCardCreated?.(created);
    onCardDelete?.(card.id, { savedId: created?.id ?? null });
    onClose();
  }, [card, onCardCreated, onCardDelete, onClose, supabase]);

  const handleDelete = useCallback(async () => {
    setIsDeleting(true);
    const { error } = await queuedDelete("cards", { id: card.id });
    setIsDeleting(false);
    if (error) {
      setDeleteError("Couldn't remove — please try again.");
      setTimeout(() => setDeleteError(null), 3000);
      return;
    }
    onCardDelete?.(card.id);
    onClose();
  }, [card.id, onCardDelete, onClose, supabase]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      {/* Cover photo — swipeable gallery. Keyed on places.id (a uuid), NOT the
          Google place id: every image goes through the authenticated proxy,
          which resolves the photo reference server-side so no API key ever
          reaches the browser. */}
      {hero && (
        <div data-testid="pin-photo" className={beside ? "flex-none" : undefined} style={beside ? { width: BESIDE_W } : undefined}
          onClick={(e) => { if (!desktop && !(e.target as HTMLElement).closest("button")) closeMore(); }}>
        <PlacePhotoGallery
          key={place.id}
          placeId={place.id}
          hasGooglePhotos={!!place.google_place_id}
          fallbackLat={place.lat}
          fallbackLng={place.lng}
          title={place.title}
          height={beside ? BESIDE_H : 180}
        />
        {/* Pressing the photo makes it small again; this says so to a screen reader. */}
        {!desktop && <button type="button" onClick={closeMore} className="sr-only">Make the photo smaller</button>}
        </div>
      )}

      {/* Close — over the gallery when it is open, a grey disc on the card when
          it is not. It always closes the whole card (Brennan, 12 Nov 2026: it used to fold
          the photos first, which read as the card not closing). */}
      <button
        onClick={onClose}
        className={`absolute top-2 right-2 w-6 h-6 rounded-full flex items-center justify-center transition-colors z-10 ${hero && !beside ? "bg-black/40 hover:bg-black/60" : "bg-gray-100 hover:bg-gray-200"}`}
        style={{ backdropFilter: "blur(8px)" }}
        aria-label="Close"
      >
        {/* A bigger target, the same 24px disc (6 Oct 2026, taps audit): 8px
            out to the card's edge above and right, only 4px toward the heart,
            which ends at the title's pr-6, so the two never overlap. */}
        <span aria-hidden="true" data-testid="pin-close-target" className="absolute -top-2 -right-2 -bottom-2 -left-1" />
        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke={hero && !beside ? "white" : "#1A1A2E"} strokeWidth="2.5" strokeLinecap="round">
          <line x1="18" y1="6" x2="6" y2="18" />
          <line x1="6" y1="6" x2="18" y2="18" />
        </svg>
      </button>

      {/* Remove: once hidden behind "more" (he could not find it, 26 Sep 2026),
          then a bin beside this ✕. On 6 Oct 2026 (designer audit) the bin left
          the corner — a close and a delete side by side, one slip apart — and
          became the quiet "Remove from map" link at the bottom of the card,
          always showing, behind the same confirm. */}

      {/* Content */}
      <div className={`p-2.5 md:p-3 overflow-y-auto flex-1 min-w-0 ${beside ? "flex flex-col" : ""}`}>

        {/* Inline editor */}
        {isEditing && onCardUpdate && (
          <TypeEditor
            card={card}
            onSaved={(updated) => { onCardUpdate(updated); setIsEditing(false); }}
            onCancel={() => setIsEditing(false)}
          />
        )}

        {/* The top row (24 Sep 2026): a 64px photo tile that opens the gallery,
            then the name with the heart at its end, then one line of stars
            and category. The doors sit on the action row below. */}
        <div className="flex items-start gap-2.5">
          {/* One photo, never two (16 Nov 2026): the tile leaves once the big photo is up. */}
          {!desktop && !photosOpen && (
          <button
            type="button"
            onClick={openMore}
            aria-label={photosOpen ? "Hide photos" : "Show photos"}
            className="relative w-11 h-11 rounded-lg overflow-hidden flex-shrink-0 bg-[rgba(26,26,46,0.05)]"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={thumbSrc(place)}
              alt=""
              loading="lazy"
              className="w-full h-full object-cover"
              onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }}
            />
          </button>
          )}
          <div className="flex-1 min-w-0 pr-6">
            <div className="flex items-start gap-1.5 min-w-0">
              {/* Two lines, not cut off at "Colonn…" (6 Oct 2026). */}
              <h2 className="min-w-0 line-clamp-2 break-words text-[15px] font-bold text-gray-900 leading-snug">{place.title}</h2>
  {onCardUpdate && card.place_id && (
              <button
                onClick={toggleLoved}
                aria-pressed={place.loved === true}
                aria-label={place.loved ? "We loved this — tap to unset" : "We loved this"}
                title="We loved this"
                className="relative flex-shrink-0 p-0.5"
              >
                {/* Grows over the title and down, barely toward the ✕ (6 Oct 2026, taps audit). */}
                <span aria-hidden="true" data-testid="pin-heart-target" className="absolute -left-2 -right-px -inset-y-2.5" />
                <Heart
                  size={15}
                  weight={place.loved ? "fill" : "light"}
                  color={place.loved ? "#B0541F" : "#9CA3AF"}
                />
              </button>
            )}
            </div>
            <div className="flex items-center gap-1.5 mt-1 whitespace-nowrap">
              {/* The kind as the cards show it — icon and word in its colour — then
                  the stars (16 Nov 2026). Still the door to changing the type. */}
              {subTypeLabel && (() => {
                const tint = PIN_COLORS[place.type];
                const pill = (
                  <>
                    {!wishlist && <span aria-hidden="true" className="flex items-center" dangerouslySetInnerHTML={{ __html: getMaterialIconHTML(place.sub_type ?? null, 13) }} />}
                    <span className="truncate">{subTypeLabel}</span>
                  </>
                );
                const cls = "inline-flex items-center gap-1 min-w-0 rounded-md px-1.5 py-[3px] text-[11.5px] font-semibold";
                const style = { color: tint, background: `${tint}14` };
                return onCardUpdate && !wishlist ? (
                  <button onClick={() => setIsEditing((v) => !v)} aria-label="Change the type" data-testid="pin-type-pill" className={cls} style={style}>{pill}</button>
                ) : (
                  <span data-testid="pin-type-pill" className={cls} style={style}>{pill}</span>
                );
              })()}
              {rating !== undefined && (
                <span className="inline-flex items-center gap-1 text-[12px] font-medium" style={{ color: "#B45309" }}>
                  <OneStar />{rating.toFixed(1)}
                  {reviewCount !== null && <span className="font-normal text-gray-400">({reviewCountLabel(reviewCount)})</span>}
                </span>
              )}
              {/* The world map's opened card: Remove, out of the way at the end of this line. */}
              {kindSwitch && !desktop && photosOpen && <span className="ml-auto pl-2 -mr-6 flex">{removeLink}</span>}
            </div>
          </div>
        </div>

        {wishlist?.visited && <div className="mt-1.5"><VisitedYear {...wishlist.visited} /></div>}

        {summary && (
          <p data-testid="pin-google-summary" className="text-[12px] text-gray-700 mt-1.5 leading-snug">
            {summary}
            {/* Wikipedia's text is CC BY-SA: name the source. */}
            {!googleText && <span className="text-gray-400"> Wikipedia</span>}
          </p>
        )}

        {/* The note and the recommender, folded. Closed: the first line of the
            note, then one grey line — "more · from TikTok · ★ recommended by".
            Open: the full note and the recommender, both tap-to-edit as
            before, then "less". Nothing here ever costs more than two lines
            while closed, so Add to a day stays above the fold. */}
        {notesOpen ? (
          <>
            {/* Phone: the Intent only, even opened (16 Nov 2026: a long "Know before
                you go" pushed Less off the screen). The whole note is the day card's. */}
            {!desktop || wishlist ? (
              notes ? <p data-testid="pin-note-lead" className="text-[12px] text-gray-600 mt-1.5 leading-snug">{noteLead(notes) ?? notes}</p> : null
            ) : (
            <DetailsField
              card={card}
              fieldKey="notes"
              value={notes}
              multiline
              startEditing={noteAuto}
              accent={PIN_COLORS[place.type]}
              onSaved={onCardUpdate}
              emptyLabel="Add a note"
              placeholder="What you wanted to remember about this place…"
              render={(v) => (
                <p className="text-[12px] text-gray-600 mt-1.5 leading-snug whitespace-pre-line">{renderEmphasis(v)}</p>
              )}
            />
            )}
            {/* No empty "Who recommended it?" prompt on the phone (planning). */}
            {!desktop || wishlist ? recLine : (
            <DetailsField
              card={card}
              fieldKey="recommended_by"
              value={recommendedBy}
              accent={PIN_COLORS[place.type]}
              onSaved={onCardUpdate}
              emptyLabel="Who recommended it?"
              placeholder="Who recommended this…"
              render={(v) => (
                <p className="flex items-center gap-1.5 mt-2 pt-2 text-[12px] leading-snug" style={{ borderTop: "1px solid rgba(26,26,46,0.06)" }}>
                  <span aria-hidden="true" className="material-symbols-outlined" style={{ fontSize: 15, color: "rgba(26,26,46,0.5)" }}>thumb_up</span>
                  <span className="font-medium text-gray-800">Recommended by</span>
                  <span className="text-gray-500 truncate">{v}</span>
                </p>
              )}
            />
            )}
            {desktop && recLink && (
              <a href={recLink.url} target="_blank" rel="noopener noreferrer" data-testid="pin-rec-link" className="inline-block mt-1 text-[11.5px] text-gray-500 hover:text-gray-700 underline underline-offset-2 decoration-[rgba(26,26,46,0.25)]">
                Open {sourceLabel(recLink.url)} ↗
              </a>
            )}
            {/* The small card's own line. The photo opens and closes the card (Brennan, 22 Dec 2026), so
                there is no Less beside it: only a note opened on its own has one, with no photo to press. */}
            <div className={`${beside ? "mt-auto pt-2" : "mt-2"} flex items-center gap-2 text-gray-400`}>
              {!photosOpen && (
              <button onClick={closeMore} data-testid="pin-less" className="relative inline-flex items-center gap-1 h-[30px] px-3 rounded-full bg-gray-100 text-[12px] font-medium text-gray-700">
                <span aria-hidden="true" className="absolute -inset-y-[7px] inset-x-0" />
                <span aria-hidden="true" className="material-symbols-outlined" style={{ fontSize: 16 }}>expand_less</span>
                Less
              </button>
              )}
              {!desktop && kindSwitch ? kindSwitch : removeLink}
              {doors && <span className="ml-auto">{doors}</span>}
            </div>
          </>
        ) : (
          <>
            {notes ? (
              <button onClick={() => setNotesOpen(true)} className="block w-full text-left" aria-label="Read the note">
                {/* The note's first real sentence, past "**Intent**" — the card face's rule (lib/noteLead). */}
                <p className="text-[12px] text-gray-600 mt-1.5 leading-snug line-clamp-2">{noteLead(notes) ?? notes}</p>
              </button>
            ) : desktop && !wishlist ? (
              <DetailsField
                card={card}
                fieldKey="notes"
                value={null}
                multiline
                accent={PIN_COLORS[place.type]}
                onSaved={onCardUpdate}
                emptyLabel="Add a note"
                placeholder="What you wanted to remember about this place…"
                render={(v) => <p className="text-[12px] text-gray-600 mt-1.5 leading-snug">{v}</p>}
              />
            ) : null}
            {(notes || doors || removeLink) && (
              <div className={`${kindSwitch ? "mt-2" : "mt-1"} flex items-center gap-2 text-[11.5px] text-gray-400 leading-snug`}>
                {notes && <button onClick={openMore} className="relative underline underline-offset-2 decoration-[rgba(26,26,46,0.25)] hover:text-gray-600"><span aria-hidden="true" className="absolute -inset-3" />more</button>}
                {notes && removeLink && !kindSwitch && <span aria-hidden="true" className="text-gray-300">·</span>}
                {!desktop && kindSwitch ? kindSwitch : removeLink}
                {doors && <span className="ml-auto">{doors}</span>}
              </div>
            )}
            {/* One line for who sent you, and the post itself (16 Nov 2026): it was
                "from TikTok · ★ via TikTok", a second star beside the rating's. */}
            {recLine}

          </>
        )}

        {showDayList && canAddToDay ? (
          /* Day list — replaces the action area; popup width is unchanged */
          <div className="mt-3">
            <div className="flex items-center gap-1.5 px-1 pb-2">
              <button onClick={() => setShowDayList(false)} className="p-0.5 flex" aria-label="Back">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="rgba(26,26,46,0.62)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="15 18 9 12 15 6" />
                </svg>
              </button>
              <span style={{ fontSize: "9px", fontWeight: 600, letterSpacing: "0.14em", textTransform: "uppercase", color: "rgba(26,26,46,0.40)" }}>
                Add to which day
              </span>
            </div>
            <div className="overflow-y-auto rounded-[10px]" style={{ maxHeight: 168, boxShadow: "inset 0 0 0 1px rgba(26,26,46,0.10)" }}>
              {days!.map((d, i) => (
                <button
                  key={d.id}
                  onClick={() => handleAddToDay(d)}
                  disabled={scheduling}
                  className="w-full flex items-center gap-2.5 px-3.5 py-3 text-left bg-white active:bg-gray-50 transition-colors disabled:opacity-60"
                  style={{ borderBottom: i < days!.length - 1 ? "1px solid rgba(26,26,46,0.10)" : "none" }}
                >
                  <span style={{ fontWeight: 600, fontSize: "13.5px", color: "#1A1A2E", letterSpacing: "-0.005em" }}>Day {d.day_number}</span>
                  <span style={{ color: "rgba(26,26,46,0.40)", fontSize: "11px" }}>·</span>
                  <span className="flex-1" style={{ fontSize: "13px", color: "rgba(26,26,46,0.62)", letterSpacing: "-0.005em" }}>
                    {new Date(d.date + "T00:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}
                  </span>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="rgba(26,26,46,0.40)" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="9 18 15 12 9 6" />
                  </svg>
                </button>
              ))}
              {onPickMore && (
                <button onClick={onPickMore} className="w-full flex items-center gap-2.5 px-3.5 py-3 text-left bg-white active:bg-gray-50 transition-colors" style={{ borderTop: "1px solid rgba(26,26,46,0.10)" }}>
                  <span style={{ fontSize: "13px", color: "rgba(26,26,46,0.62)", letterSpacing: "-0.005em" }}>Pick more pins first</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            {/* The action row (24 Sep 2026): Put on a day as a quiet chip, the
                doors as 36px discs on the right — directions, website, call.
                One family, one height; ink is for a true primary. */}
            {/* Desktop only (16 Nov 2026): on the phone the doors sit on the rating
                line and the day button is gone — planning lives on the computer. */}
            {desktop && (
            <div className="mt-2 md:mt-2.5 flex items-center justify-between gap-2">
            {wishlist ? (
              <div className="flex items-center gap-2">
              <NewJourneyLink
                seed={wishlist.planSeed}
                title="Plan a journey"
                ariaLabel={`Plan a journey to ${place.title}`}
                className="flex items-center gap-1.5 rounded-full h-9 px-3 whitespace-nowrap flex-shrink-0 active:opacity-70 transition-opacity"
                style={{ background: "rgba(26,26,46,0.06)", fontWeight: 500, fontSize: "12.5px", color: "#1A1A2E" }}
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#1A1A2E" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
                Plan a journey
              </NewJourneyLink>
              {kindSwitch}
              </div>
            ) : onDay && tripId ? (
              <Link
                href={`/trips/${tripId}/days/${onDay.id}`}
                className="flex items-center gap-1.5 rounded-full h-9 px-3.5 min-w-0 active:opacity-70 transition-opacity"
                style={{ background: "rgba(26,26,46,0.06)", fontSize: "12.5px", color: "#1A1A2E" }}
              >
                <CalendarBlank size={14} weight="light" color="#1A1A2E" className="flex-shrink-0" />
                <span style={{ fontWeight: 600 }}>Day {onDay.day_number}</span>
                <span className="truncate" style={{ color: "rgba(26,26,46,0.62)" }}>· {dayChip(onDay.date, true)}</span>
                <CaretRight size={11} weight="light" color="rgba(26,26,46,0.62)" className="flex-shrink-0" />
              </Link>
            ) : canAddToDay ? (
              <button
                onClick={() => setShowDayList(true)}
                className="flex items-center gap-1.5 rounded-full h-9 px-3 whitespace-nowrap flex-shrink-0 active:opacity-70 transition-opacity"
                style={{ background: "rgba(26,26,46,0.06)", fontWeight: 500, fontSize: "12.5px", color: "#1A1A2E" }}
              >
                <BookmarkSimple size={14} weight="light" color="#1A1A2E" />
                Put on a day
              </button>
            ) : <span />}
            {!wishlist?.kind && <div className="flex items-center gap-1.5 flex-shrink-0">
              {!desktop && !notes && onCardUpdate && (
                <button
                  type="button"
                  onClick={() => { setNoteAuto(true); setNotesOpen(true); }}
                  aria-label="Add a note"
                  title="Add a note"
                  className="w-9 h-9 rounded-full bg-gray-100 flex items-center justify-center hover:bg-gray-200 transition-colors"
                >
                  <PencilSimple size={15} weight="light" color="#1A1A2E" />
                </button>
              )}
              {googleDirectionsUrl(navTarget) && !wishlist && (
                <button
                  type="button"
                  onClick={openDirections}
                  aria-label="Directions"
                  title="Directions"
                  className="w-9 h-9 rounded-full bg-gray-100 flex items-center justify-center hover:bg-gray-200 transition-colors"
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#1A1A2E" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="3 11 22 2 13 21 11 13 3 11" /></svg>
                </button>
              )}
              {website && (
                <a
                  href={website}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Website"
                  title="Website"
                  className="w-9 h-9 rounded-full bg-gray-100 flex items-center justify-center hover:bg-gray-200 transition-colors"
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#1A1A2E" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10" /><line x1="2" y1="12" x2="22" y2="12" /><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" /></svg>
                </a>
              )}
              {phone && (
                <a
                  href={`tel:${phone}`}
                  aria-label="Call"
                  title={phone}
                  className="w-9 h-9 rounded-full bg-gray-100 flex items-center justify-center hover:bg-gray-200 transition-colors"
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#1A1A2E" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07A19.5 19.5 0 0 1 4.69 12 19.79 19.79 0 0 1 1.61 3.44 2 2 0 0 1 3.6 1.2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.8a2 2 0 0 1-.45 2.11L7.6 9.1a16 16 0 0 0 7.3 7.3l1.27-1.26a2 2 0 0 1 2.11-.45c.9.34 1.84.57 2.8.7A2 2 0 0 1 22 16.92z" /></svg>
                </a>
              )}
            </div>}
            </div>
            )}
          </>
        )}

        {/* Remove — a quiet link at the bottom (6 Oct 2026). Same doors as the
            old bin: a saved pin asks "Remove this place from your map?", a
            scheduled one offers to take it off its day; the host's toast and
            Undo follow through onCardDelete. */}
        {desktop && wishlist?.kind && !showDeleteConfirm && (
          <div className="mt-2 flex items-center gap-1.5" data-testid="pin-world-foot">
            <button type="button" onClick={handleTrashClick} data-testid="pin-remove"
              className="text-[11.5px] text-gray-400 hover:text-gray-600 underline underline-offset-2 decoration-[rgba(26,26,46,0.25)]">
              Remove from map
            </button>
            {website && (
              <a href={website} target="_blank" rel="noopener noreferrer" aria-label="Website" title="Website"
                className="ml-auto w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center hover:bg-gray-200 transition-colors">
                <span aria-hidden="true" className="material-symbols-outlined" style={{ fontSize: 16, color: "#1A1A2E" }}>language</span>
              </a>
            )}
            {phone && (
              <a href={`tel:${phone}`} aria-label="Call" title={phone}
                className={`${website ? "" : "ml-auto "}w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center hover:bg-gray-200 transition-colors`}>
                <span aria-hidden="true" className="material-symbols-outlined" style={{ fontSize: 16, color: "#1A1A2E" }}>call</span>
              </a>
            )}
          </div>
        )}
        {desktop && (onCardDelete || (wishlist && !wishlist.kind)) && !showDeleteConfirm && !showItineraryMsg && !showDayList && (
          <div className="mt-2 text-center">
            <button
              type="button"
              onClick={handleTrashClick}
              className="text-[11.5px] text-gray-400 hover:text-gray-600 underline underline-offset-2 decoration-[rgba(26,26,46,0.25)]"
            >
              {wishlist ? (wishlist.removeLabel ?? "Remove from wishlist") : "Remove from map"}
            </button>
          </div>
        )}

        {/* Delete confirmation */}
        {showDeleteConfirm && (
          <div className="mt-3 pt-3 border-t border-[rgba(26,26,46,0.06)]" data-testid="pin-remove-confirm">
            <p className="text-[13px] font-semibold text-gray-900">Remove {place.title} from your map?</p>
            {card.status === "in_itinerary" && (
              <p className="text-[12px] text-gray-500 mt-0.5">
                It&apos;s on {(() => { const d = days?.find((x) => x.id === card.day_id); return d ? `Day ${d.day_number}` : "a day"; })()} · it comes off that day too.
              </p>
            )}
            {deleteError && <p className="text-[11px] text-red-600 mt-1">{deleteError}</p>}
            <div className="flex gap-2 mt-2.5">
              <button
                onClick={() => setShowDeleteConfirm(false)}
                className="flex-1 py-2 rounded-full text-[13px] font-medium text-gray-700 bg-[#f2f2f4] hover:bg-gray-200 transition-colors"
              >
                Keep
              </button>
              <button
                onClick={handleDelete}
                disabled={isDeleting}
                className="flex-1 py-2 rounded-full text-[13px] font-medium text-[#c0392b] bg-[#fde8e6] hover:bg-[#fbd9d5] transition-colors disabled:opacity-60"
              >
                {isDeleting ? "Removing…" : "Remove"}
              </button>
            </div>
          </div>
        )}

        {/* In-itinerary message */}
        {showItineraryMsg && (
          <div className="mt-3 p-3 bg-amber-50 rounded-xl border border-amber-100">
            <p className="text-[12px] font-medium text-gray-800 mb-2.5">
              This place is on {(() => { const d = days?.find((x) => x.id === card.day_id); return d ? `Day ${d.day_number}` : "a day"; })()}. Take it off the day? The place stays saved on the map.
            </p>
            {deleteError && <p className="text-[11px] text-red-600 mb-2">{deleteError}</p>}
            <div className="flex gap-2">
              <button
                onClick={() => setShowItineraryMsg(false)}
                className="flex-1 py-1.5 rounded-lg text-[11px] font-medium text-gray-600 bg-white border border-gray-200 hover:bg-gray-50 transition-colors"
              >
                Keep it
              </button>
              <button
                onClick={handleUnschedule}
                disabled={isDeleting}
                className="flex-1 py-1.5 rounded-lg text-[11px] font-semibold text-white transition-colors disabled:opacity-60"
                style={{ background: "#B0541F" }}
              >
                {isDeleting ? "Working…" : "Take it off the day"}
              </button>
            </div>
          </div>
        )}
      </div>
      {navOpen && typeof document !== "undefined" && createPortal(
        <NavigationSheet
          isOpen
          onClose={() => setNavOpen(false)}
          placeName={navTarget.placeName}
          placeId={navTarget.placeId}
          lat={navTarget.lat}
          lng={navTarget.lng}
          address={navTarget.address}
        />,
        document.body,
      )}
    </>
  );
}

// ── Main export ───────────────────────────────────────────────
interface Props {
  card: Card;
  anchorPos?: { x: number; y: number } | null;
  onClose: () => void;
  onCardUpdate?: (updated: Card) => void;
  /** `takenOff` when a scheduled card came off its day (the place stays saved; `savedId` is the saved card made for it, if one was). */
  onCardDelete?: (cardId: string, takenOff?: { savedId: string | null }) => void;
  /** Fired with the new in_itinerary card when this pin is added to a day. */
  onCardCreated?: (created: Card) => void;
  /** The discoverable door into picking several pins (phone, 25 Sep 2026). */
  onPickMore?: () => void;
  /** Put this pin on a day through the host's timed path (FullMapClient putCardsOnDay, 7 Oct 2026). */
  onPutOnDay?: (day: Day) => Promise<void> | void;
  days?: Day[];
  tripId?: string;
  wishlist?: WishlistMode;
  /** A phone held sideways is wide enough for the computer's card and far too short for it: keep the phone's. */
  small?: boolean;
  /** Anchored popups: the popup's height (px, arrow included) on first layout and on every resize, so the host can slide the map if it is cut off (lib/map/popupRoom). */
  onPlaced?: (popupHeight: number) => void;
}

export default function MapPinPopup({ card, anchorPos, onClose, onCardUpdate, onCardDelete, onCardCreated, onPickMore, onPutOnDay, days, tripId, onPlaced, wishlist, small }: Props) {
  useEscapeKey(onClose);
  const placedRef = useRef<HTMLDivElement>(null);
  const onPlacedRef = useRef(onPlaced); onPlacedRef.current = onPlaced;
  const anchored = !!anchorPos;
  const [opened, setOpened] = useState(false);
  const beside = !!small && opened;
  const width = beside ? BESIDE_W + POPUP_W : POPUP_W;
  // Report the popup's height whenever it changes (first layout included);
  // the host works out the top from its own, current pin position.
  useEffect(() => {
    const el = placedRef.current;
    if (!anchored || !el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => onPlacedRef.current?.(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, [card.id, anchored]);
  if (anchorPos) {
    const vw        = typeof window !== "undefined" ? window.innerWidth : 800;
    const rawLeft   = anchorPos.x - width / 2;
    const left      = Math.max(8, Math.min(rawLeft, vw - width - 8));
    const arrowLeft = Math.max(16, Math.min(width - 16, anchorPos.x - left));
    const bottomY   = anchorPos.y - PIN_R - GAP;

    return (
      <div
        ref={placedRef}
        data-pin-popup
        style={{
          position: "fixed",
          left,
          top: bottomY,
          transform: "translateY(-100%)",
          width,
          zIndex: 50,
          paddingBottom: ARROW_H,
          pointerEvents: "auto",
        }}
      >
        <div
          className={`bg-white rounded-2xl overflow-hidden flex ${beside ? "" : "flex-col"}`}
          style={{ boxShadow: "0 8px 32px rgba(0,0,0,0.20)", ...(beside ? { height: BESIDE_H } : { maxHeight: "65vh" }) }}
        >
          <CardBody card={card} onClose={onClose} onCardUpdate={onCardUpdate} onCardDelete={onCardDelete} onCardCreated={onCardCreated} onPickMore={onPickMore} onPutOnDay={onPutOnDay} days={days} tripId={tripId} wishlist={wishlist} small={small} onOpened={setOpened} />
        </div>

        {/* Downward triangle */}
        <div
          style={{
            position: "absolute",
            bottom: 0,
            left: arrowLeft,
            transform: "translateX(-50%)",
            width: 0,
            height: 0,
            borderLeft: `${ARROW_H}px solid transparent`,
            borderRight: `${ARROW_H}px solid transparent`,
            borderTop: `${ARROW_H}px solid white`,
          }}
        />
      </div>
    );
  }

  // Fallback: centered modal
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-5"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="absolute inset-0 bg-black/30 animate-in fade-in duration-150" onClick={onClose} />
      <div
        className="relative bg-white rounded-2xl overflow-hidden w-full max-w-sm animate-in zoom-in-95 duration-200 max-h-[85dvh] flex flex-col"
        style={{ boxShadow: "0 20px 60px rgba(0,0,0,0.25)" }}
      >
        <CardBody card={card} onClose={onClose} onCardUpdate={onCardUpdate} onCardDelete={onCardDelete} onCardCreated={onCardCreated} onPickMore={onPickMore} onPutOnDay={onPutOnDay} days={days} tripId={tripId} wishlist={wishlist} small={small} />
      </div>
    </div>
  );
}

/** "Visited 2014" on a past place's card; tap to change it, or "Add year" when it isn't known. */
function VisitedYear({ year, onSetYear }: { year: number | null; onSetYear: (year: number) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(year ? String(year) : "");
  const thisYear = new Date().getFullYear();
  const save = () => {
    const y = Number(draft);
    if (Number.isInteger(y) && y >= 1900 && y <= thisYear) onSetYear(y);
    setEditing(false);
  };
  if (editing) {
    return (
      <form onSubmit={(e) => { e.preventDefault(); save(); }} className="flex items-center gap-1.5 text-[12px]" data-testid="pin-visited-edit">
        <span className="text-gray-500">Visited</span>
        <input autoFocus inputMode="numeric" maxLength={4} value={draft} onChange={(e) => setDraft(e.target.value.replace(/D/g, ""))} onBlur={save}
          aria-label="Year visited" placeholder={String(thisYear)} className="w-[52px] rounded-md border border-gray-200 px-1.5 py-0.5 text-[16px] md:text-[12px] outline-none focus:border-gray-400" />
      </form>
    );
  }
  return (
    <button type="button" onClick={() => setEditing(true)} data-testid="pin-visited" className="block text-[12px] text-left" style={{ color: year ? "#374151" : "#9CA3AF" }}>
      {year ? <>Visited <span className="font-medium">{year}</span></> : "+ Add year"}
    </button>
  );
}

const KIND_LOOK = {
  wish: { label: "Wishlist", color: "#7C83D6", icon: <path d="M12 20.5s-7.5-4.6-7.5-10A4.3 4.3 0 0112 8a4.3 4.3 0 017.5 2.5c0 5.4-7.5 10-7.5 10z" fill="currentColor" /> },
  been: { label: "Been", color: "#1D9E75", icon: <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /> },
} as const;

/** Wishlist | Been on a world-map place: the side it's on is white and in its colour. */
function KindSwitch({ kind }: { kind: NonNullable<WishlistMode["kind"]> }) {
  return (
    <span role="group" aria-label="Saved as" data-testid="pin-kind-switch"
      className="inline-flex items-center h-[30px] rounded-full p-[2px] flex-shrink-0" style={{ background: "rgba(26,26,46,0.06)" }}>
      {(["wish", "been"] as const).map((k) => {
        const look = KIND_LOOK[k], on = kind.value === k;
        return (
          <button key={k} type="button" aria-pressed={on} data-testid={`pin-kind-${k}`}
            onClick={() => { if (!on) kind.onChange(k); }}
            className="relative inline-flex items-center gap-1 h-[26px] rounded-full px-2 whitespace-nowrap transition-colors"
            style={{ fontSize: "12px", fontWeight: 600, color: on ? look.color : "rgba(26,26,46,0.45)", background: on ? "#fff" : "transparent", boxShadow: on ? "0 1px 3px rgba(26,26,46,0.14)" : undefined }}>
            <span aria-hidden="true" className="absolute -inset-y-[7px] inset-x-0" />
            <svg width="11" height="11" viewBox="0 0 24 24" aria-hidden="true">{look.icon}</svg>
            {look.label}
          </button>
        );
      })}
    </span>
  );
}
