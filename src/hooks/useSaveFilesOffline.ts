"use client";

// Boarding passes and booking files kept on the phone (2 Dec 2026, offline).
// Beside useSaveDaysOffline: a few seconds after an upcoming journey's day opens
// online, every pass and attachment on the journey is copied into Cache Storage,
// with the list of attachment rows. Rules and storage: lib/offline/fileCache.

import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";
import { localDate } from "@/lib/isSameLocalDay";
import { isUpcoming } from "@/lib/offline/saveDays";
import {
  dueToSave, openFileStore, passesOf, pathsToSave, saveFiles, saveIndex, savedFilesKey,
  type IndexedAttachment,
} from "@/lib/offline/fileCache";

export const SAVE_FILES_DELAY_MS = 6000;
/** The Bookings sheet's select, so the saved list reads the same offline. */
export const ATTACHMENT_SELECT = "id, card_id, file_name, file_type, file_url, file_path, created_at, parse_status, cards(details, places(title, sub_type))";

function store(): Storage | null {
  try { return window.localStorage; } catch { return null; }
}

export function useSaveFilesOffline(
  tripId: string,
  start: string | null | undefined,
  end: string | null | undefined,
  enabled: boolean,
) {
  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;
    if (!isUpcoming(start, end, localDate(new Date()))) return;
    let off = false;
    const timer = setTimeout(async () => {
      try {
        if (!navigator.onLine) return;
        const ls = store();
        if (!ls) return;
        const raw = ls.getItem(savedFilesKey(tripId));
        const last = raw === null ? null : Number(raw);
        const now = Date.now();
        if (!dueToSave(Number.isFinite(last) ? last : null, now)) return;
        const files = await openFileStore();
        if (!files || off) return;
        const supabase = createClient();
        const [cards, atts] = await Promise.all([
          supabase.from("cards").select("details").eq("trip_id", tripId).not("archived", "is", true).not("details->travellers", "is", null),
          supabase.from("card_attachments").select(ATTACHMENT_SELECT).eq("trip_id", tripId).order("created_at", { ascending: false }),
        ]);
        if (off || cards.error || atts.error) return;
        const rows = (atts.data ?? []) as unknown as IndexedAttachment[];
        await saveIndex(files, tripId, rows);
        await saveFiles(
          files,
          pathsToSave(passesOf((cards.data ?? []) as { details: unknown }[]), rows),
          async (paths) => {
            const { data } = await supabase.storage.from("card-attachments").createSignedUrls(paths, 600);
            const m = new Map<string, string>();
            for (const u of data ?? []) if (u.signedUrl && u.path) m.set(u.path, u.signedUrl);
            return m;
          },
          (url) => fetch(url),
        );
        ls.setItem(savedFilesKey(tripId), String(now));
      } catch {
        // No cache, no storage, a failed query: the files open online as before.
      }
    }, SAVE_FILES_DELAY_MS);
    return () => { off = true; clearTimeout(timer); };
  }, [tripId, start, end, enabled]);
}
