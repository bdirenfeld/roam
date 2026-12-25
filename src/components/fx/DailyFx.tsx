"use client";

// ── The once-a-day animation: when it plays ───────────────────────────────
// On a phone, the first open of the day plays one short animation over the
// whole app, then gets out of the way (Brennan, 6 Dec 2026). The rules for
// WHICH one are lib/dailyFx/pick.ts; the drawing is ./engine.js.
//
// - A holiday plays as soon as the app is open, on any screen.
// - A birthday and the weather need a journey, so the day view offers them
//   (offerDailyFx below): a traveller's birthday on any day of that journey,
//   the weather only when the day on screen is today.
// - Once per kind, per journey, per day (6 Dec 2026, Brennan): a journey plays
//   its weather the first time it is opened that day, and again only if the
//   weather has become a different kind since (sun, then the 3pm storm). The
//   weather is read at the hour it plays, from the forecast the day view
//   offers. A holiday plays once for the whole app. Opening the forecast does
//   NOT replay it: it would cover the forecast he just opened. What played is kept in localStorage
//   (lib/dailyFx/pick readPlayed / markScope). Nothing applied = nothing kept.
// - It starts a beat after the screen opens (START_DELAY_MS), not mid-draw.
// - The canvas never takes a tap. Touching the screen fades it out early and
//   the tap still lands on what is underneath.
// - `?dailyfx=<kind>` on any app address plays that one now, on any device,
//   without marking the day. It is how each one gets looked at before its day.
//
// Nothing here renders until an effect has run, so the server and the first
// client render agree (CLAUDE.md: what renders must never depend on window).

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { createFx } from "./engine";
import {
  DAILY_FX_KINDS, holidayFor, isBirthday, localDateKey, pickDailyFx,
  readPlayed, playScope, alreadyPlayed, markScope, replayKind, START_DELAY_MS,
  weatherFx, type DailyFxKind, type FxWeather,
} from "@/lib/dailyFx/pick";

const PLAYED_KEY = "roam:dailyFx:played";
const OFFER_EVENT = "roam:dailyfx-offer";
const PLAYED_EVENT = "roam:dailyfx-played";
const REPLAY_EVENT = "roam:dailyfx-replay";

// The play button on the day's map (25 Dec 2026): it asks for one more play of
// what already played today. Nothing is marked; the note is as it was.
let replayAsk: DailyFxKind | null = null;
export function replayDailyFx(kind: DailyFxKind): void {
  replayAsk = kind;
  if (typeof window !== "undefined") window.dispatchEvent(new Event(REPLAY_EVENT));
}

/** What the play button would bring back on this day of this journey; null = no button. */
export function useReplayKind(tripId: string, dayDate: string): DailyFxKind | null {
  const [kind, setKind] = useState<DailyFxKind | null>(null);
  useEffect(() => {
    const read = () => {
      try {
        const today = localDateKey(new Date());
        setKind(replayKind(readPlayed(window.localStorage.getItem(PLAYED_KEY), today), tripId, dayDate === today));
      } catch { setKind(null); }
    };
    read();
    window.addEventListener(PLAYED_EVENT, read);
    document.addEventListener("visibilitychange", read);
    return () => {
      window.removeEventListener(PLAYED_EVENT, read);
      document.removeEventListener("visibilitychange", read);
    };
  }, [tripId, dayDate]);
  return kind;
}

export interface DailyFxOffer {
  tripId: string;
  /** Today's forecast for this journey, when the day on screen is today. */
  today: FxWeather | null;
}

// The day view can load before this has finished its own checks, so the last
// offer is kept as well as announced.
let lastOffer: DailyFxOffer | null = null;

/** Called by the day view: "this journey is open, and here is today's weather". */
export function offerDailyFx(offer: DailyFxOffer): void {
  lastOffer = offer;
  if (typeof window !== "undefined") window.dispatchEvent(new Event(OFFER_EVENT));
}

function played(today: string, scope: string): boolean {
  try { return alreadyPlayed(readPlayed(window.localStorage.getItem(PLAYED_KEY), today), scope); } catch { return true; }
}
function markPlayed(today: string, scope: string): void {
  try {
    const p = readPlayed(window.localStorage.getItem(PLAYED_KEY), today);
    window.localStorage.setItem(PLAYED_KEY, JSON.stringify(markScope(p, scope)));
  } catch { /* private mode: plays again, harmless */ }
}

/** One lookup per journey per day; a failure counts as "no birthday". */
const birthdayByTrip = new Map<string, Promise<boolean>>();
function tripHasBirthday(tripId: string, today: string): Promise<boolean> {
  const key = `${tripId}:${today}`;
  let hit = birthdayByTrip.get(key);
  if (!hit) {
    hit = (async () => {
      try {
        const { data } = await createClient().from("people").select("birthdate").eq("trip_id", tripId);
        return isBirthday((data ?? []).map((p: { birthdate: string | null }) => p.birthdate), today);
      } catch {
        return false;
      }
    })();
    birthdayByTrip.set(key, hit);
  }
  return hit;
}

function isPhoneBrowser(): boolean {
  return /Mobi|iPhone|iPod|Android.*Mobile/i.test(navigator.userAgent);
}

export default function DailyFx() {
  const [kind, setKind] = useState<DailyFxKind | null>(null);
  const busy = useRef(false);

  // Decide. Runs on open, when the app comes back to the front, and whenever
  // the day view makes an offer.
  useEffect(() => {
    const forced = new URLSearchParams(window.location.search).get("dailyfx") as DailyFxKind | null;
    if (forced && DAILY_FX_KINDS.includes(forced)) {
      busy.current = true;
      setKind(forced);
      return;
    }
    if (!isPhoneBrowser()) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

    let gone = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    // A beat after the screen opens, and only if it is still that screen.
    const start = (k: DailyFxKind, today: string, scope: string, tripId: string | null) => {
      if (gone || busy.current || timer || played(today, scope)) return;
      timer = setTimeout(() => {
        timer = null;
        if (gone || busy.current || document.visibilityState !== "visible" || played(today, scope)) return;
        if (scope !== "app" && lastOffer?.tripId !== tripId) return; // moved to another journey meanwhile
        busy.current = true;
        markPlayed(today, scope);
        setKind(k);
      }, START_DELAY_MS);
    };
    const consider = async () => {
      if (busy.current || document.visibilityState !== "visible") return;
      const today = localDateKey(new Date());
      const holiday = holidayFor(today);
      if (holiday) return start(holiday, today, "app", null);
      const offer = lastOffer;
      if (!offer) return;
      const birthday = await tripHasBirthday(offer.tripId, today);
      const weather = offer.today ? weatherFx(offer.today, new Date().getHours()) : null;
      const pick = pickDailyFx({ date: today, birthday, weather });
      const scope = pick ? playScope(today, offer.tripId, pick) : null;
      if (pick && scope) start(pick, today, scope, offer.tripId);
    };

    void consider();
    const again = () => void consider();
    window.addEventListener(OFFER_EVENT, again);
    document.addEventListener("visibilitychange", again);
    return () => {
      gone = true;
      if (timer) clearTimeout(timer);
      window.removeEventListener(OFFER_EVENT, again);
      document.removeEventListener("visibilitychange", again);
    };
  }, []);

  // The play button: once more, whatever the device, and nothing is marked.
  useEffect(() => {
    const replay = () => {
      if (busy.current || !replayAsk) return;
      busy.current = true;
      setKind(replayAsk);
    };
    window.addEventListener(REPLAY_EVENT, replay);
    return () => window.removeEventListener(REPLAY_EVENT, replay);
  }, []);

  if (!kind) return null;
  // The button appears once the animation has ended, not under it.
  return <FxCanvas kind={kind} onDone={() => { busy.current = false; setKind(null); window.dispatchEvent(new Event(PLAYED_EVENT)); }} />;
}

/** The canvas itself: plays `kind` once (or holds one frame when `at` is given). */
export function FxCanvas({ kind, at, onDone }: { kind: DailyFxKind; at?: number; onDone?: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const size = () => ({ width: window.innerWidth, height: window.innerHeight, dpr: window.devicePixelRatio || 1 });
    const fx = createFx(cv, size());
    const frozen = typeof at === "number";
    if (frozen) fx.still(kind, at);
    else fx.play(kind, () => done.current?.());

    const skip = () => fx.skip();
    const resize = () => { fx.resize(size()); if (frozen) fx.still(kind, at); };
    if (!frozen) window.addEventListener("pointerdown", skip, { capture: true, passive: true });
    window.addEventListener("resize", resize);
    return () => {
      window.removeEventListener("pointerdown", skip, { capture: true });
      window.removeEventListener("resize", resize);
      fx.stop();
    };
  }, [kind, at]);

  return (
    <canvas
      ref={ref}
      aria-hidden
      // Above every sheet and menu, and never in the way of a tap.
      style={{ position: "fixed", inset: 0, width: "100vw", height: "100dvh", zIndex: 2147483000, pointerEvents: "none" }}
    />
  );
}
