"use client";

// Journeys, drawn from the phone's list (20 Dec 2026, phone-first step 2).

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { arrange, type Arranged } from "@/lib/trips/arrange";
import { journeysAt, journeysHere, journeysVersion, onJourneys, refreshJourneys, takeJourneys, type Journeys } from "@/lib/offline/journeys";
import { FRESH_MS } from "@/lib/offline/tripSync";
import { useFreshPage } from "@/hooks/useFreshPage";
import { NO_HOME_LNG } from "@/lib/world/globeMap";
import { createClient } from "@/lib/supabase/client";
import { worldPins } from "@/lib/world/pins";
import { leaveGlobe, warmGlobe } from "@/lib/world/warmGlobe";
import JourneysView from "./JourneysView";

interface Props {
  data: Journeys;
  /** The server's sections, for the first drawing: this phone's date can differ from the server's. */
  arranged?: Arranged;
  phone: boolean;
  /** When the server was asked. 0: it did not answer. */
  servedAt: number;
}

export default function JourneysHost({ data, arranged, phone, servedAt }: Props) {
  const [live, setLive] = useState(!arranged);
  const version = useSyncExternalStore(onJourneys, journeysVersion, () => 0);
  useEffect(() => {
    if (servedAt) takeJourneys(data, servedAt);
    setLive(true);
  }, [data, servedAt]);
  useEffect(() => {
    // Drawn from the phone, or from a page the phone had kept: ask the server now.
    if (!arranged || Date.now() - servedAt > FRESH_MS) void refreshJourneys();
    const back = () => { if (document.visibilityState === "visible" && Date.now() - journeysAt() > FRESH_MS) void refreshJourneys(); };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const shown = useMemo(() => {
    const here = live ? journeysHere() ?? data : data;
    return { data: here, arranged: live || !arranged ? arrange(here, phone) : arranged };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, version, data, arranged, phone]);
  // The world map behind the globe button, ready before the tap: its page, and the globe drawn unseen
  // (lib/world/warmGlobe). A list kept from before home_lng was on it says nothing: wait for the next.
  useFreshPage("/world");
  const { profile, trips, userId } = shown.data;
  const homeLng = !profile ? NO_HOME_LNG : profile.home_lng === undefined ? undefined : profile.home_lng ?? NO_HOME_LNG;
  useEffect(() => leaveGlobe, []);
  useEffect(() => {
    if (homeLng === undefined) return;
    return warmGlobe(homeLng, {
      phone, token: process.env.NEXT_PUBLIC_MAPBOX_TOKEN,
      load: () => import("mapbox-gl"),
      pins: async () => {
        const db = createClient();
        const [wish, been] = await Promise.all([
          db.from("wishlist_destinations").select("id, name, lat, lng").eq("user_id", userId),
          db.from("been_places").select("id, name, lat, lng").eq("user_id", userId),
        ]);
        return worldPins(trips, wish.data ?? [], profile ? { lat: profile.home_lat ?? null, lng: profile.home_lng ?? null } : null, been.data ?? []);
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [homeLng, phone]);
  return <JourneysView data={shown.data} arranged={shown.arranged} phone={phone} />;
}
