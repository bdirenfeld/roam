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
// - Whatever plays, plays once: the date is kept in localStorage and every
//   later open that day is quiet. A day when nothing applied is not marked,
//   so opening a journey later that day can still play its weather.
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
  type DailyFxKind, type WeatherFx,
} from "@/lib/dailyFx/pick";

const PLAYED_KEY = "roam:dailyFx:played";
const OFFER_EVENT = "roam:dailyfx-offer";

export interface DailyFxOffer {
  tripId: string;
  /** Today's weather for this journey, when the day on screen is today. */
  weather: WeatherFx | null;
}

// The day view can load before this has finished its own checks, so the last
// offer is kept as well as announced.
let lastOffer: DailyFxOffer | null = null;

/** Called by the day view: "this journey is open, and here is today's weather". */
export function offerDailyFx(offer: DailyFxOffer): void {
  lastOffer = offer;
  if (typeof window !== "undefined") window.dispatchEvent(new Event(OFFER_EVENT));
}

function playedToday(today: string): boolean {
  try { return window.localStorage.getItem(PLAYED_KEY) === today; } catch { return true; }
}
function markPlayed(today: string): void {
  try { window.localStorage.setItem(PLAYED_KEY, today); } catch { /* private mode: plays again, harmless */ }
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
    const start = (k: DailyFxKind, today: string) => {
      if (gone || busy.current || playedToday(today)) return;
      busy.current = true;
      markPlayed(today);
      setKind(k);
    };
    const consider = async () => {
      if (busy.current || document.visibilityState !== "visible") return;
      const today = localDateKey(new Date());
      if (playedToday(today)) return;
      const holiday = holidayFor(today);
      if (holiday) return start(holiday, today);
      const offer = lastOffer;
      if (!offer) return;
      const birthday = await tripHasBirthday(offer.tripId, today);
      const pick = pickDailyFx({ date: today, birthday, weather: offer.weather });
      if (pick) start(pick, today);
    };

    void consider();
    const again = () => void consider();
    window.addEventListener(OFFER_EVENT, again);
    document.addEventListener("visibilitychange", again);
    return () => {
      gone = true;
      window.removeEventListener(OFFER_EVENT, again);
      document.removeEventListener("visibilitychange", again);
    };
  }, []);

  if (!kind) return null;
  return <FxCanvas kind={kind} onDone={() => { busy.current = false; setKind(null); }} />;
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
