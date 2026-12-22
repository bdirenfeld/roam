"use client";

// The phone's copy of a trip, and the day drawn from it (20 Dec 2026,
// phone-first). The server still draws the first day opened. After that the
// whole trip is here, so a tap on another day shows it at once; the server is
// asked in the background and only corrects what is on screen. The rules for
// whose version of a stop wins: lib/offline/tripCopy.

import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from "react";
import { usePathname, useRouter } from "next/navigation";
import DayViewClient, { type DayCopy } from "./DayViewClient";
import { FRESH_MS, seedDay } from "@/lib/offline/tripSync";
import { useTripSync } from "@/hooks/useTripSync";
import type { Card } from "@/types/database";
import { journeyCoords } from "@/lib/map/journeyFrame";
import { leaveWarm, warmJourney } from "@/lib/map/warmJourney";

type Props = Omit<ComponentProps<typeof DayViewClient>, "copy"> & { servedAt: number };

const dayInPath = (path: string | null) => /\/days\/([^/?#]+)/.exec(path ?? "")?.[1] ?? null;

export default function DayHost(props: Props) {
  const { trip, dayWithCards, servedAt } = props;
  const pathname = usePathname();
  const router = useRouter();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const sync = useMemo(() => seedDay(dayWithCards.id, { trip, days: props.days, cards: dayWithCards.cards }, !!props.readOnly, servedAt), [trip.id, dayWithCards.id, servedAt]);
  const { copy, version } = useTripSync(sync, servedAt);
  const { refresh } = sync;

  // Coming back from the map, the page is the first day opened but the address says which day it was.
  const [dayId, setDayId] = useState(() => {
    const asked = dayInPath(pathname);
    return asked && copy.has(asked) ? asked : dayWithCards.id;
  });
  const tapped = useRef(false);
  // Back and forward change the address, not this state. Read the address
  // itself: the hook can still be one tap behind after two quick taps.
  useEffect(() => {
    const now = dayInPath(window.location.pathname);
    if (now && now !== dayId && copy.has(now)) { tapped.current = true; setDayId(now); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, copy]);

  // ── What the day screen needs ───────────────────────────────────────────
  const go = useCallback((id: string, query = "") => {
    if (!copy.has(id)) return false;
    tapped.current = true;
    window.history.pushState(null, "", `/trips/${trip.id}/days/${id}${query}`);
    setDayId(id);
    if (Date.now() - copy.at > FRESH_MS) void refresh();
    return true;
  }, [copy, trip.id, refresh]);
  const onShown = useCallback((before: Card[], after: Card[]) => { copy.shown(dayId, before, after, Date.now()); sync.save(); }, [copy, sync, dayId]);
  const now = useCallback(() => copy.dayCards(dayId), [copy, dayId]);
  const onElsewhere = useCallback((cards: Card[]) => { for (const c of cards) copy.put(c, Date.now()); sync.save(); }, [copy, sync]);
  const onNamed = useCallback((theme: string | null) => { copy.nameDay(dayId, theme, Date.now()); sync.save(); }, [copy, sync, dayId]);
  const onNotes = useCallback((notes: string | null) => { copy.setNotes(notes, Date.now()); sync.save(); }, [copy, sync]);
  const link: DayCopy = useMemo(
    () => ({ go, instant: tapped.current, onShown, now, onElsewhere, onNamed, onNotes, refresh: () => void refresh() }),
    [go, onShown, now, onElsewhere, onNamed, onNotes, refresh],
  );

  // The journey map, drawn unseen while the day is open and handed over on the tap (lib/map/warmJourney).
  useEffect(() => leaveWarm, []);
  useEffect(() => {
    if (!copy.whole) return;
    return warmJourney(trip.id, journeyCoords(copy.mapCards()), { load: () => import("mapbox-gl"), token: process.env.NEXT_PUBLIC_MAPBOX_TOKEN });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trip.id, copy, version]);

  // Its page too, in full, so the tap does not wait on the server. The router keeps a full
  // fetch 60 s (next.config staleTimes): asked again every 50 s while on screen, ten minutes at most.
  // Here, not in DayViewClient, which remounts on every date tapped.
  useEffect(() => {
    if (window.innerWidth >= 768) return; // the button is the phone's
    const full = { kind: "full" } as unknown as Parameters<typeof router.prefetch>[1];
    const fetchMap = () => { if (!document.hidden) router.prefetch(`/trips/${trip.id}/map`, full); };
    fetchMap();
    const every = setInterval(fetchMap, 50_000);
    const stop = setTimeout(() => clearInterval(every), 10 * 60_000);
    return () => { clearInterval(every); clearTimeout(stop); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trip.id]);

  const shown = useMemo(() => {
    const day = copy.days.find((d) => d.id === dayId) ?? dayWithCards;
    return { day: { ...day, cards: copy.dayCards(dayId) }, stays: copy.whole ? copy.stays() : props.hotelCards, flights: copy.whole ? copy.flights() : props.flightCards };
    // The copy is one object that changes inside; its version says when.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [copy, dayId, version]);

  return (
    <DayViewClient
      key={dayId}
      readOnly={sync.readOnly}
      phone={props.phone}
      example={props.example}
      trip={copy.trip}
      days={copy.days}
      dayWithCards={shown.day}
      hotelCards={shown.stays}
      flightCards={shown.flights}
      initialNotes={copy.trip.notes ?? null}
      copy={link}
    />
  );
}
