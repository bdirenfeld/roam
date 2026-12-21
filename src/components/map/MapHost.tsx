"use client";

// The trip's map, drawn from the copy of the trip on this phone (20 Dec 2026, phone-first step 2).

import { useMemo } from "react";
import type { Card, Day, Trip } from "@/types/database";
import { seedMap } from "@/lib/offline/tripSync";
import { useTripSync } from "@/hooks/useTripSync";
import FullMapClient from "./FullMapClient";

interface Props { trip: Trip; days: Day[]; cards: Card[]; userAvatarUrl?: string | null; readOnly: boolean; servedAt: number }

export default function MapHost({ trip, days, cards, userAvatarUrl, readOnly, servedAt }: Props) {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const sync = useMemo(() => seedMap({ trip, days, cards }, readOnly, servedAt), [trip.id, servedAt]);
  const { copy, version } = useTripSync(sync, servedAt);
  const link = useMemo(() => ({
    onShown: (before: Card[], after: Card[]) => { copy.shownAll(before, after, Date.now()); sync.save(); },
    now: () => copy.mapCards(),
  }), [copy, sync]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const shown = useMemo(() => copy.mapCards(), [copy, version]);
  return <FullMapClient key={trip.id} trip={copy.trip} days={copy.days} cards={shown} userAvatarUrl={userAvatarUrl} readOnly={sync.readOnly} copy={link} />;
}
