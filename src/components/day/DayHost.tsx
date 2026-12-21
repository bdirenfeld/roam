"use client";

// The phone's copy of a trip, and the day drawn from it (20 Dec 2026,
// phone-first). The server still draws the first day opened. After that the
// whole trip is here, so a tap on another day shows it at once; the server is
// asked in the background and only corrects what is on screen. The rules for
// whose version of a stop wins: lib/offline/tripCopy.

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentProps } from "react";
import { usePathname, useRouter } from "next/navigation";
import DayViewClient, { type DayCopy } from "./DayViewClient";
import { createClient } from "@/lib/supabase/client";
import { applyOverlayAll, getPending } from "@/lib/offline/writeQueue";
import { TripCopy } from "@/lib/offline/tripCopy";
import { forgetCopy, readCopy, saveCopy } from "@/lib/offline/tripStore";
import { loadTrip } from "@/lib/offline/loadTrip";
import { onWrote } from "@/lib/offline/wrote";
import type { Card } from "@/types/database";

type Props = Omit<ComponentProps<typeof DayViewClient>, "copy"> & { servedAt: number };

/** A day tap or a return to the app asks the server again, at most this often. */
export const FRESH_MS = 15_000;
const AFTER_WRITE_MS = 600;

// This page's trips. Only ever filled in the browser: on the server this module
// is shared by everyone, so there each request makes its own and keeps nothing.
const copies = new Map<string, TripCopy>();
export function __forgetCopies() { copies.clear(); }

/** Stops with an edit still waiting for signal. Read once per answer, not once per stop. */
function waitingNow() {
  const ids = new Set(getPending().filter((e) => e.table === "cards").map((e) => e.match.id));
  return (id: string) => ids.has(id);
}
const dayInPath = (path: string | null) => /\/days\/([^/?#]+)/.exec(path ?? "")?.[1] ?? null;

function copyFor(p: Props): TripCopy {
  let c = copies.get(p.trip.id);
  if (!c) {
    c = new TripCopy(p.trip, p.days);
    if (typeof window !== "undefined") copies.set(p.trip.id, c);
  }
  c.seed(p.dayWithCards.id, { trip: p.trip, days: p.days, cards: p.dayWithCards.cards }, p.servedAt, waitingNow());
  return c;
}

export default function DayHost(props: Props) {
  const { trip, dayWithCards, servedAt } = props;
  const router = useRouter();
  const pathname = usePathname();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const copy = useMemo(() => copyFor(props), [trip.id, dayWithCards.id, servedAt]);
  useSyncExternalStore(copy.subscribe, () => copy.version, () => 0);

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

  // ── The server, in the background ───────────────────────────────────────
  const busy = useRef(false);
  const again = useRef(false);
  const user = useRef<string | null>(null);
  const refresh = useCallback(async () => {
    if (navigator.onLine === false) return;
    if (busy.current) { again.current = true; return; }
    busy.current = true;
    try {
      const startedAt = Date.now();
      const rows = await loadTrip(createClient(), trip.id);
      if (rows === "gone") {
        copies.delete(trip.id);
        if (user.current) void forgetCopy(user.current, trip.id);
        router.refresh(); // the server decides where someone without this trip goes
        return;
      }
      if (!rows) return;
      copy.merge({ ...rows, cards: applyOverlayAll("cards", rows.cards) }, startedAt, waitingNow());
      const saved = copy.toSave();
      if (saved && user.current) void saveCopy(user.current, trip.id, saved);
    } catch {
      // No answer: the copy stands, and the next tap asks again.
    } finally {
      busy.current = false;
      if (again.current) { again.current = false; void refresh(); }
    }
  }, [copy, trip.id, router]);

  useEffect(() => {
    let off = false;
    void (async () => {
      const { data } = await createClient().auth.getSession().catch(() => ({ data: { session: null } }));
      user.current = data.session?.user.id ?? null;
      if (off) return;
      if (user.current && !copy.whole) {
        const fresh = refresh();
        const saved = await readCopy(user.current, trip.id);
        if (!off && saved) copy.restore({ ...saved, cards: applyOverlayAll("cards", saved.cards).filter((c) => !getPending().some((e) => e.table === "cards" && e.operation === "delete" && e.match.id === c.id)) });
        await fresh;
      } else await refresh();
    })();
    let soon: ReturnType<typeof setTimeout> | undefined;
    const stop = onWrote((w) => {
      if (w.table !== "cards" && w.table !== "days") return;
      if (w.table === "cards") copy.wrote(w.id, w.startedAt, Date.now());
      clearTimeout(soon);
      soon = setTimeout(() => void refresh(), AFTER_WRITE_MS);
    });
    const back = () => { if (document.visibilityState === "visible" && Date.now() - copy.at > FRESH_MS) void refresh(); };
    // Plan my trip's Undo takes its stops off every day, not only the open one.
    const undone = (e: Event) => { for (const id of (e as CustomEvent<string[]>).detail ?? []) copy.remove(id, Date.now()); };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("roam:draft-removed", undone);
    return () => {
      off = true;
      clearTimeout(soon);
      stop();
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("roam:draft-removed", undone);
    };
  }, [copy, trip.id, refresh]);

  // The page came again from the server (Plan my trip, trip settings): the other days may have changed too.
  const served = useRef(servedAt);
  useEffect(() => { if (served.current !== servedAt) { served.current = servedAt; void refresh(); } }, [servedAt, refresh]);
  // Edits made without signal have just gone out (OfflineQueueIndicator): answered here, not by a page refresh.
  useEffect(() => {
    const on = (e: Event) => { e.preventDefault(); void refresh(); };
    window.addEventListener("roam:synced", on);
    return () => window.removeEventListener("roam:synced", on);
  }, [refresh]);

  // ── What the day screen needs ───────────────────────────────────────────
  const go = useCallback((id: string, query = "") => {
    if (!copy.has(id)) return false;
    tapped.current = true;
    window.history.pushState(null, "", `/trips/${trip.id}/days/${id}${query}`);
    setDayId(id);
    if (Date.now() - copy.at > FRESH_MS) void refresh();
    return true;
  }, [copy, trip.id, refresh]);
  const onShown = useCallback((before: Card[], after: Card[]) => copy.shown(dayId, before, after, Date.now()), [copy, dayId]);
  const now = useCallback(() => copy.dayCards(dayId), [copy, dayId]);
  const onElsewhere = useCallback((cards: Card[]) => { for (const c of cards) copy.put(c, Date.now()); }, [copy]);
  const onNamed = useCallback((theme: string | null) => copy.nameDay(dayId, theme, Date.now()), [copy, dayId]);
  const onNotes = useCallback((notes: string | null) => copy.setNotes(notes, Date.now()), [copy]);
  const link: DayCopy = useMemo(
    () => ({ go, instant: tapped.current, onShown, now, onElsewhere, onNamed, onNotes, refresh: () => void refresh() }),
    [go, onShown, now, onElsewhere, onNamed, onNotes, refresh],
  );

  const shown = useMemo(() => {
    const day = copy.days.find((d) => d.id === dayId) ?? dayWithCards;
    return { day: { ...day, cards: copy.dayCards(dayId) }, stays: copy.whole ? copy.stays() : props.hotelCards, flights: copy.whole ? copy.flights() : props.flightCards };
    // The copy is one object that changes inside; its version says when.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [copy, dayId, copy.version]);

  return (
    <DayViewClient
      key={dayId}
      readOnly={props.readOnly}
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
