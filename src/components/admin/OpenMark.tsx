"use client";

import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";

const KEY = "roam-opened", GAP = 30 * 60 * 1000;

/** Counts a visit (app_opens, migration 041): opening Roam, or coming back to it after half an hour. Waits, so it never slows the first screen. */
export default function OpenMark() {
  useEffect(() => {
    let timer = 0;
    const mark = () => {
      if (document.visibilityState === "hidden") return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        try {
          if (Date.now() - Number(sessionStorage.getItem(KEY) ?? 0) < GAP) return;
          sessionStorage.setItem(KEY, String(Date.now()));
        } catch { return; }
        createClient().rpc("mark_open").then(() => {}, () => { /* offline: this visit isn't counted */ });
      }, 5000);
    };
    mark();
    document.addEventListener("visibilitychange", mark);
    return () => { window.clearTimeout(timer); document.removeEventListener("visibilitychange", mark); };
  }, []);
  return null;
}
