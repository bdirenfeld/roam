"use client";

// The week, drawn from the copy of the trip on this computer (20 Dec 2026, phone-first step 2).

import { useMemo } from "react";
import type { Card, Day, Trip } from "@/types/database";
import { seedWeek } from "@/lib/offline/tripSync";
import { useTripSync } from "@/hooks/useTripSync";
import PlanSwitch from "./PlanSwitch";

interface Props { trip: Trip; days: Day[]; cards: Card[]; readOnly: boolean; servedAt: number }

export default function PlanHost({ trip, days, cards, readOnly, servedAt }: Props) {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const sync = useMemo(() => seedWeek({ trip, days, cards }, readOnly, servedAt), [trip.id, servedAt]);
  const { copy, version } = useTripSync(sync, servedAt);
  const link = useMemo(() => ({
    onShown: (before: Card[], after: Card[]) => { copy.shownAll(before, after, Date.now()); sync.save(); },
    onNamed: (dayId: string, theme: string | null) => { copy.nameDay(dayId, theme, Date.now()); sync.save(); },
    now: () => ({ days: copy.week(), saved: copy.pile() }),
  }), [copy, sync]);
  // The copy is one object that changes inside; its version says when.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const week = useMemo(() => ({ days: copy.week(), saved: copy.pile() }), [copy, version]);
  return <PlanSwitch key={trip.id} trip={copy.trip} initialDays={week.days} initialSaved={week.saved} initialLists={[]} initialNotes={copy.trip.notes ?? null} readOnly={sync.readOnly} copy={link} />;
}
