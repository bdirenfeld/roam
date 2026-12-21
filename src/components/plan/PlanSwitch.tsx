"use client";

/**
 * The Plan route is the week (WeekBoard). A narrow screen that lands here (a
 * phone on "Desktop site" sends a computer's user agent, so the server serves
 * the week) goes to the phone's day instead (19 Dec 2026, Brennan: the old
 * day-column board, PlanBoard, was deleted: "I never wanted to see that
 * again"). Guests keep the week to read at any width, as before.
 */

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { Trip, DayWithCards, ListWithCards, Card } from "@/types/database";
import WeekBoard, { type WeekCopy } from "./WeekBoard";
import { narrowDayHref } from "@/lib/plan/narrowDay";
import { useMemberJoinedToast } from "@/hooks/useMemberJoinedToast";
import { useEveOfDepartureToast } from "@/hooks/useEveOfDepartureToast";

interface Props {
  trip: Trip;
  initialDays: DayWithCards[];
  initialLists: ListWithCards[];
  /** Dayless saved places, for the map beside the week. */
  initialSaved: Card[];
  initialNotes: string | null;
  /** A guest (or the admin view): the week to read. A phone guest is sent to the day by the routes. */
  readOnly?: boolean;
  /** The trip on this computer (components/plan/PlanHost). */
  copy?: WeekCopy;
}

export default function PlanSwitch(props: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [leaving, setLeaving] = useState(false);
  // The Plan route is owner-only (guests are redirected), so the owner's
  // "Isha joined Tuscany" toast runs here (7 Oct 2026, delight audit).
  useMemberJoinedToast(props.trip.id, props.trip.title, !props.readOnly);
  // "Lisbon tomorrow · 2 still to book" the day before, once (7 Oct 2026, delight audit).
  useEveOfDepartureToast(props.trip.id, props.trip.destination, props.trip.start_date, !props.readOnly);
  useEffect(() => {
    if (props.readOnly) return;
    const mq = window.matchMedia("(max-width: 767px)");
    const apply = () => {
      if (!mq.matches) return;
      const href = narrowDayHref(props.trip.id, props.initialDays, searchParams.get("day"));
      if (!href) return;
      setLeaving(true);
      router.replace(href);
    };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [props.readOnly, props.trip.id, props.initialDays, searchParams, router]);
  if (leaving) return null;
  return <WeekBoard trip={props.trip} initialDays={props.initialDays} initialSaved={props.initialSaved} readOnly={props.readOnly} copy={props.copy} />;
}
