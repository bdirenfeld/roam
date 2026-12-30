"use client";

import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";
import { BEAT_MS, screenName } from "@/lib/visits/screen";

/**
 * Keeps the person's visit (app_visits, migration 048): tells the database which kind of screen is open when it
 * changes, and nudges the visit once a minute while Roam is in front, so a visit has a true length. Nothing is
 * sent while Roam is in the background; offline, the nudge is simply lost. Waits, so it never slows the first screen.
 */
export default function VisitMark() {
  useEffect(() => {
    let last = "", wait = 0;
    const beat = () => {
      if (document.visibilityState === "hidden") return;
      // Screens drawn on the phone change the address without telling Next, so the address is read each time.
      const now = screenName(window.location.pathname), screen = now === last ? null : now;
      last = now;
      createClient().rpc("mark_visit", { screen }).then(() => {}, () => { /* offline: this minute isn't counted */ });
    };
    wait = window.setTimeout(beat, 5000);
    const every = window.setInterval(beat, BEAT_MS);
    const back = () => { if (document.visibilityState === "visible") beat(); };
    document.addEventListener("visibilitychange", back);
    return () => { window.clearTimeout(wait); window.clearInterval(every); document.removeEventListener("visibilitychange", back); };
  }, []);
  return null;
}
