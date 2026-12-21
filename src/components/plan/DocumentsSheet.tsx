"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { NESTED_SHEET_ATTR } from "@/components/ui/Overlay";
import type { Document } from "@/types/database";
import { createClient } from "@/lib/supabase/client";
import { isOffline, openFileStore, readIndex, savedFileUrl } from "@/lib/offline/fileCache";
import { useToast } from "@/components/ui/Toast";
import { useWalkthrough } from "@/components/onboarding/JourneyGuidanceContext";
import { useSheetDrag } from "@/hooks/useSheetDrag";
import FileViewer, { type ViewableFile } from "@/components/ui/FileViewer";
import { cardLabel, documentLabel, rowForCard, rowForDocument, type BookingFile } from "@/lib/booking/files";
import ToBookSection, { ReadingLine } from "./ToBookSection";
import GuidesSheet, { type GuideRow } from "./GuidesSheet";
import { guideCountLabel } from "@/lib/guides/guide";
import { listedOnce } from "@/lib/booking/attachFile";

// Bookings (6 Oct 2026 redesign, mock approved): for the owner, the three
// booking rows with each upload inside its own row (ToBookSection); for anyone
// else, the files they could always see, as a plain list. Two stores feed it:
// `documents` (uploaded through the sheet — a record, no file kept) and
// `card_attachments` (a real file on a card, opened in the viewer).

interface Props {
  tripId:  string;
  onClose: () => void;
  /** A row opened another screen. A host that sits on something else (Settings) closes that too. */
  onLeave?: () => void;
  /** Opens the host's file picker — the same parse → preview → cards flow. */
  onImport?: () => void;
  /** Adds a booking by hand: the host's upload sheet, opened empty. */
  onAddByHand?: () => void;
  /** A confirmation is being read: Bookings stays open and says so (27 Nov 2026). */
  reading?: boolean;
  readingLabel?: string;
}

// The kind an upload record names, for a file that matches no booking row.
const DOC_LABEL: Record<string, string> = {
  flight:     "Flight",
  hotel:      "Hotel",
  car_rental: "Car",
  restaurant: "Restaurant",
  activity:   "Activity",
};

const INK = "#1A1A2E";
const CAPTION = "rgba(26,26,46,0.62)";
const RULE = "rgba(26,26,46,0.10)";

type AttachmentRow = {
  id: string; card_id: string; file_name: string; file_type: string | null; file_url: string | null; file_path: string | null; created_at: string;
  cards: { details: Record<string, unknown> | null; places: { title: string | null; sub_type: string | null } | null } | null;
};

export default function DocumentsSheet({ tripId, onClose, onLeave = onClose, onImport, onAddByHand, reading, readingLabel }: Props) {
  const supabase = createClient();
  const { toast } = useToast();
  const listRef  = useRef<HTMLDivElement>(null);
  const drag     = useSheetDrag(onClose, listRef);

  const [docs,    setDocs]    = useState<Document[]>([]);
  // Files attached to the journey's cards (the card sheet's paperclip), each
  // placed in its booking row by its card.
  const [atts,    setAtts]    = useState<BookingFile[]>([]);
  const [viewing, setViewing] = useState<ViewableFile | null>(null);
  // Guides (6 Dec 2026): a row under Tours opens them (GuidesSheet).
  const [guides, setGuides] = useState<GuideRow[]>([]);
  const [showGuides, setShowGuides] = useState(false);
  const [loading, setLoading] = useState(true);
  // Owner (the booking rows) or not (the plain list); null until known.
  const [owner,   setOwner]   = useState<boolean | null>(null);
  // Owners only: guests see a plain list. An upload already made = known.
  useWalkthrough(owner ? "bookings" : null, { ready: !loading, used: docs.length + atts.length > 0 });

  // Scroll lock
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [onClose]);

  useEffect(() => {
    let off = false;
    supabase.from("trip_guides").select("*").eq("trip_id", tripId).order("created_at").then(({ data }) => { if (!off) setGuides((data ?? []) as GuideRow[]); }, () => {});
    return () => { off = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- supabase is a new client each render
  }, [tripId]);

  // Fetch both stores, newest first.
  useEffect(() => {
    let cancelled = false;
    const madeUrls: string[] = [];
    Promise.all([
      supabase.from("documents").select("*").eq("trip_id", tripId).order("created_at", { ascending: false }),
      supabase
        .from("card_attachments")
        .select("id, card_id, file_name, file_type, file_url, file_path, created_at, parse_status, cards(details, places(title, sub_type))")
        .eq("trip_id", tripId)
        .order("created_at", { ascending: false }),
    ]).then(async ([d, a]) => {
      if (cancelled) return;
      const allDocs = (d.data ?? []) as Document[];
      // card-attachments is a private bucket: the stored /object/public/ URL
      // never resolves ("Bucket not found" on the phone). Sign every path in
      // one call before the rows render, so each tap is a plain link — no
      // await in the gesture, which iOS Safari would block.
      // No signal (2 Dec 2026): the journey's file list saved with its files.
      const offline = isOffline() || !!a.error;
      const store = offline ? await openFileStore() : null;
      const allRows = (offline
        ? (store ? await readIndex(store, tripId) : [])
        : (a.data ?? [])) as unknown as AttachmentRow[];
      if (cancelled) return;
      const pathOf = (r: { file_path: string | null; file_url: string | null }) =>
        r.file_path ?? (r.file_url ? decodeURIComponent(r.file_url.split("/card-attachments/")[1] ?? "") : "") ?? "";
      // One entry per file (27 Nov 2026): an upload is now kept on each card it made.
      const once = listedOnce(
        allRows.map((r) => ({ r, path: pathOf(r), cardId: r.card_id, fileName: r.file_name })),
        allDocs.map((doc) => ({ doc, cardIds: doc.card_ids, fileName: doc.file_name })),
      );
      const rowsRaw = once.atts.map((x) => x.r);
      setDocs(once.docs.map((x) => x.doc));
      const paths = rowsRaw.map(pathOf).filter(Boolean);
      const signed = new Map<string, string>();
      if (paths.length && !offline) {
        const { data: urls } = await supabase.storage.from("card-attachments").createSignedUrls(paths, 3600).then((r) => r, () => ({ data: null }));
        for (const u of urls ?? []) if (u.signedUrl && u.path) signed.set(u.path, u.signedUrl);
      }
      // Anything not signed (offline, or the call failed): the phone's saved copy.
      for (const p of paths) {
        if (signed.has(p)) continue;
        const local = await savedFileUrl(p);
        if (local) { signed.set(p, local); madeUrls.push(local); }
      }
      if (cancelled) return;
      setAtts(
        rowsRaw.map((r) => {
          const card = r.cards ? { details: r.cards.details, place: r.cards.places } : null;
          return {
            id: r.id,
            source: "attachment" as const,
            fileName: r.file_name,
            url: signed.get(pathOf(r)) ?? null,
            type: r.file_type,
            row: rowForCard(card),
            label: cardLabel(card),
            detail: `on ${cardLabel(card) ?? "a card"}`,
            createdAt: r.created_at,
          };
        }),
      );
      setLoading(false);
    });
    return () => { cancelled = true; madeUrls.forEach((u) => URL.revokeObjectURL(u)); };
  }, [tripId, supabase]);

  // An upload record goes in its row too: it names the booking, holds no file.
  const files: BookingFile[] = [
    ...atts,
    ...docs.map((doc) => ({
      id: doc.id,
      source: "document" as const,
      fileName: doc.file_name,
      url: null,
      type: doc.file_type,
      row: rowForDocument(doc.document_type),
      label: documentLabel(doc.parsed_data),
      detail: DOC_LABEL[doc.document_type] ?? doc.document_type,
      createdAt: doc.created_at,
    })),
  ];
  const open = useCallback((f: BookingFile) => { if (f.url) setViewing({ url: f.url, name: f.fileName, type: f.type }); }, []);

  // Undoable for six seconds — the record comes back under its original id
  // (the cards it made were never touched).
  const removeDocument = useCallback(async (docId: string) => {
    const { error } = await supabase.from("documents").delete().eq("id", docId);
    if (error) { toast({ message: "Couldn't remove that upload. Try again." }); return; }
    let gone: Document | undefined;
    setDocs((prev) => { gone = prev.find((d) => d.id === docId); return prev.filter((d) => d.id !== docId); });
    toast({
      message: "Upload removed",
      undo: async () => {
        if (!gone) return;
        const g = gone;
        const { error: insErr } = await supabase.from("documents").insert({
          id: g.id, trip_id: g.trip_id, file_name: g.file_name, file_type: g.file_type,
          document_type: g.document_type, parsed_data: g.parsed_data, card_ids: g.card_ids,
          created_at: g.created_at,
        });
        if (insErr) { toast({ message: "Couldn't bring it back. Try again." }); return; }
        setDocs((prev) => (prev.some((d) => d.id === g.id) ? prev : [g, ...prev]));
      },
    });
  }, [supabase, toast]);

  return (
    <div
      {...NESTED_SHEET_ATTR}
      className="fixed inset-0 z-[70] flex items-end"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="absolute inset-0 bg-black/40 animate-in fade-in duration-200" />

      <div
        ref={drag.sheetRef}
        onTouchStart={drag.onTouchStart}
        onTouchMove={drag.onTouchMove}
        onTouchEnd={drag.onTouchEnd}
        onTouchCancel={drag.onTouchCancel}
        className="relative w-full max-w-mobile mx-auto bg-white rounded-t-2xl shadow-sheet max-h-[90dvh] flex flex-col animate-in slide-in-from-bottom duration-300"
        style={{ willChange: "transform" }}
      >
        {/* Drag handle. The sheet may take 90% of the screen (2 Dec 2026, Brennan: with the Tours row
            it was "too tall… hard to see everything" at 75%); it is only as tall as what it holds. */}
        <div className="flex justify-center pt-2.5 flex-shrink-0">
          <div className="w-9 h-[3px] rounded-full bg-gray-200" />
        </div>

        {/* The title, and a close for the computer. */}
        <div className="flex items-center justify-between px-5 pt-3 pb-2 flex-shrink-0">
          <h3 className="text-[17px] font-semibold" style={{ color: INK }}>Bookings</h3>
          <button
            onClick={onClose}
            className="relative w-7 h-7 rounded-full bg-gray-100 flex items-center justify-center hover:bg-gray-200 transition-colors"
            aria-label="Close"
          >
            {/* 44px to the finger (7 Oct 2026, phone harness): 8px out, inside
                the header's side padding and its 8px above the list. */}
            <span aria-hidden="true" data-testid="bookings-close-target" className="absolute -inset-2" />
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#6B7280" strokeWidth="2.5" strokeLinecap="round">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <div ref={listRef} className="flex-1 overflow-y-auto pb-6">
          {/* The owner's three rows, with the uploads inside them. Renders
              nothing for anyone else, and says which it is. */}
          <ToBookSection
            tripId={tripId}
            onLeave={onLeave}
            files={loading ? [] : files}
            onOpenFile={open}
            onImport={onImport}
            onAddByHand={onAddByHand}
            onRemoveDocument={removeDocument}
            onOwner={setOwner}
            reading={reading}
            readingLabel={readingLabel}
            extraRow={<GuidesRow guides={guides} onOpen={() => setShowGuides(true)} />}
          />
          {/* Everyone else: the files they always saw, as a plain list. */}
          {owner === false && !loading && (
            <div className="px-5" data-testid="bookings-files">
              {guides.length > 0 && <GuidesRow guides={guides} onOpen={() => setShowGuides(true)} />}
              {files.length === 0 ? (
                <p className="text-[13px] py-3" style={{ color: CAPTION }}>Nothing has been added yet.</p>
              ) : files.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  disabled={!f.url}
                  onClick={() => open(f)}
                  className="w-full text-left py-3 active:opacity-70"
                  style={{ borderTop: `1px solid ${RULE}` }}
                >
                  <span className="block text-[14px] font-medium truncate" style={{ color: INK }}>{f.fileName}</span>
                  <span className="block text-[12px] truncate" style={{ color: CAPTION }}>{f.detail}</span>
                </button>
              ))}
              {onImport && reading ? (
                <ReadingLine label={readingLabel} />
              ) : onImport && (
                <div className="text-center pt-3">
                  <button type="button" onClick={onImport} className="relative text-[13px] underline underline-offset-[3px] py-1.5" style={{ color: CAPTION }}>
                    <span aria-hidden="true" className="absolute -inset-y-1.5 inset-x-0" />
                    Upload a confirmation
                  </button>
                  {onAddByHand && (
                    <>
                      <span aria-hidden="true" className="mx-2 text-[13px]" style={{ color: CAPTION }}>·</span>
                      <button type="button" onClick={onAddByHand} className="relative text-[13px] underline underline-offset-[3px] py-1.5" style={{ color: CAPTION }}>
                        <span aria-hidden="true" className="absolute -inset-y-1.5 inset-x-0" />
                        Add one yourself
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      {viewing && <FileViewer file={viewing} onClose={() => setViewing(null)} />}
      {showGuides && <GuidesSheet tripId={tripId} owner={owner === true} guides={guides} onGuides={setGuides} onClose={() => setShowGuides(false)} />}
    </div>
  );
}

/** The Guides row (6 Dec 2026): under Tours for the owner, at the top of a guest's list. */
function GuidesRow({ guides, onOpen }: { guides: GuideRow[]; onOpen: () => void }) {
  const line = guides.length === 0
    ? "Tips from your cruise line or host"
    : guides.length === 1 ? `${guides[0].title} · ${guideCountLabel(guides[0].content)}` : guides.map((g) => g.title).join(", ");
  return (
    <div style={{ borderTop: `1px solid ${RULE}` }}>
      <div className="relative flex items-center">
        <span aria-hidden="true" className="-ml-[10px] w-11 h-11 grid place-items-center flex-shrink-0">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={INK} strokeWidth="1.8" strokeLinejoin="round"><path d="M3 5c3-1 6-1 9 1v14c-3-2-6-2-9-1zM21 5c-3-1-6-1-9 1v14c3-2 6-2 9-1z" /></svg>
        </span>
        <button type="button" onClick={onOpen} data-testid="bookings-guides-row" className="flex-1 min-w-0 flex items-center gap-2 py-[13px] pl-1.5 text-left active:opacity-70">
          <span className="flex-1 min-w-0">
            <span className="block text-[15px] font-semibold" style={{ color: INK }}>Guides</span>
            <span className="block text-[12.5px] mt-0.5 leading-snug truncate" style={{ color: CAPTION }}>{line}</span>
          </span>
          <span aria-hidden="true" className="text-[17px] flex-shrink-0" style={{ color: "rgba(26,26,46,0.40)" }}>›</span>
        </button>
      </div>
    </div>
  );
}
