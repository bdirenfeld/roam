"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import type { TripSync } from "@/lib/offline/tripSync";
import { askSettings } from "@/lib/offline/settingsCopy";

/** Once the screen is up and quiet: what Settings needs, so it opens at once and with no signal. */
const SETTINGS_AFTER_MS = 2500;

/** A screen drawn from the phone's copy of a trip: redrawn when it changes, kept right while shown. */
export function useTripSync(sync: TripSync, servedAt: number) {
  const { copy } = sync;
  const router = useRouter();
  const version = useSyncExternalStore(copy.subscribe, () => copy.version, () => 0);
  // The trip is no longer theirs to read: the server decides where they go.
  useEffect(() => sync.attach(() => router.refresh()), [sync, router]);
  useEffect(() => {
    if (sync.readOnly || sync.askedSettings) return;
    const t = setTimeout(() => {
      if (navigator.onLine === false) return;
      sync.askedSettings = true;
      void askSettings(sync.id).catch(() => undefined);
      void import("@/components/trip/TripSettingsClient").catch(() => undefined);
    }, SETTINGS_AFTER_MS);
    return () => clearTimeout(t);
  }, [sync]);
  // The page came again from the server (Plan my trip, trip settings): the other days may have changed too.
  const served = useRef(servedAt);
  useEffect(() => { if (served.current !== servedAt) { served.current = servedAt; void sync.refresh(); } }, [servedAt, sync]);
  return { copy, version };
}
