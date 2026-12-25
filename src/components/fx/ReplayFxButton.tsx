"use client";

// ── The play button on the day's map ──────────────────────────────────────
// Brennan, 25 Dec 2026: a way to see the day's animation again that is not in
// the way. One small disc, top-left of the phone's day map, the twin of the
// map disc on the right. It is only there when an animation has played today
// (lib/dailyFx/pick replayKind); on every other day the map is as it was.
// He chose this over a tile in the ⋯ menu ("people won't be able to find it")
// and over a bar that fades ("how can I play it again if I forget to tap").

import { Play } from "@phosphor-icons/react";
import { replayDailyFx, useReplayKind } from "./DailyFx";

export default function ReplayFxButton({ tripId, dayDate }: { tripId: string; dayDate: string }) {
  const kind = useReplayKind(tripId, dayDate);
  if (!kind) return null;
  return (
    <button
      type="button"
      onClick={() => replayDailyFx(kind)}
      aria-label="Play today's animation again"
      data-testid="replay-fx"
      className="md:hidden absolute left-3 z-10 w-9 h-9 rounded-full bg-white flex items-center justify-center active:opacity-70"
      style={{ top: 12, boxShadow: "0 1px 4px rgba(0,0,0,0.2)", color: "#1A1A2E" }}
    >
      {/* 44px, like the map disc: 4px out, inside the 12px to the map's edges. */}
      <span aria-hidden="true" className="absolute -inset-1" />
      <Play size={16} weight="light" color="#1A1A2E" />
    </button>
  );
}
