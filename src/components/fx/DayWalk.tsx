"use client";

/**
 * Plays one step of the phone's day walk (lib/fx/dayWalk): this day's pins
 * drop in, a short hold, then the next planned day opens. After the last day,
 * a pause, the ending, and back to the first planned day. A tap anywhere skips
 * straight to the ending.
 */
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { dropPins, pauseBeforeEnd } from "@/lib/fx/pinDrop";
import { loadWalk, clearWalk, stepFor, walkTiming } from "@/lib/fx/dayWalk";
import { playPlanEnd } from "@/components/fx/PlanEndFx";

// Effects mounted right now (React runs them twice in development).
let alive = 0;

export default function DayWalk({ tripId, dayId }: { tripId: string; dayId: string }) {
  const router = useRouter();
  useEffect(() => {
    const walk = loadWalk();
    const i = stepFor(walk, tripId, dayId);
    if (!walk || i === null) return;
    let stopped = false;
    let moving = false;
    alive++;
    const last = i === walk.steps.length - 1;
    const full = { kind: "full" } as unknown as Parameters<typeof router.prefetch>[1];
    if (!last) router.prefetch(`/trips/${tripId}/days/${walk.steps[i + 1].dayId}`, full);

    const finish = () => {
      clearWalk();
      playPlanEnd(walk.words);
      if (walk.steps[0].dayId !== dayId) router.replace(`/trips/${tripId}/days/${walk.steps[0].dayId}`);
    };
    // A tap skips to the ending, and that tap does nothing else.
    const swallow = (e: Event) => { e.stopPropagation(); e.preventDefault(); window.removeEventListener("click", swallow, true); };
    const skip = () => {
      if (stopped) return;
      stopped = true;
      window.addEventListener("click", swallow, true);
      setTimeout(() => window.removeEventListener("click", swallow, true), 600);
      finish();
    };
    window.addEventListener("pointerdown", skip, true);

    const t = walkTiming(walk.steps.length);
    void (async () => {
      await dropPins(walk.steps[i].items, { flightMs: t.flightMs, spreadMs: t.spreadMs });
      await new Promise((r) => setTimeout(r, t.holdMs));
      if (stopped) return;
      if (!last) { moving = true; router.replace(`/trips/${tripId}/days/${walk.steps[i + 1].dayId}`); return; }
      await pauseBeforeEnd();
      if (stopped) return;
      stopped = true;
      finish();
    })();
    return () => {
      // Left mid-walk some other way: the walk ends, it never resumes later.
      const left = !stopped && !moving;
      alive--;
      if (left) setTimeout(() => { if (alive === 0) clearWalk(); }, 50);
      stopped = true;
      window.removeEventListener("pointerdown", skip, true);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tripId, dayId]);
  return null;
}
