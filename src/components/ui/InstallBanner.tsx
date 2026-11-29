"use client";

// ── "Add Roam to home screen" (29 Nov 2026, mock approved) ────────────────
// The flow it serves: your own AI plans the trip through the connector and
// hands you the trip's link; the first time you land on one of your trips in
// the app, with it on screen, Roam asks. A website cannot install itself:
// Android (Chrome, Edge, Samsung) hands us its install prompt and "Yes" opens
// it, then the phone's own confirm is the only other tap. iPhone exposes no
// prompt, so the card shows Safari's own four taps: ⋯, Share, Add to Home
// Screen, Add. When and how often lives in lib/install/installPrompt (tested):
// trip screens only, never when already running from the home screen,
// "Later" waits 30 days, "Yes" ends it.

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { ASK_AFTER_MS, INSTALL_KEY, iosSafari, readState, shouldAsk, type InstallState } from "@/lib/install/installPrompt";
import { FUNNEL, funnelEvent } from "@/lib/funnel";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

function isStandalone(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function load(): InstallState {
  try { return readState(localStorage.getItem(INSTALL_KEY)); } catch { return { done: true }; /* private mode: never nag */ }
}
function save(s: InstallState) {
  try { localStorage.setItem(INSTALL_KEY, JSON.stringify(s)); } catch { /* private mode */ }
}

export default function InstallBanner() {
  const pathname = usePathname();
  const [mode, setMode] = useState<"android" | "ios" | null>(null);
  const promptEvent = useRef<InstallPromptEvent | null>(null);
  const [hasPrompt, setHasPrompt] = useState(false);

  // Hold Android's install prompt from the start (it can fire before a trip is
  // on screen), instead of letting the browser show its own mini-infobar.
  useEffect(() => {
    const onPrompt = (e: Event) => { e.preventDefault(); promptEvent.current = e as InstallPromptEvent; setHasPrompt(true); };
    const onInstalled = () => { save({ ...load(), done: true }); setMode(null); funnelEvent(FUNNEL.installAccepted); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => { window.removeEventListener("beforeinstallprompt", onPrompt); window.removeEventListener("appinstalled", onInstalled); };
  }, []);

  // Ask a beat after a trip screen arrives, so the trip is seen first.
  useEffect(() => {
    if (mode) { if (!shouldAsk({ path: pathname, standalone: false, state: {}, now: Date.now() })) setMode(null); return; }
    if (!shouldAsk({ path: pathname, standalone: isStandalone(), state: load(), now: Date.now() })) return;
    const ios = iosSafari(navigator.userAgent);
    if (!ios && !hasPrompt) return;
    const t = window.setTimeout(() => { setMode(ios ? "ios" : "android"); funnelEvent(FUNNEL.installShown); }, ASK_AFTER_MS);
    return () => window.clearTimeout(t);
  }, [pathname, hasPrompt, mode]);

  const later = () => {
    save({ ...load(), later: Date.now() });
    setMode(null);
    funnelEvent(FUNNEL.installLater);
  };

  const yes = async () => {
    const e = promptEvent.current;
    if (!e) return;
    await e.prompt();
    const choice = await e.userChoice.catch(() => ({ outcome: "dismissed" as const }));
    promptEvent.current = null;
    setHasPrompt(false);
    if (choice.outcome === "accepted") { save({ ...load(), done: true }); setMode(null); funnelEvent(FUNNEL.installAccepted); }
    else later();
  };

  if (!mode) return null;

  return (
    <div
      role="dialog"
      aria-label="Add Roam to home screen"
      className="md:hidden fixed left-3 right-3 z-[60] bg-white rounded-2xl shadow-sheet px-4 py-3.5"
      style={{ bottom: "calc(84px + env(safe-area-inset-bottom))", border: "1px solid rgba(26,26,46,0.10)" }}
    >
      <div className="flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element -- the app's own icon, 2 KB, as it will look on the home screen */}
        <img src="/icons/icon-192.png" alt="" width={40} height={40} className="w-10 h-10 rounded-[10px] shrink-0" />
        <p className="flex-1 text-[16px] font-semibold leading-tight" style={{ color: "#1A1A2E" }}>Add Roam to home screen</p>
        {mode === "ios" && (
          <button type="button" onClick={later} className="text-[14px] font-semibold px-1 py-2" style={{ color: "rgba(26,26,46,0.55)" }}>Later</button>
        )}
      </div>
      {mode === "android" ? (
        <div className="flex gap-2 mt-3">
          <button type="button" onClick={later} className="flex-1 h-11 rounded-full text-[14px] font-semibold active:opacity-80" style={{ background: "rgba(26,26,46,0.06)", color: "#1A1A2E" }}>
            Later
          </button>
          <button type="button" onClick={() => void yes()} className="flex-1 h-11 rounded-full text-[14px] font-semibold active:opacity-80" style={{ background: "#1A1A2E", color: "#F5F4F1" }}>
            Yes
          </button>
        </div>
      ) : (
        <ol className="flex flex-wrap items-center gap-x-0.5 gap-y-1.5 mt-3 list-none p-0" aria-label="In Safari">
          <Step label="More"><span aria-hidden="true" className="font-bold tracking-tight">•••</span></Step>
          <Arrow />
          <Step label="Share"><ShareIcon />Share</Step>
          <Arrow />
          <Step label="Add to Home Screen"><AddIcon />Add to Home Screen</Step>
          <Arrow />
          <Step label="Add">Add</Step>
        </ol>
      )}
    </div>
  );
}

function Step({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <li aria-label={label} className="flex items-center gap-1 rounded-lg px-1.5 py-1 text-[11.5px] font-semibold whitespace-nowrap" style={{ border: "1px solid #DEDCD5", background: "#FAF9F7", color: "#1A1A2E" }}>
      {children}
    </li>
  );
}
function Arrow() {
  return <li aria-hidden="true" className="text-[11px]" style={{ color: "rgba(26,26,46,0.45)" }}>→</li>;
}
function ShareIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7" /><polyline points="16 6 12 2 8 6" /><line x1="12" y1="2" x2="12" y2="15" />
    </svg>
  );
}
function AddIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="3" width="18" height="18" rx="4" /><line x1="12" y1="8" x2="12" y2="16" /><line x1="8" y1="12" x2="16" y2="12" />
    </svg>
  );
}
