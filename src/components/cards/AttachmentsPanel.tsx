"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import FileViewer from "@/components/ui/FileViewer";
import { createClient } from "@/lib/supabase/client";
import { isOffline, openFileStore, readIndex, savedFileUrl } from "@/lib/offline/fileCache";
import type { Card, CardAttachment, DayWithCards } from "@/types/database";
import ConfirmationPreviewSheet from "@/components/plan/ConfirmationPreviewSheet";
import { scheduleCardOnDay } from "@/lib/scheduleCard";
import { confirmationDetails, closingDetails, closingEvent, openingTitle, isFlight, type ParsedConfirmation } from "@/lib/confirmations/toCards";
import { matchBooking, otherBookings } from "@/lib/confirmations/match";

// A flight's or hotel's attachment is read as bookings (1 Oct 2026, the
// upload route): every booking in the email, so an Expedia package is a
// flight out, a flight home, a hotel and a car. Older attachments are flat.
const bookingsOf = (a: CardAttachment): ParsedConfirmation[] | null => {
  const b = (a.parsed_data as { bookings?: unknown } | null)?.bookings;
  return Array.isArray(b) && b.length ? (b as ParsedConfirmation[]) : null;
};
const BOOKING_LABEL: Record<string, string> = { flight_arrival: "Flight", flight_departure: "Flight", hotel: "Hotel", car_rental: "Rental car", restaurant: "Restaurant", activity: "Activity" };
const when = (b: ParsedConfirmation) => [b.date, b.time].filter(Boolean).join(" · ");

// ── Helpers ───────────────────────────────────────────────────
function formatBytes(bytes: number): string {
  if (bytes < 1024)        return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function fileTypeLabel(mimeType: string): string {
  if (mimeType === "application/pdf") return "PDF";
  if (mimeType.startsWith("image/"))  return "IMG";
  return "FILE";
}

// ── Field mapping by card sub_type ───────────────────────────
const FLIGHT_DETAIL_MAP: Record<string, string> = {
  outbound_flight_number:       "flight_number",
  outbound_origin_airport:      "origin_airport",
  outbound_destination_airport: "arriving_at",
  outbound_departure_time:      "departure_time",
  outbound_arrival_time:        "arrival_time",
  outbound_origin_terminal:     "terminal",
  supplier:                     "airline",
  confirmation:                 "confirmation",
  outbound_duration:            "duration",
  outbound_seat:                "seat",
  outbound_aircraft:            "aircraft",
};

const HOTEL_DETAIL_MAP: Record<string, string> = {
  confirmation:   "confirmation",
  check_in_date:  "check_in",
  check_in_time:  "check_in_time",
  check_out_date: "check_out",
  check_out_time: "check_out_time",
  phone:          "phone",
  address:        "address",
  notes:          "notes",
};

const GENERIC_HOTEL_TITLES = ["check-in", "hotel", "accommodation", "stay", "arrival"];

// Fields that are only filled when the card currently has no value for them
const GUIDED_NULL_ONLY_FIELDS = new Set(["phone", "website", "provider"]);

const GUIDED_DETAIL_MAP: Record<string, string> = {
  date:                  "date",
  time:                  "start_time",
  end_time:              "end_time",
  address:               "address",
  confirmation:          "confirmation",
  phone:                 "phone",
  website:               "website",
  notes:                 "notes",
  cancellation_policy:   "cancellation_policy",
  cancellation_deadline: "cancellation_deadline",
  supplier:              "provider",
  tickets_count:         "tickets_count",
};

function remapParsedFields(
  parsed: Record<string, unknown>,
  card: Card,
): {
  details:      Record<string, unknown>;
  topLevel:     Record<string, unknown>;
  placeAddress: string | null;
} {
  const subType = card.place!.sub_type;
  const details: Record<string, unknown> = {};
  const topLevel: Record<string, unknown> = {};
  let   placeAddress: string | null = null;

  if (subType === "flight_arrival" || subType === "flight_departure") {
    for (const [src, dst] of Object.entries(FLIGHT_DETAIL_MAP)) {
      if (parsed[src] != null) details[dst] = parsed[src];
    }
    // Populate the card's top-level start_time from departure time
    if (parsed.outbound_departure_time != null) {
      topLevel.start_time = parsed.outbound_departure_time;
    }
  } else if (subType === "hotel") {
    for (const [src, dst] of Object.entries(HOTEL_DETAIL_MAP)) {
      if (parsed[src] != null) details[dst] = parsed[src];
    }
    // supplier → name only when the card title is a generic placeholder
    if (parsed.supplier != null) {
      const titleLower = (card.place!.title ?? "").toLowerCase();
      if (GENERIC_HOTEL_TITLES.some((t) => titleLower.includes(t))) {
        details.name = parsed.supplier;
      }
    }
  } else if (subType === "guided" || subType === "hosted") {
    const currentDetails = (card.details ?? {}) as Record<string, unknown>;
    for (const [src, dst] of Object.entries(GUIDED_DETAIL_MAP)) {
      if (parsed[src] == null) continue;
      // phone/website/provider: only fill if card currently has no value
      if (GUIDED_NULL_ONLY_FIELDS.has(dst) && currentDetails[dst] != null) continue;
      // notes: append to existing rather than overwrite
      if (dst === "notes") {
        const existing = typeof currentDetails.notes === "string" ? currentDetails.notes : null;
        details.notes = existing ? `${existing}\n\n${parsed[src]}` : parsed[src];
      } else {
        details[dst] = parsed[src];
      }
    }
    // Trip-scoped top-level fields updated from parsed data
    if (parsed.time     != null) topLevel.start_time = parsed.time;
    if (parsed.end_time != null) topLevel.end_time   = parsed.end_time;
    // Parsed address routes to the linked place, not the card
    if (typeof parsed.address === "string") placeAddress = parsed.address;
  } else {
    // All other card types: pass parsed fields through unchanged
    Object.assign(details, parsed);
  }

  return { details, topLevel, placeAddress };
}

// ── AttachmentRow sub-component ───────────────────────────────
function AttachmentRow({
  attachment,
  supabase,
  isExpanded,
  onToggleExpand,
  onApply,
}: {
  attachment: CardAttachment;
  supabase: ReturnType<typeof createClient>;
  isExpanded: boolean;
  onToggleExpand: () => void;
  onApply: () => void;
}) {
  const hasParsed = attachment.parse_status === "parsed" && attachment.parsed_data;
  const isParsing = attachment.parse_status === "parsing";

  // card-attachments is a private bucket, so the stored /object/public/ file_url
  // never resolves. Resolve a short-lived signed URL from file_path (Pattern B:
  // href is ready before the tap, so no await sits in the gesture path — iOS
  // Safari would block a post-await window.open). file_path is the raw storage
  // object path — pass it byte-for-byte, never encode/decode it.
  const [signState, setSignState] = useState<"loading" | "ready" | "unavailable" | "failed">(
    attachment.file_path ? "loading" : "unavailable",
  );
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [viewing, setViewing] = useState(false);

  useEffect(() => {
    const path = attachment.file_path;
    if (!path) { setSignState("unavailable"); setSignedUrl(null); return; }
    let cancelled = false;
    let local: string | null = null;
    setSignState("loading");
    // No signal: the copy useSaveFilesOffline kept on the phone (2 Dec 2026).
    const fromPhone = () => savedFileUrl(path).then((u) => {
      local = u;
      if (cancelled) { if (u) URL.revokeObjectURL(u); return; }
      setSignedUrl(u);
      setSignState(u ? "ready" : "failed");
    });
    if (isOffline()) { void fromPhone(); return () => { cancelled = true; if (local) URL.revokeObjectURL(local); }; }
    supabase.storage
      .from("card-attachments")
      .createSignedUrl(path, 3600)
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error || !data?.signedUrl) {
          console.error("[attachments] createSignedUrl failed", { id: attachment.id, path, error });
          void fromPhone();
        } else {
          setSignedUrl(data.signedUrl);
          setSignState("ready");
        }
      }, () => { if (!cancelled) void fromPhone(); });
    return () => { cancelled = true; if (local) URL.revokeObjectURL(local); };
  }, [attachment.id, attachment.file_path, supabase]);

  const isUnavailable = signState === "unavailable" || signState === "failed";

  return (
    <div className="border border-gray-100 rounded-xl overflow-hidden">
      {/* Row header */}
      <div className="flex items-center gap-3 px-3 py-2.5 bg-gray-50">
        {/* File type badge */}
        <div className="w-9 h-9 rounded-lg bg-white border border-gray-200 flex items-center justify-center flex-shrink-0">
          <span className="text-[9px] font-bold text-gray-500">{fileTypeLabel(attachment.file_type)}</span>
        </div>

        {/* Name + size */}
        <div className="flex-1 min-w-0">
          {signState === "ready" && signedUrl ? (
            <>
            <button
              type="button"
              onClick={() => setViewing(true)}
              className="block w-full text-left text-[12px] font-semibold text-gray-800 truncate hover:underline"
            >
              {attachment.file_name}
            </button>
            {viewing && signedUrl && (
              <FileViewer file={{ url: signedUrl, name: attachment.file_name, type: attachment.file_type }} onClose={() => setViewing(false)} />
            )}
            </>
          ) : (
            <p className={`block text-[12px] font-semibold truncate ${isUnavailable ? "text-activity/50" : "text-gray-800"}`}>
              {attachment.file_name}
            </p>
          )}
          {signState === "unavailable" ? (
            <p className="text-[10px] text-activity/50">Unavailable</p>
          ) : signState === "failed" ? (
            <p className="text-[10px] text-activity/50">Couldn’t open — try again</p>
          ) : (
            <p className="text-[10px] text-gray-400">{formatBytes(attachment.file_size)}</p>
          )}
        </div>

        {/* Parse status indicator */}
        {isParsing && (
          <svg className="animate-spin flex-shrink-0 text-gray-400" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <path d="M21 12a9 9 0 1 1-6.219-8.56" strokeLinecap="round" />
          </svg>
        )}
        {attachment.parse_status === "failed" && (
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#EF4444" strokeWidth="2.5" strokeLinecap="round" className="flex-shrink-0">
            <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        )}

        {/* "Parsed info" toggle */}
        {hasParsed && (
          <button
            onClick={onToggleExpand}
            className="text-[10px] font-semibold text-activity bg-teal-50 px-2 py-0.5 rounded-full hover:bg-teal-100 transition-colors flex-shrink-0"
          >
            {isExpanded ? "Hide" : "Parsed info"}
          </button>
        )}
      </div>

      {/* Parsed data section */}
      {isExpanded && hasParsed && (
        <div className="px-3 py-3 border-t border-gray-100">
          {bookingsOf(attachment) ? (
            <div className="flex flex-col gap-2 mb-3" data-testid="parsed-bookings">
              {bookingsOf(attachment)!.map((b, i) => (
                <div key={i} className="flex gap-2 items-baseline">
                  <span className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide w-20 flex-shrink-0">{BOOKING_LABEL[b.type] ?? "Booking"}</span>
                  <span className="text-[12px] text-gray-700 flex-1 break-words">{b.title}{when(b) ? <span className="text-gray-400"> · {when(b)}</span> : null}</span>
                </div>
              ))}
            </div>
          ) : (
          <div className="flex flex-col gap-1.5 mb-3">
            {Object.entries(attachment.parsed_data as Record<string, unknown>)
              .filter(([, v]) => v != null && v !== "")
              .map(([k, v]) => (
                <div key={k} className="flex gap-2 items-baseline">
                  <span className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide w-28 flex-shrink-0">
                    {k.replace(/_/g, " ")}
                  </span>
                  <span className="text-[12px] text-gray-700 flex-1 break-words">
                    {typeof v === "object" ? JSON.stringify(v) : String(v)}
                  </span>
                </div>
              ))}
          </div>
          )}
          <button
            onClick={onApply}
            className="w-full py-2 rounded-lg bg-activity text-white text-[12px] font-semibold hover:opacity-80 transition-colors"
          >
            Apply to card
          </button>
        </div>
      )}
    </div>
  );
}

// ── Main panel ────────────────────────────────────────────────
interface Props {
  card: Card;
  onClose: () => void;
  onCardUpdate?: (card: Card) => void;
  /** New cards an applied booking added to other days (its check-out, the rest of a package). */
  onCardsAdded?: (cards: Card[]) => void;
}

export default function AttachmentsPanel({ card, onClose, onCardUpdate, onCardsAdded }: Props) {
  const supabase    = createClient();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [attachments, setAttachments]   = useState<CardAttachment[]>([]);
  // Held in a ref so the count-reporting effect never has to depend on a
  // callback identity that changes on every parent render.
  const onCardUpdateRef = useRef(onCardUpdate);
  useEffect(() => { onCardUpdateRef.current = onCardUpdate; }, [onCardUpdate]);
  const [isLoading,   setIsLoading]     = useState(true);
  const [isUploading, setIsUploading]   = useState(false);
  const [uploadError, setUploadError]   = useState<string | null>(null);
  const [expandedId,  setExpandedId]    = useState<string | null>(null);
  const [applySuccess, setApplySuccess] = useState<string | false>(false);
  // The rest of a package, offered in Bookings' own check-and-add sheet.
  const [moreFound, setMoreFound] = useState<{ items: ParsedConfirmation[]; days: DayWithCards[]; fileName: string; fileType: string } | null>(null);
  // Set by Apply, read once it has written (a ref: Apply and the write run in one tick).
  const pendingBooking = useRef<{ b: ParsedConfirmation | null; others: ParsedConfirmation[]; att: CardAttachment } | null>(null);

  // confirmApply: pending merge that has overwrite conflicts
  const [confirmApply, setConfirmApply] = useState<{
    data:          Record<string, unknown>;
    topLevel:      Record<string, unknown>;
    placeAddress: string | null;
    overwriteKeys: string[];
  } | null>(null);

  // ── Fetch attachments ───────────────────────────────────────
  const fetchAttachments = useCallback(async () => {
    const { data, error } = isOffline()
      ? { data: null, error: true }
      : await supabase
        .from("card_attachments")
        .select("*")
        .eq("card_id", card.id)
        .order("created_at", { ascending: false })
        .then((r) => r, () => ({ data: null, error: true }));
    if (error || !data) {
      // No signal: the journey's list saved with its files (lib/offline/fileCache).
      const store = await openFileStore();
      const saved = store ? (await readIndex(store, card.trip_id)).filter((r) => r.card_id === card.id) : [];
      setAttachments(saved as unknown as CardAttachment[]);
      setIsLoading(false);
      return;
    }
    setAttachments((data ?? []) as CardAttachment[]);
    setIsLoading(false);
  }, [card.id, card.trip_id, supabase]);

  useEffect(() => { fetchAttachments(); }, [fetchAttachments]);

  // Report the count up so the paperclip badge on the card face is right the
  // moment a file lands, rather than staying stale until the page refetches.
  // Keyed on the length alone: writing the count back re-renders this panel
  // with a new `card`, and depending on that object would loop.
  const reportedCount = useRef<number | null>(null);
  useEffect(() => {
    if (isLoading) return;
    if (reportedCount.current === attachments.length) return;
    reportedCount.current = attachments.length;
    if (card.attachment_count !== attachments.length) {
      onCardUpdateRef.current?.({ ...card, attachment_count: attachments.length });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attachments.length, isLoading]);

  // ── File upload ─────────────────────────────────────────────
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";

    setIsUploading(true);
    setUploadError(null);

    const form = new FormData();
    form.append("file",    file);
    form.append("card_id", card.id);
    form.append("trip_id", card.trip_id);

    try {
      const res  = await fetch("/api/attachments/upload", { method: "POST", body: form });
      const json = await res.json() as { attachment?: CardAttachment; error?: string };
      if (!res.ok || !json.attachment) {
        setUploadError(json.error ?? "Upload failed — please try again.");
      } else {
        setAttachments((prev) => [json.attachment!, ...prev]);
        // Auto-expand if parsed
        if (json.attachment.parse_status === "parsed") {
          setExpandedId(json.attachment.id);
        }
      }
    } catch {
      setUploadError("Upload failed — please try again.");
    } finally {
      setIsUploading(false);
    }
  };

  // ── Apply parsed data to card ───────────────────────────────
  const handleApplyRequest = (attachment: CardAttachment) => {
    const parsed = attachment.parsed_data;
    if (!parsed) return;

    const bookings = bookingsOf(attachment);
    let mappedDetails: Record<string, unknown>, topLevel: Record<string, unknown>, placeAddress: string | null = null;
    if (bookings) {
      const i = matchBooking(card.place?.sub_type, bookings);
      const b = i >= 0 ? bookings[i] : null;
      pendingBooking.current = { b, others: otherBookings(bookings, i), att: attachment };
      if (!b) { void finishBooking(null, otherBookings(bookings, -1), attachment); return; }
      const keepTitle = typeof (card.details as { title?: unknown })?.title === "string" ? (card.details as { title: string }).title : openingTitle(b, b.title);
      mappedDetails = confirmationDetails(b, { title: keepTitle, notes: b.notes ?? "", confirmation: b.confirmation_number ?? "" });
      delete mappedDetails.title;
      const hhmm = (t: string | null) => (t && /^\d{1,2}:\d{2}/.test(t) ? `${t.padStart(5, "0").slice(0, 5)}:00` : null);
      topLevel = { start_time: hhmm(b.time), end_time: isFlight(b.type) ? hhmm(b.end_time) : null };
    } else {
      pendingBooking.current = null;
      ({ details: mappedDetails, topLevel, placeAddress } = remapParsedFields(parsed as Record<string, unknown>, card));
    }

    const current        = (card.details ?? {}) as Record<string, unknown>;
    const overwriteKeys: string[] = [];
    const isGuided = card.place!.sub_type === "guided" || card.place!.sub_type === "hosted";

    for (const [key, val] of Object.entries(mappedDetails)) {
      if (val != null && current[key] != null) {
        // For guided cards: notes are appended (not overwritten) and null-only fields
        // are already filtered in remapParsedFields — don't treat these as conflicts
        if (isGuided && (key === "notes" || GUIDED_NULL_ONLY_FIELDS.has(key))) continue;
        overwriteKeys.push(key);
      }
    }

    if (overwriteKeys.length > 0) {
      setConfirmApply({ data: mappedDetails, topLevel, placeAddress, overwriteKeys });
    } else {
      doApply(mappedDetails, topLevel, placeAddress, []);
    }
  };

  const doApply = useCallback(
    async (
      data:         Record<string, unknown>,
      topLevel:     Record<string, unknown>,
      placeAddress: string | null,
      skipKeys:     string[],
    ) => {
      const current = (card.details ?? {}) as Record<string, unknown>;
      const merged: Record<string, unknown> = { ...current };

      for (const [k, v] of Object.entries(data)) {
        if (skipKeys.includes(k)) continue;
        if (v != null) merged[k] = v;
      }

      // Build top-level column updates — only set if currently null/undefined
      const topLevelUpdate: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(topLevel)) {
        if (v != null && (card as unknown as Record<string, unknown>)[k] == null) {
          topLevelUpdate[k] = v;
        }
      }

      // Parser overwrite: if parsed address differs from the linked place's, place wins
      if (
        card.place_id &&
        placeAddress != null &&
        placeAddress !== card.place!.address
      ) {
        console.log("[parser] place overwrite", {
          card_id:   card.id,
          place_id:  card.place_id,
          field:     "address",
          old_value: card.place!.address,
          new_value: placeAddress,
        });
        await supabase
          .from("places")
          .update({ address: placeAddress })
          .eq("id", card.place_id);
      }

      const { error } = await supabase
        .from("cards")
        // A confirmation applied to a card marks it booked (6 Oct 2026, Brennan).
        .update({ details: merged, ...topLevelUpdate, confirmed: true })
        .eq("id", card.id);

      if (!error) {
        onCardUpdate?.({ ...card, details: merged as typeof card.details, ...topLevelUpdate, confirmed: true } as typeof card);
        const follow = pendingBooking.current;
        if (follow) await finishBooking(follow.b, follow.others, follow.att);
        else { setApplySuccess("Applied to card ✓"); setTimeout(() => setApplySuccess(false), 2500); }
      }
      setConfirmApply(null);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [card, onCardUpdate, supabase],
  );

  // After the card's own booking: its closing event (a hotel's check-out, a
  // car's drop-off) goes on its day, as when one is added by hand; anything
  // else in the email is offered in Bookings' check-and-add sheet (Brennan,
  // 1 Oct 2026: "we found other confirmations, should we add them too?").
  async function finishBooking(b: ParsedConfirmation | null, others: ParsedConfirmation[], att: CardAttachment) {
    pendingBooking.current = null;
    const { data: dayRows } = await supabase.from("days").select("*").eq("trip_id", card.trip_id).order("day_number");
    const days = ((dayRows ?? []) as DayWithCards[]).map((d) => ({ ...d, cards: [] }));
    const added: Card[] = [];
    const close = b && card.place_id ? closingEvent(b, card.place?.title ?? b.title) : null;
    const closeDay = close ? days.find((d) => d.date === close.date) : undefined;
    if (close && closeDay && closeDay.id !== card.day_id) {
      const { data: there } = await supabase.from("cards").select("id").eq("day_id", closeDay.id).eq("place_id", card.place_id!).limit(1);
      if (!there?.length) {
        const c = await scheduleCardOnDay(supabase, {
          confirmed: true,
          tripId: card.trip_id, dayId: closeDay.id, placeId: card.place_id, place: card.place ?? null,
          details: closingDetails(card.details as Record<string, unknown> | null, close.title), startTime: close.time.slice(0, 5),
        });
        if (c) added.push(c);
      }
    }
    if (added.length) onCardsAdded?.(added);
    setApplySuccess(b ? (added.length ? `Applied ✓ · added “${(added[0].details as { title?: string }).title}”` : "Applied to card ✓") : false);
    setTimeout(() => setApplySuccess(false), 3500);
    if (others.length) setMoreFound({ items: others, days, fileName: att.file_name, fileType: att.file_type });
  }

  // ── Render ──────────────────────────────────────────────────
  return (
    <div className="absolute inset-0 z-30 bg-white rounded-t-2xl flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between px-5 pt-4 pb-3 border-b border-gray-100 flex-shrink-0">
        <h3 className="text-[16px] font-bold text-gray-900">Attachments</h3>
        <button
          onClick={onClose}
          className="w-7 h-7 rounded-full bg-gray-100 flex items-center justify-center hover:bg-gray-200 transition-colors"
          aria-label="Close attachments"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#6B7280" strokeWidth="2.5" strokeLinecap="round">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </div>

      {/* Upload area */}
      <div className="px-5 pt-4 pb-3 flex-shrink-0">
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.jpg,.jpeg,.png"
          className="hidden"
          onChange={handleFileChange}
        />
        <button
          onClick={() => fileInputRef.current?.click()}
          disabled={isUploading}
          className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl border-2 border-dashed border-gray-200 text-[13px] font-medium text-gray-500 hover:border-gray-300 hover:text-gray-700 transition-colors disabled:opacity-60"
        >
          {isUploading ? (
            <>
              <svg className="animate-spin" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="M21 12a9 9 0 1 1-6.219-8.56" strokeLinecap="round" />
              </svg>
              Uploading…
            </>
          ) : (
            <>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
              </svg>
              Upload file
            </>
          )}
        </button>

        {uploadError && (
          <p className="text-[11px] text-red-500 mt-1.5 text-center">{uploadError}</p>
        )}
        {applySuccess && (
          <p className="text-[11px] text-green-600 mt-1.5 text-center font-medium">{applySuccess}</p>
        )}
        <p className="text-[10px] text-gray-400 mt-1.5 text-center">PDF, JPG, PNG accepted</p>
      </div>

      {/* Attachment list */}
      <div className="flex-1 overflow-y-auto px-5 pb-5">
        {isLoading ? (
          <p className="text-[13px] text-gray-400 text-center py-8">Loading…</p>
        ) : attachments.length === 0 ? (
          <div className="text-center py-10">
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#D1D5DB" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="mx-auto mb-2">
              <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
            </svg>
            <p className="text-[13px] text-gray-400">No attachments yet</p>
            <p className="text-[11px] text-gray-300 mt-0.5">Upload a booking confirmation to get started</p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {attachments.map((att) => (
              <AttachmentRow
                key={att.id}
                attachment={att}
                supabase={supabase}
                isExpanded={expandedId === att.id}
                onToggleExpand={() => setExpandedId(expandedId === att.id ? null : att.id)}
                onApply={() => handleApplyRequest(att)}
              />
            ))}
          </div>
        )}
      </div>

      {moreFound && (
        <ConfirmationPreviewSheet
          items={moreFound.items}
          fileName={moreFound.fileName}
          fileType={moreFound.fileType}
          days={moreFound.days}
          tripId={card.trip_id}
          heading="We also found these in your confirmation"
          onClose={() => setMoreFound(null)}
          onCardsCreated={(created) => { onCardsAdded?.(created); setMoreFound(null); }}
        />
      )}

      {/* Overwrite confirmation overlay */}
      {confirmApply && (
        <div className="absolute inset-0 bg-black/30 z-20 flex items-end">
          <div className="bg-white w-full rounded-t-2xl px-5 pt-5 pb-6">
            <p className="text-[15px] font-bold text-gray-900 mb-1">Overwrite existing fields?</p>
            <p className="text-[12px] text-gray-500 mb-3">
              These fields already have values and would be replaced:
            </p>
            <div className="flex flex-wrap gap-1.5 mb-4">
              {confirmApply.overwriteKeys.map((k) => (
                <span
                  key={k}
                  className="text-[11px] font-medium bg-amber-50 text-amber-700 border border-amber-100 px-2 py-0.5 rounded-full"
                >
                  {k.replace(/_/g, " ")}
                </span>
              ))}
            </div>
            <div className="flex gap-2 mb-2">
              <button
                onClick={() => setConfirmApply(null)}
                className="flex-1 py-2.5 rounded-xl border border-gray-200 text-[13px] font-semibold text-gray-600 hover:bg-gray-50 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={() => doApply(confirmApply.data, confirmApply.topLevel, confirmApply.placeAddress, [])}
                className="flex-1 py-2.5 rounded-xl bg-activity text-white text-[13px] font-semibold hover:opacity-80 transition-colors"
              >
                Overwrite all
              </button>
            </div>
            <button
              onClick={() => doApply(confirmApply.data, confirmApply.topLevel, confirmApply.placeAddress, confirmApply.overwriteKeys)}
              className="w-full py-2 text-[12px] text-gray-500 hover:text-gray-700 transition-colors"
            >
              Apply new fields only (keep {confirmApply.overwriteKeys.length} existing)
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
