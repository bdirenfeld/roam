"use client";

// Journeys, drawn from the phone's list (20 Dec 2026, phone-first step 2).

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { arrange, type Arranged } from "@/lib/trips/arrange";
import { journeysAt, journeysHere, journeysVersion, onJourneys, refreshJourneys, takeJourneys, type Journeys } from "@/lib/offline/journeys";
import { FRESH_MS } from "@/lib/offline/tripSync";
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
  return <JourneysView data={shown.data} arranged={shown.arranged} phone={phone} />;
}
