"use client";

// Mounted once in the app layout. Opens Help for the doors outside a journey
// (avatar menu, Profile, the crash page's link) and keeps the unread dot.

import { useEffect, useState } from "react";
import HelpSheet from "./HelpSheet";
import { HELP_EVENT, HELP_SHEET_EVENT, setHelpUnread } from "@/lib/help/unread";
import { initMessenger, messengerStatus, openMessenger } from "@/lib/help/messenger";

const EVERY = 5 * 60 * 1000;
/** How long after the app opens the Help messenger starts, so it doesn't slow the first screen. */
export const HELP_START_DELAY_MS = 3000;

export default function HelpHost() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let last = 0;
    const check = () => {
      // Once the messenger runs, it keeps the dot itself.
      if (messengerStatus() !== "off" || document.visibilityState === "hidden" || Date.now() - last < EVERY) return;
      last = Date.now();
      fetch("/api/help?unread=1").then((r) => (r.ok ? r.json() : null)).then((j: { unread?: number } | null) => {
        if (typeof j?.unread === "number") setHelpUnread(j.unread);
      }).catch(() => { /* the dot waits */ });
    };
    // The door waits to learn which system this person has: the messenger
    // (their past conversations first), or Roam's own chat. Never a guess.
    const show = () => { void openMessenger("messages").then((ok) => { if (!ok) setOpen(true); }); };
    // Roam's own dot is only for Roam's own chat; the messenger keeps the dot itself.
    // Started once the screen has loaded (20 Dec 2026, speed): its script and four
    // calls used to compete with the app's own first screen. A door opened before
    // then starts it at once (openMessenger), so nothing waits longer than before.
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
    const start = () => { void initMessenger().then((ok) => { if (!ok) check(); }); };
    const later = window.setTimeout(() => { if (w.requestIdleCallback) w.requestIdleCallback(start, { timeout: 3000 }); else start(); }, HELP_START_DELAY_MS);
    // Back from Walkthroughs: the sheet itself, so the messages and videos are one tap away again.
    const sheet = () => setOpen(true);
    window.addEventListener(HELP_SHEET_EVENT, sheet);
    window.addEventListener(HELP_EVENT, show);
    document.addEventListener("visibilitychange", check);
    const url = new URL(window.location.href);
    if (url.searchParams.get("help")) {
      show();
      url.searchParams.delete("help");
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    }
    return () => {
      window.clearTimeout(later);
      window.removeEventListener(HELP_SHEET_EVENT, sheet);
      window.removeEventListener(HELP_EVENT, show);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);
  return open ? <HelpSheet onClose={() => setOpen(false)} /> : null;
}
