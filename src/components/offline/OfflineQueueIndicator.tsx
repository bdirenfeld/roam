"use client";

// ── "3 changes will sync" ─────────────────────────────────────────────────
//
// The honest bit of the offline story. Mounted once in the app layout, not per
// screen, so it is the same pill wherever you are in the journey.
//
// It appears only when there is something to say (6 Oct 2026, Brennan: "I don't
// want that sync message there unless it has to be"):
//   - offline                      → "Offline · saved on this phone"
//   - online, a change still waiting after STUCK_MS → "A change hasn't saved yet · Try again"
//   - a queued write was refused   → what was lost, once, plainly
// Online with a queue that is simply draining: nothing — it retries quietly.
// and disappears the moment the queue drains. No badge, no spinner, no
// permanent "offline mode" chrome.

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CloudSlash, ArrowsClockwise, WarningCircle, X } from "@phosphor-icons/react";
import {
  dismissFailures,
  getState,
  subscribe,
  type QueueFailure,
  type QueueState,
} from "@/lib/offline/writeQueue";
import { flushQueue, startAutoSync } from "@/lib/offline/queuedWrite";
import { stuckCount } from "@/lib/offline/stuck";

const EMPTY: QueueState = { pending: [], failures: [], syncing: false };

/** Column names, in the words the app uses for them. */
const FIELD_LABELS: Record<string, string> = {
  confirmed: "confirmed",
  start_time: "time",
  end_time: "time",
  position: "order",
  details: "details",
  day_id: "day",
  status: "status",
  place_id: "linked place",
};

// "Couldn't save a change to a place's time. Please set it again." — one
// sentence that says what to do, in the app's words: a card is a place to the
// traveller (6 Oct 2026, delight audit; was "A card's start time could not be
// saved." plus a line about the server refusing it).
const NOUNS: Record<string, string> = { cards: "place", trips: "journey", days: "day" };

export function describeFailure(failure: Pick<QueueFailure, "table" | "payload">): string {
  const fields = Array.from(new Set(Object.keys(failure.payload ?? {}).map((k) => FIELD_LABELS[k] ?? k.replace(/_/g, " "))));
  const noun = NOUNS[failure.table] ?? failure.table.replace(/s$/, "");
  if (!fields.length) return `Couldn't save a change to a ${noun}. Please make it again.`;
  return `Couldn't save a change to a ${noun}'s ${fields.join(", ")}. Please set it again.`;
}

export default function OfflineQueueIndicator() {
  const router = useRouter();
  const [state, setState] = useState<QueueState>(EMPTY);
  const [online, setOnline] = useState(true);
  const hadPending = useRef(false);
  const [now, setNow] = useState(() => Date.now());
  // Re-check age once a minute, so "hasn't saved yet" can appear without another event.
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 60_000); return () => window.clearInterval(t); }, []);

  // Queue state lives in localStorage, which does not exist on the server —
  // read it after mount, then follow it.
  useEffect(() => {
    setState(getState());
    const unsubscribe = subscribe(setState);
    const stopSync = startAutoSync();
    return () => {
      unsubscribe();
      stopSync();
    };
  }, []);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  // When the queue empties, the service worker's page cache is still holding
  // the payload the server sent BEFORE the sync — so a later reload offline
  // would show pre-sync values with nothing left in the overlay to correct
  // them. One refresh re-fetches the RSC payload, which the worker re-caches.
  // Client state is preserved across a refresh, so nothing on screen jumps.
  useEffect(() => {
    const pendingNow = state.pending.length > 0;
    // A day drawn from the phone's copy asks for itself (components/day/DayHost).
    if (hadPending.current && !pendingNow && window.dispatchEvent(new Event("roam:synced", { cancelable: true }))) router.refresh();
    hadPending.current = pendingNow;
  }, [state.pending.length, router]);

  const onDismiss = useCallback(() => dismissFailures(), []);

  const count = state.pending.length;
  const failures = state.failures;
  const stuck = online ? stuckCount(state.pending, now) : 0;
  if (failures.length === 0 && online && stuck === 0) return null;

  return (
    <div
      className="fixed z-[65] left-4 right-4 bottom-[84px] flex flex-col items-center gap-2 pointer-events-none md:left-auto md:right-6 md:bottom-6 md:items-end"
      role="status"
      aria-live="polite"
    >
      {failures.length > 0 && (
        <div
          className="pointer-events-auto w-full md:w-[340px] rounded-xl bg-white px-3.5 py-3 flex items-start gap-2.5 animate-in fade-in"
          style={{
            border: "1px solid rgba(196,98,45,0.30)",
            boxShadow: "0 8px 30px rgba(26,26,46,0.14)",
          }}
        >
          <WarningCircle size={16} weight="light" className="mt-[1px] flex-shrink-0" color="#B0541F" />
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-medium leading-snug text-activity">
              {failures.length === 1
                ? "One change was not saved"
                : `${failures.length} changes were not saved`}
            </p>
            <ul className="mt-1 space-y-0.5">
              {failures.slice(-3).map((f) => (
                <li key={f.id} className="text-[11px] leading-snug text-activity/60">
                  {describeFailure(f)}
                </li>
              ))}
            </ul>
          </div>
          <button
            onClick={onDismiss}
            aria-label="Dismiss"
            className="flex-shrink-0 -mr-1 -mt-1 p-1 rounded-md text-activity/40 hover:text-activity hover:bg-[rgba(26,26,46,0.05)] transition-colors"
          >
            <X size={13} weight="light" />
          </button>
        </div>
      )}

      {!online && (
        <div
          className="pointer-events-none inline-flex items-center gap-1.5 rounded-full bg-white pl-2.5 pr-3 py-1.5 animate-in fade-in"
          style={{ border: "1px solid rgba(26,26,46,0.12)", boxShadow: "0 4px 16px rgba(26,26,46,0.10)" }}
        >
          <CloudSlash size={13} weight="light" color="#1A1A2E" />
          <span className="text-[11px] font-medium leading-none text-activity/70">
            {count > 0 ? "Offline · saved on this phone" : "Offline"}{/* was "changes will sync" (6 Oct 2026, delight audit) */}
          </span>
        </div>
      )}

      {stuck > 0 && (
        <button
          type="button"
          onClick={() => { setNow(Date.now()); void flushQueue(); }}
          className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full bg-white pl-2.5 pr-3 py-1.5 animate-in fade-in"
          style={{ border: "1px solid rgba(26,26,46,0.12)", boxShadow: "0 4px 16px rgba(26,26,46,0.10)" }}
        >
          <ArrowsClockwise size={13} weight="light" className={state.syncing ? "animate-spin" : undefined} color="#1A1A2E" />
          <span className="text-[11px] font-medium leading-none text-activity/70">
            {stuck === 1 ? "A change hasn’t saved yet" : `${stuck} changes haven’t saved yet`}{" · "}<span className="underline underline-offset-2">Try again</span>
          </span>
        </button>
      )}
    </div>
  );
}
