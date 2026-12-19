"use client";

import { useState } from "react";
import DailyFx, { FxCanvas, offerDailyFx } from "@/components/fx/DailyFx";
import PlanEndFx from "@/components/fx/PlanEndFx";
import { DAILY_FX_KINDS, type DailyFxKind } from "@/lib/dailyFx/pick";

/**
 * A plain white screen with a few rows on it, so an animation has something to
 * sit over. `kind=app` mounts the real once-a-day component instead, and a tap
 * on the screen stands in for the day view offering snow: the first tap of the
 * day plays it, every later one does nothing.
 */
export default function FxPreview({ kind, t }: { kind: string; t?: string }) {
  const [run, setRun] = useState(0);
  const app = kind === "app";
  const k = (DAILY_FX_KINDS as string[]).includes(kind) ? (kind as DailyFxKind) : null;
  const at = t !== undefined && t !== "" && Number.isFinite(Number(t)) ? Number(t) : undefined;
  const tap = () => {
    setRun((n) => n + 1);
    if (app) offerDailyFx({ tripId: "dev-preview", today: { condition_code: 71, wind_speed_max: 0, snow: true, hourly_condition_codes: [] } });
  };
  return (
    <div className="min-h-[100dvh] bg-white px-4 pt-10" onClick={tap}>
      <p className="text-[22px] font-semibold text-slate-900">Saturday 28 August</p>
      <div className="mt-4 h-56 rounded-2xl bg-slate-100" />
      {["Breakfast at the villa", "Drive to Siena", "Lunch in the Campo", "Duomo", "Gelato", "Dinner"].map((row) => (
        <div key={row} className="border-b border-slate-200 py-5 text-[16px] text-slate-800">{row}</div>
      ))}
      <p className="py-4 text-[13px] text-slate-500" data-taps={run}>Taps: {run}</p>
      {/* `?kind=planend&planend=<kind>`: a Plan my trip ending over the same screen. */}
      {kind === "planend" ? <PlanEndFx /> : app ? <DailyFx /> : k ? <FxCanvas key={run} kind={k} at={at} /> : <p className="mt-6 text-red-600">Unknown kind: {kind}</p>}
    </div>
  );
}
