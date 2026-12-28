"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { requestNotes } from "@/hooks/useCardNotes";
import type { Card, Day, Trip } from "@/types/database";
import { createClient } from "@/lib/supabase/client";
import { useToast } from "@/components/ui/Toast";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { useRouter } from "next/navigation";
import { previewDraft, planRoom, dayWords, planKids, lastPlanRun } from "@/lib/plan/draftRows";
import { slotWord, leftLine } from "@/lib/plan/mealsOnDays";
import { shortDay } from "@/lib/confirmations/outsideDates";
import { playPlanEnd } from "@/components/fx/PlanEndFx";
import { planEndWords } from "@/lib/planEnd/words";
import { findBases } from "@/lib/find/gaps";
import { findRequest } from "@/lib/find/request";
import type { FindResult } from "@/lib/find/merge";
import { picksNeeded, pickPlaces, widerLabels, draftCentre, mealDays, MEAL_KM, MORE_TODO_KINDS } from "@/lib/plan/createTrip";
import { dropPins, pauseBeforeEnd } from "@/lib/fx/pinDrop";
import { walkSteps, saveWalk } from "@/lib/fx/dayWalk";
import { tripCities, daysOfCity, nearestCity } from "@/lib/trip/cities";
import { isPhone } from "@/lib/device";
import { PIN_COLORS } from "@/lib/mapPins";
import { createDays } from "@/lib/plan/startHere";
import { replanChanges, type ReplanMode } from "@/lib/plan/replan";

/**
 * "Plan my trip" (28 Sep 2026): the journey's saved places become the plan
 * of the whole trip — ordinary cards on free days, with times; nothing to
 * confirm (29 Sep 2026). Undo right after; later, "Remove what Plan my trip
 * added" takes off the cards still where it put them. When the places need more days than the
 * journey has, the regions are listed with the days each needs and the ones
 * that fit are ticked; which to see is the person's call. Opened from the
 * Plan chip beside Filter on the week's map and on the phone Map.
 * Proposal: https://claude.ai/artifact/VTGr4dT3GhmhXFTaXmdT56
 *
 * Create my trip (19 Dec 2026, create mode): opened from the empty days (Start
 * here), it makes the draft at once. When the saved places leave days free it
 * first saves Google's best-rated things to do and places to eat near the main
 * base (lib/plan/createTrip, Google only for cost), then plans as above. Undo
 * takes those saved places off too. The map no longer has a Plan my trip chip.
 */
// A card as a row to insert again (Undo).
const rowOf = (c: Card) => ({ id: c.id, day_id: c.day_id, trip_id: c.trip_id, start_time: c.start_time, end_time: c.end_time, position: c.position, status: c.status, source_url: c.source_url, details: c.details, ai_generated: c.ai_generated, confirmed: c.confirmed, place_id: c.place_id });

export default function PlanMyTripSheet({
  trip, days, cards, onClose, onDrafted, create = false, replan = null,
}: {
  trip: Trip;
  days: Day[];
  /** Every card on the journey: saved and scheduled. */
  cards: Card[];
  onClose: () => void;
  /** The draft cards, as inserted, with their places. */
  onDrafted: (created: Card[]) => void;
  /** Create my trip: make the first draft on open, fetching Google's picks if the saved places leave days free. */
  create?: boolean;
  /** Replan this journey (Settings, 20 Dec 2026): clear first (lib/plan/replan), then plan as Create. */
  replan?: ReplanMode | null;
}) {
  useEscapeKey(onClose);
  const { toast } = useToast();
  const router = useRouter();
  // Cards the last run of Plan my trip added that are still where it put them. Never an earlier run's.
  const planMade = useMemo(() => lastPlanRun(cards), [cards]);
  // The travellers' birthdates, for a journey with no ages saved (New York's are people rows).
  const [birthdates, setBirthdates] = useState<(string | null)[]>([]);
  // Create mode waits for them: the pace (and how many places to fetch) depends on who is going.
  const [peopleRead, setPeopleRead] = useState(false);
  useEffect(() => {
    let off = false;
    createClient().from("people").select("birthdate").eq("trip_id", trip.id)
      .then(({ data }) => { if (off) return; if (data) setBirthdates(data.map((r) => r.birthdate as string | null)); setPeopleRead(true); }, () => { if (!off) setPeopleRead(true); });
    return () => { off = true; };
  }, [trip.id]);
  // Young children or anyone 65+: the gentle pace (three places a day, breaks; lib/plan/pace).
  const kids = planKids(trip, birthdates);
  const preview = useMemo(() => previewDraft(cards, days, kids), [cards, days, kids]);
  const [chosen, setChosen] = useState<Set<number>>(() => new Set(preview.suggested));
  const [busy, setBusy] = useState(false);
  // "See which": the names of the food that stays saved, folded (6 Oct 2026).
  const [leftOpen, setLeftOpen] = useState(false);

  const many = preview.regions.length > 1;
  // What the planner would do (lib/plan/draftRows planRoom): with the areas
  // it suggests, for whether there is anything to plan at all, and with the
  // ticked ones, for the line and the button. The sheet never counts free
  // days on its own: Hanoi said "0.5 free" and offered Plan the trip, and
  // pressing it planned nothing (2 Oct 2026, Brennan: "It shouldn't offer both").
  const room = useMemo(() => planRoom(trip.id, cards, days, { kids, regions: preview.suggested }), [trip.id, cards, days, kids, preview.suggested]);
  const picked = useMemo(() => planRoom(trip.id, cards, days, { kids, regions: Array.from(chosen) }), [trip.id, cards, days, kids, chosen]);
  // The button now shows on every trip (1 Oct 2026, Brennan: "always visible
  // ... but a warning"), so the sheet says why there is nothing to do:
  // nothing saved, or no room for what is.
  const nothing = room.fits === 0 && room.saved === 0 && room.free >= 0.5;
  // No room (1 Oct 2026): say so on open, not in a toast after "Plan the
  // trip" (Brennan: "it needs to say something to the effect of the trip is
  // fully planned").
  const full = room.fits === 0 && !nothing;
  const places = room.saved;
  const over = picked.fits < places;
  const titleOf = (cardId: string) => cards.find((c) => c.id === cardId)?.place?.title ?? "a saved place";

  const make = async () => {
    setBusy(true);
    // Exactly what the sheet described (planRoom), so the two cannot disagree.
    const { rows } = picked;
    if (rows.length === 0) { setBusy(false); return; }
    await land(rows, preview.regions.filter((r) => chosen.has(r.id)).map((r) => r.label), [], cards);
    setBusy(false);
  };

  // Google's picks for the free days, saved on the journey's map like Find's
  // Save does (components/plan/FindSheet), so the planner can place them.
  const fetchPicks = async (need: { todo: number; food: number }, around?: { lat: number; lng: number; label: string }, from: Card[] = cards): Promise<Card[]> => {
    // A multi-city journey asks around each city in turn (lib/trip/cities).
    const base = around ? { ...around, days: 0, counts: {}, sights: [] } : findBases(from, trip)[0];
    if (!base) return [];
    const ask = async (subType: string, label: string): Promise<FindResult[]> => {
      const r = await fetch("/api/find", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(findRequest(trip.id, { ...base, label }, subType, "google")) }).catch(() => null);
      if (!r || !r.ok) return [];
      const j = await r.json().catch(() => null) as { results?: FindResult[] } | null;
      return j?.results ?? [];
    };
    // A neighbourhood name can find nothing: try broader names (lib/plan/createTrip widerLabels).
    let label = base.label ?? "";
    let todo: FindResult[] = [];
    for (const l of widerLabels(label)) {
      todo = need.todo ? await ask("self_directed", l) : [];
      label = l;
      if (todo.length || !need.todo) break;
    }
    const food = need.food ? await ask("restaurant", label) : [];
    // A country: centre the draft where its sights are, not its empty middle (draftCentre).
    const centre = draftCentre([...todo, ...food], base, need.todo + need.food);
    const onTrip = new Set(from.map((c) => c.place?.google_place_id).filter((x): x is string => !!x));
    const groups = [{ kind: { type: "activity", sub_type: "self_directed" }, picks: pickPlaces(todo, onTrip, need.todo, centre) }];
    // A long stay needs more than one search gives: museums, parks, then tours (MORE_TODO_KINDS).
    let got = groups[0].picks.length;
    const taken = new Set(onTrip); groups[0].picks.forEach((x) => taken.add(x.placeId));
    for (const kind of MORE_TODO_KINDS) {
      if (got >= need.todo) break;
      const picks = pickPlaces(await ask(kind, label), taken, need.todo - got, centre);
      picks.forEach((x) => taken.add(x.placeId));
      got += picks.length;
      groups.push({ kind: { type: "activity", sub_type: kind }, picks });
    }
    groups.push({ kind: { type: "food", sub_type: "restaurant" }, picks: pickPlaces(food, onTrip, need.food, centre) });
    return savePicks(groups);
  };

  // Google's picks become ordinary saved places on the journey's map.
  const savePicks = async (groups: { kind: { type: string; sub_type: string }; picks: FindResult[] }[]): Promise<Card[]> => {
    const out: Card[] = [];
    for (const { kind, picks } of groups) {
      if (!picks.length) continue;
      const imp = await fetch("/api/places/bulk-import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ google_place_ids: picks.map((p) => p.placeId), defaults: kind }) });
      const j = await imp.json().catch(() => null) as { imported?: { place_id: string; google_place_id: string; title: string }[] } | null;
      const rows = (j?.imported ?? []).map((im) => {
        const r = picks.find((p) => p.placeId === im.google_place_id);
        if (!r) return null;
        const card = {
          id: crypto.randomUUID(), trip_id: trip.id, day_id: null, list_id: null, place_id: im.place_id, status: "interested", position: 0,
          start_time: null, end_time: null, source_url: null,
          details: { find: { why: r.why ?? null, source: null }, created_by: "create_my_trip" }, ai_generated: false, confirmed: false,
        };
        const place = { id: im.place_id, google_place_id: im.google_place_id, title: im.title, type: kind.type, sub_type: kind.sub_type, lat: r.lat, lng: r.lng, address: r.address, rating: r.rating };
        return { card, place };
      }).filter((x): x is NonNullable<typeof x> => x !== null);
      if (!rows.length) continue;
      const { error } = await createClient().from("cards").insert(rows.map((x) => x.card));
      if (error) continue;
      out.push(...rows.map((x) => ({ ...x.card, created_at: new Date().toISOString(), place: x.place }) as unknown as Card));
    }
    return out;
  };

  // One restaurant for every planned day that has none, near that day's first
  // place (lib/plan/createTrip mealDays, 28 Dec 2026). The planner then puts it
  // on that day and times the day's places around it.
  const fetchMeals = async (rows: { day_id: string; place_id: string }[], pool: Card[], dayIds: string[]): Promise<Card[]> => {
    const want = mealDays(rows, pool, dayIds);
    if (!want.length) return [];
    const lists = await Promise.all(want.map(async (d) => {
      const r = await fetch("/api/find", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(findRequest(trip.id, { label: d.label, lat: d.lat, lng: d.lng, days: 0, counts: {}, sights: [] }, "restaurant", "google")) }).catch(() => null);
      if (!r || !r.ok) return [] as FindResult[];
      const j = await r.json().catch(() => null) as { results?: FindResult[] } | null;
      return j?.results ?? [];
    }));
    const taken = new Set(pool.map((c) => c.place?.google_place_id).filter((x): x is string => !!x));
    const picks: FindResult[] = [];
    want.forEach((d, i) => {
      const [best] = pickPlaces(lists[i], taken, 1, { lat: d.lat, lng: d.lng }, MEAL_KM);
      if (best) { picks.push(best); taken.add(best.placeId); }
    });
    return savePicks([{ kind: { type: "food", sub_type: "restaurant" }, picks }]);
  };

  // Replan (lib/plan/replan): Plan it for me's cards come off, and on Start from
  // scratch the person's own places go back to saved pins. Returns what the
  // journey holds now, and how to put it all back (Undo, or a plan that fails).
  const cardsAtOpen = cards;
  async function clearForReplan(mode: ReplanMode): Promise<{ cards: Card[]; restore: () => Promise<void> } | null> {
    const { remove, unschedule } = replanChanges(cards, mode);
    const supabase = createClient();
    if (remove.length) {
      const { error } = await supabase.from("cards").delete().in("id", remove.map((c) => c.id));
      if (error) return null;
    }
    if (unschedule.length) {
      const { error } = await supabase.from("cards").update({ day_id: null, start_time: null, end_time: null, status: "interested" }).in("id", unschedule.map((c) => c.id));
      if (error) {
        if (remove.length) await supabase.from("cards").insert(remove.map(rowOf));
        return null;
      }
    }
    if (remove.length) window.dispatchEvent(new CustomEvent("roam:draft-removed", { detail: remove.map((c) => c.id) }));
    const gone = new Set(remove.map((c) => c.id));
    const loose = new Set(unschedule.map((c) => c.id));
    const now = cards.filter((c) => !gone.has(c.id)).map((c) => (loose.has(c.id) ? ({ ...c, day_id: null, start_time: null, end_time: null, status: "interested" } as unknown as Card) : c));
    const restore = async () => {
      if (remove.length) await supabase.from("cards").insert(remove.map(rowOf));
      for (const c of unschedule) await supabase.from("cards").update({ day_id: c.day_id, start_time: c.start_time, end_time: c.end_time, position: c.position, status: c.status }).eq("id", c.id);
    };
    return { cards: now, restore };
  }

  // Create my trip: as soon as the sheet knows who is going.
  const started = useRef(false);
  useEffect(() => {
    if (!create || !peopleRead || started.current) return;
    started.current = true;
    void (async () => {
      setBusy(true);
      let added: Card[] = [];
      // Replan: clear what the choice says, then plan from what is left.
      let cards = cardsAtOpen;
      let restore: (() => Promise<void>) | undefined;
      const giveBack = async () => { if (restore) { await restore(); router.refresh(); } };
      try {
        if (replan) {
          const cleared = await clearForReplan(replan);
          if (!cleared) { toast({ message: "Couldn't replan it. Try again." }); onClose(); return; }
          cards = cleared.cards;
          restore = cleared.restore;
        }
        // Several cities: each city's days are planned around that city (lib/trip/cities).
        const cities = tripCities(trip);
        if (cities) {
          const rows: (typeof picked.rows)[number][] = [];
          const pool: Card[] = [...cards];
          for (let ci = 0; ci < cities.length; ci++) {
            const city = cities[ci];
            const cDays = daysOfCity(days, cities, ci);
            const openEnd = ci < cities.length - 1;
            const ids = new Set(cDays.map((d) => d.id));
            // This city's cards: those on its days, and saved places nearest to it.
            const mine = (list: Card[]) => list.filter((c) => (c.day_id ? ids.has(c.day_id) : c.place?.lat != null && c.place?.lng != null && nearestCity(cities, { lat: c.place.lat, lng: c.place.lng }) === ci));
            const cCards = mine(pool);
            const open = createDays(cDays, cCards, kids, openEnd).length;
            if (!open) continue;
            const before = planRoom(trip.id, cCards, cDays, { kids, regions: previewDraft(cCards, cDays, kids, openEnd).suggested, openEnd });
            const got = await fetchPicks(picksNeeded(open, before.days, kids), { lat: city.lat, lng: city.lng, label: city.name }, pool);
            added = [...added, ...got];
            pool.push(...got);
            let cPool = [...cCards, ...got];
            let cRows = planRoom(trip.id, cPool, cDays, { kids, regions: previewDraft(cPool, cDays, kids, openEnd).suggested, openEnd }).rows;
            const meals = await fetchMeals(cRows, cPool, cDays.map((d) => d.id));
            if (meals.length) {
              added = [...added, ...meals];
              pool.push(...meals);
              cPool = [...cPool, ...meals];
              cRows = planRoom(trip.id, cPool, cDays, { kids, regions: previewDraft(cPool, cDays, kids, openEnd).suggested, openEnd }).rows;
            }
            rows.push(...cRows);
          }
          if (!rows.length) {
            if (added.length) await createClient().from("cards").delete().in("id", added.map((c) => c.id));
            await giveBack();
            toast({ message: added.length ? "Couldn't fit those places on your days." : "Every day is planned. Enjoy it." });
            onClose();
            return;
          }
          await land(rows, cities.map((c) => c.name), added, pool, restore);
          return;
        }
        // The days the planner could still fill, with the real ages now: none, nothing to fetch.
        const open = createDays(days, cards, kids).length;
        if (open === 0) { await giveBack(); toast({ message: "Every day is planned. Enjoy it." }); onClose(); return; }
        const before = planRoom(trip.id, cards, days, { kids, regions: previewDraft(cards, days, kids).suggested });
        added = await fetchPicks(picksNeeded(open, before.days, kids), undefined, cards);
        let pool = [...cards, ...added];
        let draft = previewDraft(pool, days, kids);
        let room = planRoom(trip.id, pool, days, { kids, regions: draft.suggested });
        const meals = await fetchMeals(room.rows, pool, days.map((d) => d.id));
        if (meals.length) {
          added = [...added, ...meals];
          pool = [...pool, ...meals];
          draft = previewDraft(pool, days, kids);
          room = planRoom(trip.id, pool, days, { kids, regions: draft.suggested });
        }
        if (room.rows.length === 0) {
          if (added.length) await createClient().from("cards").delete().in("id", added.map((c) => c.id));
          await giveBack();
          toast({ message: `Couldn't find well-rated places near ${trip.destination ?? "here"}.` });
          onClose();
          return;
        }
        const chosenIds = new Set(draft.suggested);
        await land(room.rows, draft.regions.filter((r) => chosenIds.has(r.id)).map((r) => r.label), added, pool, restore);
      } catch {
        if (added.length) await createClient().from("cards").delete().in("id", added.map((c) => c.id));
        await giveBack();
        toast({ message: "Couldn't create it. Try again." });
        onClose();
      } finally {
        setBusy(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [create, peopleRead]);

  // The draft's cards go in, then the ending, notes, travel and Undo. Shared by
  // Plan the trip and Create my trip; `added` is what Create my trip saved from
  // Google, handed up with the draft and taken off by Undo.
  async function land(rows: typeof picked.rows, regionLabels: string[], added: Card[], pool: Card[], restore?: () => Promise<void>) {
    const withIds = rows.map((r) => ({ ...r, id: crypto.randomUUID() }));
    const supabase = createClient();
    const { error } = await supabase.from("cards").insert(withIds);
    if (error) {
      if (added.length) await supabase.from("cards").delete().in("id", added.map((c) => c.id));
      if (restore) { await restore(); router.refresh(); }
      toast({ message: "Couldn't plan it. Try again." });
      if (create) onClose();
      return;
    }
    const placeOf = new Map(pool.filter((c) => c.place_id && c.place).map((c) => [c.place_id as string, c.place!]));
    const created = withIds.map((r) => ({ ...r, list_id: null, created_at: new Date().toISOString(), place: placeOf.get(r.place_id) ?? null })) as unknown as Card[];
    onDrafted([...added, ...created]);
    // The pins drop onto their days (lib/fx/pinDrop, 20 Dec 2026), then the
    // ending (18 Dec 2026): the trip, its dates and the areas just planned.
    const drops = created.map((c) => ({ id: c.id, dayId: c.day_id, lat: c.place?.lat ?? null, lng: c.place?.lng ?? null, color: PIN_COLORS[(c.place?.type ?? "activity") as keyof typeof PIN_COLORS] ?? PIN_COLORS.activity }));
    const words = planEndWords(trip, regionLabels);
    // On a phone only one day is on screen, so Roam walks through the planned
    // days, each one's pins dropping in (lib/fx/dayWalk, components/fx/DayWalk).
    const steps = isPhone(navigator.userAgent, null) ? walkSteps(days, drops) : [];
    if (steps.length) {
      saveWalk({ tripId: trip.id, steps, words, at: Date.now() });
      router.refresh();
      router.push(`/trips/${trip.id}/days/${steps[0].dayId}`);
    } else {
      void dropPins(drops)
        .then(() => pauseBeforeEnd())
        .then(() => playPlanEnd(words));
    }
    // Each card's Intent and Know before you go, for every planned day at once
    // (hooks/useCardNotes): screens showing the cards fold the notes in.
    void requestNotes(trip.id, withIds.map((w) => w.id));
    // A travel card before each day trip, the better of driving and public
    // transport from that night's stay (api/plan/getting-there). Undo takes them too.
    const travel: string[] = [];
    void fetch("/api/plan/getting-there", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tripId: trip.id, cardIds: withIds.map((w) => w.id) }) })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { created?: string[]; moved?: unknown[] } | null) => {
        if (j?.created?.length || j?.moved?.length) {
          travel.push(...(j.created ?? []));
          router.refresh();
        }
      })
      .catch(() => undefined);
    // One line and Undo, the same on the phone and the computer, and it stays
    // while the journey is open (19 Dec 2026, Brennan: "Journey planned · Undo";
    // the count was noise, and the week's own tray is gone).
    toast({
      message: "Journey planned",
      stayOn: `/trips/${trip.id}`,
      undo: async () => {
        const ids = [...withIds.map((w) => w.id), ...travel, ...added.map((c) => c.id)];
        const r = await supabase.from("cards").delete().in("id", ids);
        if (r.error) { toast({ message: "Couldn't undo. Try again." }); return; }
        window.dispatchEvent(new CustomEvent("roam:draft-removed", { detail: ids }));
        // A replan's Undo also puts back what it cleared (lib/plan/replan).
        if (restore) await restore();
        router.refresh();
      },
    });
    onClose();
  }

  // Take off what Plan my trip added and nobody has moved since.
  const removePlan = async () => {
    const gone = planMade;
    if (!gone.length) return;
    setBusy(true);
    const supabase = createClient();
    const { error } = await supabase.from("cards").delete().in("id", gone.map((c) => c.id));
    setBusy(false);
    if (error) { toast({ message: "Couldn't remove them. Try again." }); return; }
    window.dispatchEvent(new CustomEvent("roam:draft-removed", { detail: gone.map((c) => c.id) }));
    router.refresh();
    toast({
      message: `Removed ${gone.length} ${gone.length === 1 ? "place" : "places"} Plan my trip added`,
      undo: async () => {
        const rows = gone.map(rowOf);
        const r = await supabase.from("cards").insert(rows);
        if (r.error) toast({ message: "Couldn't undo. Try again." }); else { onDrafted(gone); router.refresh(); }
      },
    });
    onClose();
  };

  if (create) {
    return (
      <div className="fixed inset-0 z-[70] flex items-end md:items-center justify-center" style={{ background: "rgba(26,26,46,0.28)" }}>
        <div role="dialog" aria-label="Plan it for me" aria-busy={busy} className="w-full md:w-[420px] bg-white rounded-t-2xl md:rounded-2xl p-5 flex items-center gap-3"
          style={{ boxShadow: "0 16px 40px rgba(26,26,46,0.22)", paddingBottom: "calc(20px + env(safe-area-inset-bottom, 0px))" }}>
          <span aria-hidden className="w-5 h-5 rounded-full border-2 animate-spin flex-shrink-0" style={{ borderColor: "rgba(26,26,46,0.15)", borderTopColor: "#B0541F" }} />
          <div>
            <h2 className="text-[16px] font-semibold text-[#1A1A2E] leading-tight">Plan it for me</h2>
            <p className="text-[13px] mt-0.5" style={{ color: "rgba(26,26,46,0.62)" }}>Making a first draft of your days…</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-end md:items-center justify-center" onClick={onClose} style={{ background: "rgba(26,26,46,0.28)" }}>
      <div
        role="dialog"
        aria-label="Plan my trip"
        onClick={(e) => e.stopPropagation()}
        className="w-full md:w-[420px] bg-white rounded-t-2xl md:rounded-2xl p-5 flex flex-col gap-4 max-h-[85vh] overflow-y-auto"
        style={{ boxShadow: "0 16px 40px rgba(26,26,46,0.22)", paddingBottom: "calc(20px + env(safe-area-inset-bottom, 0px))" }}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[18px] font-semibold text-[#1A1A2E] leading-tight">Plan my trip</h2>
            {full ? (
              <p className="text-[13px] mt-1" style={{ color: "rgba(26,26,46,0.62)" }} data-testid="plan-full">
                {room.free < 0.5 ? (
                  <span className="block text-[14px] font-semibold text-[#1A1A2E] mb-0.5">Every day is planned. Enjoy it.</span>
                ) : (
                  <>
                    <span className="block text-[14px] font-semibold text-[#1A1A2E] mb-0.5">No room for what&rsquo;s left.</span>
                    {room.free < 1
                      ? "Only half a day is free, and each place left needs more than that. "
                      : `${dayWords(room.free)[0].toUpperCase()}${dayWords(room.free).slice(1)} ${room.free < 2 ? "is" : "are"} free, but none of the places left fit. `}
                  </>
                )}
                {/* The how-to line ("To plan more, take some places off a day…")
                    went on 6 Oct 2026 (designer audit): Remove below is the way
                    back, and the line only introduced it. */}
              </p>
            ) : nothing ? (
              <p className="text-[13px] mt-1" style={{ color: "rgba(26,26,46,0.62)" }} data-testid="plan-nothing">
                <span className="block text-[14px] font-semibold text-[#1A1A2E] mb-0.5">Nothing saved to plan yet.</span>
                Save places on the map or with Find, then run Plan my trip.
              </p>
            ) : (
            <p className="text-[13px] mt-1" style={{ color: over ? "#9A5B00" : "rgba(26,26,46,0.62)" }}>
              {/* "5 of 3 free days" read as nonsense (New York test, 29 Sep 2026). */}
              {/* Counts of places, never fractions of days ("0.5 free", 2 Oct 2026). */}
              {places} saved {places === 1 ? "place" : "places"} · {picked.fits === 0
                ? "none of the ticked areas fit"
                : over
                  ? `${picked.fits} fit, so ${places - picked.fits} stay saved`
                  : `all fit, on ${picked.days} ${picked.days === 1 ? "day" : "days"}`}
            </p>
            )}
            {!nothing && (picked.meals.placed.length > 0 || picked.meals.left.length > 0) && (
              // Saved food goes on days already planned, as meals (lib/plan/mealsOnDays):
              // say which, and why any cannot (Muskoka, 3 Oct 2026).
              <ul className="text-[13px] mt-2 flex flex-col gap-1" style={{ color: "rgba(26,26,46,0.62)" }} data-testid="plan-meals">
                {[...picked.meals.placed].sort((a, b) => days.findIndex((x) => x.id === a.dayId) - days.findIndex((x) => x.id === b.dayId) || a.start - b.start).map((m) => {
                  const d = days.find((x) => x.id === m.dayId);
                  return <li key={m.id}>{slotWord(m.slot)} at {titleOf(m.id)}, {d ? shortDay(d.date) : ""}, {m.slot === "coffee" ? "before" : "near"} {m.near}.</li>;
                })}
                {(() => {
                  // One line for the food that stays saved, the names behind
                  // "See which" (lib/plan/mealsOnDays leftLine). A single place
                  // keeps its own sentence.
                  const sum = leftLine(picked.meals.left);
                  if (!sum) return picked.meals.left.map((m) => <li key={m.id}>{m.title} stays saved. {m.reason}</li>);
                  return (
                    <li key="left" data-testid="plan-meals-left">
                      {sum.line}{" "}
                      <button type="button" onClick={() => setLeftOpen((v) => !v)} aria-expanded={leftOpen}
                        className="underline underline-offset-2 text-[#1A1A2E]">
                        {leftOpen ? "Hide" : "See which"}
                      </button>
                      {leftOpen && (
                        <ul className="mt-1 flex flex-col gap-0.5 pl-3" data-testid="plan-meals-left-names">
                          {picked.meals.left.map((m) => <li key={m.id}>{m.title}{sum.allFull ? "" : ` — ${m.reason}`}</li>)}
                        </ul>
                      )}
                    </li>
                  );
                })()}
              </ul>
            )}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center flex-shrink-0">
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#1A1A2E" strokeWidth="2.5" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
          </button>
        </div>

        {many && !full && !nothing && (
          <ul className="flex flex-col">
            {preview.regions.map((r) => {
              const on = chosen.has(r.id);
              return (
                <li key={r.id}>
                  <button
                    type="button"
                    onClick={() => setChosen((prev) => { const n = new Set(prev); if (n.has(r.id)) n.delete(r.id); else n.add(r.id); return n; })}
                    aria-pressed={on}
                    className="w-full min-h-[44px] flex items-center gap-3 py-2 border-t text-left"
                    style={{ borderColor: "rgba(26,26,46,0.08)" }}
                  >
                    <span className="w-[18px] h-[18px] rounded-[5px] flex items-center justify-center flex-shrink-0" style={{ background: on ? "#1A1A2E" : "transparent", border: on ? "1.5px solid #1A1A2E" : "1.5px solid rgba(26,26,46,0.25)" }}>
                      {on && <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>}
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-[14px] font-medium truncate" style={{ color: on ? "#1A1A2E" : "rgba(26,26,46,0.5)" }}>{r.label}</span>
                      <span className="block text-[12px]" style={{ color: "rgba(26,26,46,0.55)" }}>{r.places} {r.places === 1 ? "place" : "places"}</span>
                    </span>
                    <span className="text-[13px] tabular-nums" style={{ color: on ? "#1A1A2E" : "rgba(26,26,46,0.5)" }}>{r.days} {r.days === 1 ? "day" : "days"}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {!full && !nothing && <button
          type="button"
          onClick={() => void make()}
          disabled={busy || picked.fits === 0}
          className="h-11 rounded-full text-[14px] font-semibold text-white disabled:opacity-40"
          style={{ background: "#1A1A2E" }}
        >
          {busy ? "Planning…" : "Plan the trip"}
        </button>}
        {planMade.length > 0 && (
          <button
            type="button"
            onClick={() => void removePlan()}
            disabled={busy}
            className="min-h-[44px] text-[13px] underline underline-offset-2 disabled:opacity-40"
            style={{ color: "rgba(26,26,46,0.55)" /* a quiet grey link, not sienna (6 Oct 2026): it is the way back, rarely used */ }}
          >
            Remove what Plan my trip added ({planMade.length} {planMade.length === 1 ? "place" : "places"})
          </button>
        )}
      </div>
    </div>
  );
}
