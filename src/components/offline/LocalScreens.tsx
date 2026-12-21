"use client";

/**
 * Screens opened from the phone (20 Dec 2026, phone-first step 2).
 *
 * Every link and router.push in the app comes through LocalRouter. When the
 * screen asked for can be drawn from what is on this phone, only the address
 * changes and LocalScreens draws it, with nothing asked of the server first.
 * Otherwise Next opens it as before.
 *
 * Next keeps holding the last page it opened itself. While that page is not the
 * one the address asks for, LocalScreens draws instead of it. Back and forward
 * need nothing extra: they change the address.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from "react";
import { usePathname, useRouter, useSelectedLayoutSegments } from "next/navigation";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { isPhone } from "@/lib/device";
import { localHref, pageMatches, screenOf, type Screen } from "@/lib/offline/localRoute";
import { tripHere, viewingAsAdmin, wakeTrips, wholeHere, whoAmI } from "@/lib/offline/tripSync";
import { fetchJourneys, journeysAt, journeysHere, refreshJourneys, wakeJourneys } from "@/lib/offline/journeys";
import type DayHost from "@/components/day/DayHost";
import type MapHost from "@/components/map/MapHost";
import type PlanHost from "@/components/plan/PlanHost";
import type JourneysHost from "@/components/trips/JourneysHost";

// Each screen's code, brought in quietly once the app is open. Until it is here
// (or with no signal, if it never came) Next opens the screen itself.
interface Code { day: typeof DayHost; map: typeof MapHost; plan: typeof PlanHost; journeys: typeof JourneysHost }
const code: Partial<Code> = {};
const bring = {
  day: () => import("@/components/day/DayHost").then((m) => { code.day = m.default; }),
  map: () => import("@/components/map/MapHost").then((m) => { code.map = m.default; }),
  plan: () => import("@/components/plan/PlanHost").then((m) => { code.plan = m.default; }),
  journeys: () => import("@/components/trips/JourneysHost").then((m) => { code.journeys = m.default; }),
};
const onPhone = () => isPhone(navigator.userAgent, null);

function resolve(href: string): string | null {
  if (typeof window === "undefined" || viewingAsAdmin()) return null;
  return localHref(href, {
    origin: window.location.origin,
    phone: onPhone(),
    journeys: !!journeysHere(),
    trip: (id) => {
      const c = wholeHere(id)?.copy;
      return c && { days: c.days, hasCard: (card) => c.mapCards().some((x) => x.id === card) };
    },
    drawable: (kind) => !!code[kind],
  });
}

export default function LocalRouter({ children }: { children: ReactNode }) {
  const next = useRouter();
  const segments = useSelectedLayoutSegments();
  const held = useRef(segments); held.current = segments;

  useEffect(() => {
    let off = false;
    void whoAmI().then((user) => Promise.all([wakeJourneys(user), wakeTrips()]));
    // After the first screen is up, so its own loading comes first.
    const t = setTimeout(() => {
      if (off) return;
      const kinds: (keyof typeof bring)[] = onPhone() ? ["day", "map", "journeys"] : ["plan", "map", "journeys"];
      void (async () => { for (const k of kinds) await bring[k]().catch(() => undefined); await fetchJourneys(await whoAmI()); })();
    }, 800);
    return () => { off = true; clearTimeout(t); };
  }, []);

  const go = useCallback((href: string, replace: boolean): boolean => {
    const to = resolve(href);
    if (!to) return false;
    const leaving = to.split(/[?#]/)[0] !== window.location.pathname;
    window.history[replace ? "replaceState" : "pushState"](null, "", to);
    if (leaving && !replace) wantTop = true;
    return true;
  }, []);

  const router = useMemo(() => ({
    ...next,
    push: (href: string, o?: Parameters<typeof next.push>[1]) => { if (!go(href, false)) next.push(href, o); },
    replace: (href: string, o?: Parameters<typeof next.replace>[1]) => { if (!go(href, true)) next.replace(href, o); },
    prefetch: (href: string, o?: Parameters<typeof next.prefetch>[1]) => { if (!resolve(href)) next.prefetch(href, o); },
    refresh: () => {
      const path = window.location.pathname;
      if (pageMatches(held.current, path)) { next.refresh(); return; }
      // A screen drawn here. Next's own refresh would swap in its page and lose what is open on it.
      const s = screenOf(path);
      if (!s) return;
      if (s.kind === "journeys") { void refreshJourneys(); return; }
      const trip = tripHere(s.tripId);
      if (trip) void trip.refresh(); else next.replace(path); // gone: the server decides
    },
  }), [next, go]);

  return <AppRouterContext.Provider value={router}>{children}</AppRouterContext.Provider>;
}

/** A tap opened another screen: it starts at its top, as a page does. Back keeps the browser's own place. */
let wantTop = false;

export function LocalScreens({ children }: { children: ReactNode }) {
  const path = usePathname();
  const segments = useSelectedLayoutSegments();
  const next = useRouter();
  const [started, setStarted] = useState(false);
  useEffect(() => { setStarted(true); }, []);
  const s = screenOf(path);
  const local = started && !!s && !pageMatches(segments, path);

  // One render of a screen here, one top. Days change inside the day screen.
  const key = !local || !s ? "" : s.kind === "journeys" ? s.kind : `${s.kind}:${s.tripId}`;
  useEffect(() => { if (key && wantTop) window.scrollTo(0, 0); wantTop = false; }, [key]);

  // Opened with no signal at an address the app had not kept: the frame is a page it had
  // kept (public/sw.js), and the trip comes from the phone's own copy.
  const [, woke] = useState(0);
  const ready = local && !!s && !!code[s.kind] && (s.kind === "journeys" ? !!journeysHere() : !!wholeHere(s.tripId));
  useEffect(() => {
    if (!local || ready || !s) return;
    let off = false;
    void (async () => {
      const user = await whoAmI();
      await Promise.all([wakeJourneys(user), wakeTrips(), bring[s.kind]().catch(() => undefined)]);
      if (off) return;
      if (code[s.kind] && (s.kind === "journeys" ? journeysHere() : wholeHere(s.tripId))) { woke((n) => n + 1); return; }
      if (navigator.onLine === false) window.location.replace("/offline.html");
      else next.replace(window.location.pathname + window.location.search);
    })();
    return () => { off = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [local, ready, path]);

  if (!local) return <>{children}</>;
  return ready ? <Drawn key={key} s={s as Screen} /> : null;
}

/** One screen from the copy. Its host then keeps it right, exactly as after a visit from the server. */
function Drawn({ s }: { s: Screen }) {
  const phone = onPhone();
  // What it opens with; the host reads the copy from there on.
  const [open] = useState(() => {
    if (s.kind === "journeys") return null;
    const { copy, readOnly } = wholeHere(s.tripId)!;
    return { copy, readOnly };
  });
  if (s.kind === "journeys") {
    const Journeys = code.journeys as ComponentType<Parameters<Code["journeys"]>[0]>;
    return <Journeys data={journeysHere()!} phone={phone} servedAt={journeysAt()} />;
  }
  const { copy, readOnly } = open!;
  const rows = { trip: copy.trip, days: copy.days, servedAt: 0, readOnly };
  if (s.kind === "map") { const TripMap = code.map!; return <TripMap {...rows} cards={[]} />; }
  if (s.kind === "plan") { const Plan = code.plan!; return <Plan {...rows} cards={[]} />; }
  const Day = code.day!;
  const day = copy.days.find((d) => d.id === s.dayId) ?? copy.days[0];
  return <Day {...rows} phone={phone} dayWithCards={{ ...day, cards: copy.dayCards(day.id) }} hotelCards={[]} flightCards={[]} initialNotes={copy.trip.notes ?? null} />;
}
