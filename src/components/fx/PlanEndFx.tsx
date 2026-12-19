"use client";

// ── The Plan my trip ending: when it plays ────────────────────────────────
// Plan my trip calls playPlanEnd() once its cards are in; this, mounted once
// in the app layout, plays one of the six endings over the whole screen
// (lib/planEnd/words.ts says which and what it says; ./planEnd.js draws it).
// - A beat after the cards land (START_MS), so the plan is on screen first.
// - Never the same ending twice in a row (the last is kept in localStorage).
// - The canvas never takes a tap: touching fades it early and the tap lands.
// - Not with "reduce motion" on.
// - `?planend=<kind>` on any app address plays that one now with a sample
//   trip, on any device: how each is looked at without planning a trip
//   (/dev/fx?kind=planend&planend=board in `next dev`, no account needed).

import { useEffect, useRef, useState } from "react";
import { createPlanEnd } from "./planEnd";
import { PLAN_END_KINDS, pickPlanEnd, planEndWords, type PlanEndKind, type PlanEndWords } from "@/lib/planEnd/words";

const EVENT = "roam:plan-end";
const LAST_KEY = "roam:planEnd:last";
const START_MS = 700;

/** Called by Plan my trip once its cards are saved. */
export function playPlanEnd(words: PlanEndWords): void {
  if (typeof window === "undefined") return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  window.setTimeout(() => window.dispatchEvent(new CustomEvent<PlanEndWords>(EVENT, { detail: words })), START_MS);
}

function nextKind(): PlanEndKind {
  let last: string | null = null;
  try { last = window.localStorage.getItem(LAST_KEY); } catch { /* private mode */ }
  const k = pickPlanEnd(last);
  try { window.localStorage.setItem(LAST_KEY, k); } catch { /* private mode */ }
  return k;
}

export default function PlanEndFx() {
  const [run, setRun] = useState<{ kind: PlanEndKind; words: PlanEndWords; n: number } | null>(null);

  useEffect(() => {
    const forced = new URLSearchParams(window.location.search).get("planend") as PlanEndKind | null;
    if (forced && PLAN_END_KINDS.includes(forced)) {
      setRun({ kind: forced, n: 0, words: planEndWords({ title: "Italy 2027", start_date: "2027-07-25", end_date: "2027-08-09" }, ["Valle d'Itria", "Salento"]) });
    }
    const on = (e: Event) => {
      const words = (e as CustomEvent<PlanEndWords>).detail;
      if (!words?.title && !words?.dates) return;
      setRun((r) => ({ kind: nextKind(), words, n: (r?.n ?? 0) + 1 }));
    };
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);

  if (!run) return null;
  return <PlanEndCanvas key={run.n} kind={run.kind} words={run.words} onDone={() => setRun(null)} />;
}

function PlanEndCanvas({ kind, words, onDone }: { kind: PlanEndKind; words: PlanEndWords; onDone: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const size = () => ({ width: window.innerWidth, height: window.innerHeight, dpr: window.devicePixelRatio || 1 });
    const fx = createPlanEnd(cv, size());
    fx.play(kind, words, () => done.current());
    const skip = () => fx.skip();
    const resize = () => fx.resize(size());
    window.addEventListener("pointerdown", skip, { capture: true, passive: true });
    window.addEventListener("resize", resize);
    return () => {
      window.removeEventListener("pointerdown", skip, { capture: true });
      window.removeEventListener("resize", resize);
      fx.stop();
    };
  }, [kind, words]);

  return (
    <canvas
      ref={ref}
      aria-hidden
      // Above every sheet and menu (the same layer as the daily animation), and never in the way of a tap.
      style={{ position: "fixed", inset: 0, width: "100vw", height: "100dvh", zIndex: 2147483000, pointerEvents: "none" }}
    />
  );
}
