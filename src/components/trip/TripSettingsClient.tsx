"use client";

import { calendarGrid } from "@/lib/calendarGrid";
import { useCallback, useEffect, useRef, useState } from "react";
import { planDayChanges, rehomeDays } from "@/lib/tripDays";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { deleteJourney } from "@/lib/deleteJourney";
import { useToast } from "@/components/ui/Toast";
import { useWalkthrough } from "@/components/onboarding/JourneyGuidanceContext";
import { setTripArchived } from "@/lib/tripArchive";
import TravellersSection, { type Person } from "@/components/trip/TravellersSection";
import PartyPicker from "@/components/trip/PartyPicker";
import { partyFrom, agesFrom, partySize as sizeOf } from "@/lib/party";
import EntrySection from "./EntrySection";
import BookingsSection from "./BookingsSection";
import ReplanRow from "./ReplanRow";
import { replanHref, type ReplanMode } from "@/lib/plan/replan";
import { isPhone } from "@/lib/device";
import CopyJourneySheet from "./CopyJourneySheet";
import { useSheetDrag } from "@/hooks/useSheetDrag";
import SettingsGlyph, { Face } from "./SettingsGlyph";
import { sharePeople as listPeople, peopleSummary, faceColour, faceLetter, FOLD_AT } from "@/lib/share/people";
import { createShareLink, revokeShareLink, removeGuest, loadShareState, setGuestCanEdit } from "@/lib/share-actions";

/** A guest on a shared journey, as the Settings page loads it server-side. */
export interface ShareGuest {
  userId: string;
  name: string | null;
  email: string | null;
  /** Can edit is on: a cohost, who may change the plan. */
  canEdit?: boolean;
}
import { NESTED_SHEET_ATTR } from "@/components/ui/Overlay";
import { TRAVELLERS_ENABLED } from "@/lib/featureFlags";
import { revokeWarning, revokeToast } from "@/lib/shareCopy";
import type { Trip, Day } from "@/types/database";
import { useSwipeNavigation } from "@/hooks/useSwipeNavigation";
import ConfirmDelete from "@/components/ui/ConfirmDelete";


interface Props {
  trip: Trip;
  days: Day[];
  initialPeople: Person[];
  initialShareToken: string | null;
  initialGuests: ShareGuest[];
  // False when SUPABASE_SERVICE_ROLE_KEY is absent from the environment —
  // sharing can't work without it, so the section is hidden entirely.
  shareAvailable: boolean;
  /**
   * Chrome only. "page" is the standalone screen — full height, desktop
   * reading measure, back chevron. "overlay" hands the frame to the host and
   * swaps the chevron for a close cross. The form itself is identical.
   */
  variant?: "page" | "overlay";
  /** Back / close. Defaults to router.back(). */
  onDismiss?: () => void;
  /** Settings saved. Defaults to router.back(); the overlay refreshes and closes. */
  onSaved?: () => void;
  /** The journey is gone (archived, restored or deleted) — nothing to return to. */
  onLeft?: () => void;
  /** Section to bring into view on open — the Plan menu's #share deep link. */
  scrollTo?: "share" | "notes" | "entry" | null;
  /** Who has been emailed, before the share state loads (the phone preview passes it). */
  initialInvites?: { email: string; sentAt: string; acceptedAt: string | null }[];
  /** Known by the host: the owner (true) or a co-host (false). Unknown, the session decides. */
  owner?: boolean;
}

function fmtDate(dateStr: string): string {
  return new Date(dateStr + "T00:00:00").toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

function countDays(start: string, end: string): number {
  const s = new Date(start + "T00:00:00");
  const e = new Date(end + "T00:00:00");
  return Math.max(1, Math.round((e.getTime() - s.getTime()) / 86400000) + 1);
}


// A Settings group: a thin outlined box, rows divided inside it (9 Dec 2026).
const GROUP = "rounded-2xl border border-[rgba(26,26,46,0.11)] divide-y divide-[rgba(26,26,46,0.07)] overflow-hidden";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export default function TripSettingsClient({
  trip,
  days,
  initialPeople,
  initialShareToken,
  initialGuests,
  shareAvailable,
  variant = "page",
  onDismiss,
  onSaved,
  onLeft,
  scrollTo = null,
  initialInvites,
  owner,
}: Props) {
  const router = useRouter();
  // Copy to new dates is the owner's alone (7 Oct 2026); a cohost reaches
  // Settings too. The stored session, no round trip.
  // Sharing and Delete are the owner's too (20 Dec 2026). The host says which when it knows, so the owner's rows don't arrive late.
  const [isOwner, setIsOwner] = useState(owner ?? false);
  const [copying, setCopying] = useState(false);
  useEffect(() => {
    let off = false;
    // Optional chaining: a host (or a test) whose client has no auth simply shows no copy.
    createClient().auth?.getSession?.()
      .then(({ data }) => { if (!off) setIsOwner(data.session?.user?.id === trip.user_id); })
      .catch(() => {});
    return () => { off = true; };
  }, [trip.user_id]);
  const overlay = variant === "overlay";
  const scrollerRef = useRef<HTMLDivElement>(null);

  // Set below, once the save exists; closing waits for anything pending.
  const flushRef = useRef<() => Promise<boolean>>(async () => false);
  const dismiss = useCallback(async () => {
    const wrote = await flushRef.current();
    if (wrote && onSaved) { onSaved(); return; }
    if (wrote) router.refresh();
    if (onDismiss) onDismiss();
    else router.back();
  }, [onDismiss, onSaved, router]);

  // Replan this journey: save anything pending, close, and plan it where
  // "Plan it for me" does (lib/plan/replan).
  const replan = useCallback(async (mode: ReplanMode) => {
    await flushRef.current();
    const href = replanHref(trip.id, { phone: isPhone(navigator.userAgent, null), mode });
    if (overlay && onDismiss) onDismiss();
    router.push(href);
  }, [overlay, onDismiss, router, trip.id]);

  // Archive / restore / delete all end the same way: there is no longer a
  // sensible "back" for this journey, so land on the journeys list.
  const leave = useCallback(() => {
    if (onLeft) onLeft();
    else {
      router.push("/trips");
      router.refresh();
    }
  }, [onLeft, router]);

  // The Plan board's "Share itinerary" carries #share. On the page the browser
  // resolves the hash itself; inside the overlay the section lives in this
  // component's own scroller, so bring it into view by hand. Scoped to that
  // scroller — never document.getElementById, which would find the page's copy
  // if both were ever mounted.
  useEffect(() => {
    if (!scrollTo) return;
    const node = scrollerRef.current?.querySelector(`#${scrollTo}`);
    node?.scrollIntoView({ block: "start" });
  }, [scrollTo]);

  // Form state
  const [title, setTitle] = useState(trip.title);
  // Sharing, all of it, right here: email + Send, the link + Copy, who has
  // it. It used to be a row that opened a sheet with the same fields one tap
  // further away (Brennan, from his phone, Sep 2026).
  const [shareEmail, setShareEmail] = useState("");
  const [shareSending, setShareSending] = useState(false);
  const [shareSentTo, setShareSentTo] = useState<string | null>(null);
  const [shareToken, setShareToken] = useState<string | null>(initialShareToken);
  const [guests, setGuests] = useState<ShareGuest[]>(initialGuests);
  // Who has been emailed a link, joined or not. Sending the same address twice
  // touches one row, so this is the answer to "have I already sent this to
  // them?" — the question Brennan kept having to guess at (19 Sep 2026).
  const [invites, setInvites] = useState<{ email: string; sentAt: string; acceptedAt: string | null }[]>(initialInvites ?? []);
  const [linkBusy, setLinkBusy] = useState(false);
  // Joined guests by name, then anyone emailed who hasn't joined: each person once (lib/share/people).
  const sharePeople = listPeople(guests, invites);
  // Three or more fold into one row of faces that opens in place (9 Dec 2026).
  const [peopleOpen, setPeopleOpen] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  // What renders must not depend on `window`: the server has none, so a
  // window-gated value makes the server's HTML and the browser's first render
  // disagree and hydration fails (React #425/#422 on every load of this page
  // until Sept 2026). The PATH is the same in both places and decides what is
  // drawn; the absolute form is only ever needed inside a click handler, where
  // `window` certainly exists.
  const sharePath = shareToken ? `/journey/${shareToken}` : null;
  const absoluteShareUrl = () => (sharePath ? `${window.location.origin}${sharePath}` : null);
  // Whether the share state has come back: the walkthrough waits for it, so a
  // journey shared only by email invite never reads as never shared.
  const [shareKnown, setShareKnown] = useState(!shareAvailable);
  const refreshShare = useCallback(() => {
    if (!shareAvailable) return;
    loadShareState(trip.id)
      .then((s) => { setShareToken(s.shareToken); setGuests(s.guests); setInvites(s.invites); })
      .catch(() => { /* the server-rendered state stands */ })
      .finally(() => setShareKnown(true));
  }, [shareAvailable, trip.id]);
  useEffect(() => { refreshShare(); }, [refreshShare]);
  // Shared before (a link, a guest, an invite): this walkthrough stays quiet.
  useWalkthrough("share", { ready: shareKnown, used: !!shareToken || guests.length > 0 || invites.length > 0 });
  const [destination, setDestination] = useState(trip.destination);
  const [startDate, setStartDate] = useState(trip.start_date);
  const [endDate, setEndDate] = useState(trip.end_date);
  // Adults, kids with ages, seniors (lib/party), saved as party_size + party_ages.
  const [party, setParty] = useState(() => partyFrom(trip.party_size, trip.party_ages));
  // Set when the journey is made; Settings no longer switches it (9 Dec 2026, Brennan:
  // "not necessary"). Still saved as-is with the other fields.
  const cruise = trip.cruise === true;


  // UI state
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  // Their grab handles pull, and a pull closes only them, never Settings (9 Dec 2026).
  const dateDrag = useSheetDrag(() => setShowDatePicker(false));
  const [deleting, setDeleting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [warning, setWarning] = useState<string | null>(null);
  // A refused shortening offers to move the plans for you (27 Sep 2026).
  const [moveOffer, setMoveOffer] = useState<{ start: string; end: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Calendar picker state (isolated — only committed on Done)
  const [calYear, setCalYear] = useState(
    () => new Date(trip.start_date + "T00:00:00").getFullYear()
  );
  const [calMonth, setCalMonth] = useState(
    () => new Date(trip.start_date + "T00:00:00").getMonth()
  );
  const [pickStart, setPickStart] = useState<string | null>(trip.start_date);
  const [pickEnd, setPickEnd] = useState<string | null>(trip.end_date);
  const [pickPhase, setPickPhase] = useState<"start" | "end">("start");

  // Derived
  const nightCount = Math.max(0, countDays(startDate, endDate) - 1);
  const dateRangeDisplay = `${fmtDate(startDate)} → ${fmtDate(endDate)}`;


  // ── Handlers ───────────────────────────────────────────────────────────────

  // ── Saves as you go ────────────────────────────────────────────
  // Every field writes itself a moment after you stop typing, the way Notes
  // and cards always have. There is no Save button: it was the only thing
  // standing between an edit and ×, and × won (audit, 23 Sep 2026).
  const startState = startDate, endState = endDate;
  const persist = async (opts: { move?: { start: string; end: string } } = {}): Promise<boolean> => {
    const startDate = opts.move?.start ?? startState;
    const endDate = opts.move?.end ?? endState;
    if (!title.trim()) { setError("A journey needs a name."); return false; }

    setSaving(true);
    setError(null);

    const supabase = createClient();

    try {
      // What the new dates do to the days (lib/tripDays, 27 Sep 2026): read
      // fresh, so a second change in a row does not work from stale dates.
      // Only a change of dates touches the days; a new title or party size does not.
      const datesChanged = startDate !== savedDates.current.start || endDate !== savedDates.current.end;
      // The refusal below puts the dates back, which saves again; only a new
      // change of dates may clear what it said, or the offer vanished a second
      // after it appeared (found live, 27 Sep 2026).
      if (datesChanged) { setWarning(null); setMoveOffer(null); }
      const { data: freshDays } = datesChanged ? await supabase.from("days").select("id, date, day_number").eq("trip_id", trip.id) : { data: null };
      const current = (freshDays ?? days) as { id: string; date: string; day_number: number }[];
      const plan = datesChanged ? planDayChanges(current, startDate, endDate) : { update: [], insert: [], remove: [] as string[] };

      // Block save if the change would remove days that have cards
      if (plan.remove.length > 0) {
        const { count } = await supabase
          .from("cards")
          .select("id", { count: "exact", head: true })
          .in("day_id", plan.remove);

        if (count && count > 0 && !opts.move) {
          const first = current.filter((d) => plan.remove.includes(d.id)).sort((x, y) => x.date.localeCompare(y.date))[0];
          const cardLabel = count === 1 ? "1 plan" : `${count} plans`;
          const when = new Date(first.date + "T00:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
          setWarning(`${when} has ${cardLabel}.`);
          setMoveOffer({ start: startDate, end: endDate });
          // The dates go back to what is saved, so nothing shows that isn't true.
          setStartDate(savedDates.current.start);
          setEndDate(savedDates.current.end);
          setSaving(false);
          return false;
        }
      }

      // Update trips table — title, destination, dates, who is travelling
      const { error: tripError } = await supabase
        .from("trips")
        .update({
          title: title.trim(),
          destination: destination.trim(),
          start_date: startDate,
          end_date: endDate,
          party_size: sizeOf(party),
          party_ages: agesFrom(party, trip.party_ages),
          cruise,
        })
        .eq("id", trip.id);

      if (tripError) {
        setError("Couldn't save that. Check your connection and try again.");
        setSaving(false);
        return false;
      }

      // The day rows below were written unchecked and the screen said Saved
      // either way; a failure part-way now says so (audit, 23 Sep 2026).
      const failed = (e: { message?: string } | null) => {
        if (!e) return false;
        setError("The dates saved, but the days didn't all update. Try again.");
        setSaving(false);
        return true;
      };

      // Shortening with plans on the dropped days: they move to the nearest
      // day that stays, at the end of its list, before the days go.
      if (opts.move && plan.remove.length) {
        const home = rehomeDays(current.filter((d) => plan.remove.includes(d.id)), current.filter((d) => !plan.remove.includes(d.id)));
        const targets = Array.from(new Set(Object.values(home)));
        const [{ data: moving }, { data: there }] = await Promise.all([
          supabase.from("cards").select("id, day_id, position").in("day_id", plan.remove).order("position"),
          supabase.from("cards").select("day_id, position").in("day_id", targets),
        ]);
        const next: Record<string, number> = {};
        for (const c of (there ?? []) as { day_id: string; position: number | null }[]) next[c.day_id] = Math.max(next[c.day_id] ?? 0, c.position ?? 0);
        for (const c of (moving ?? []) as { id: string; day_id: string }[]) {
          const to = home[c.day_id]; if (!to) continue;
          next[to] = (next[to] ?? 0) + 1;
          const { error: mvErr } = await supabase.from("cards").update({ day_id: to, position: next[to] }).eq("id", c.id);
          if (failed(mvErr)) return false;
        }
      }
      if (plan.remove.length) {
        const { error: delErr } = await supabase.from("days").delete().in("id", plan.remove);
        if (failed(delErr)) return false;
      }
      for (const u of plan.update) {
        const was = current.find((x) => x.id === u.id);
        if (was && was.date === u.date && was.day_number === u.day_number) continue;
        const { error: dayErr } = await supabase.from("days").update({ date: u.date, day_number: u.day_number }).eq("id", u.id);
        if (failed(dayErr)) return false;
      }
      if (plan.insert.length) {
        const { error: insErr } = await supabase.from("days").insert(plan.insert.map((n) => ({
          id: crypto.randomUUID(), trip_id: trip.id, date: n.date, day_number: n.day_number, day_name: null, // no placeholder "Day N" name: it showed as a label (7 Oct 2026)
        })));
        if (failed(insErr)) return false;
      }

      savedDates.current = { start: startDate, end: endDate };
      if (opts.move) { setStartDate(startDate); setEndDate(endDate); }
      setSaving(false);
      return true;
    } catch {
      setError("Couldn't save that. Check your connection and try again.");
      setSaving(false);
      return false;
    }
  };

  // What the database holds, so a refused shortening can put the dates back.
  const savedDates = useRef({ start: trip.start_date, end: trip.end_date });
  // Debounced: a name is typed a letter at a time, and each letter is not a
  // save. Dates and travellers change in one tap and save as quickly.
  const [savedOnce, setSavedOnce] = useState(false);
  const pending = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const persistRef = useRef(persist);
  persistRef.current = persist;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    pending.current = true;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      pending.current = false;
      if (await persistRef.current()) setSavedOnce(true);
    }, 700);
  }, [title, destination, party, startDate, endDate, cruise]);
  // The overlay can also close from outside — a swipe down, Escape, the
  // backdrop — without going through dismiss. Whatever is still waiting is
  // sent on the way out rather than dropped.
  useEffect(() => () => {
    if (!pending.current) return;
    if (timer.current) clearTimeout(timer.current);
    pending.current = false;
    void persistRef.current();
  }, []);
  const everSaved = useRef(false);
  everSaved.current = savedOnce;
  flushRef.current = async () => {
    if (pending.current) {
      if (timer.current) clearTimeout(timer.current);
      pending.current = false;
      const ok = await persistRef.current();
      if (!ok) return everSaved.current;
      return true;
    }
    return everSaved.current;
  };

  const handleArchive = async () => {
    const supabase = createClient();
    const failure = await setTripArchived(supabase, trip.id, true);
    if (failure) {
      console.error("Failed to archive journey:", failure);
      setError("Couldn't archive this journey — please try again.");
      return;
    }
    leave();
    // Said and undoable (27 Sep 2026): the journey used to just vanish.
    toast({
      message: `"${trip.title}" archived`,
      undo: async () => { await setTripArchived(createClient(), trip.id, false); router.refresh(); },
      duration: 8000,
    });
  };

  const handleRestore = async () => {
    const supabase = createClient();
    const failure = await setTripArchived(supabase, trip.id, false);
    if (failure) {
      console.error("Failed to restore journey:", failure);
      setError("Couldn't restore this journey — please try again.");
      return;
    }
    leave();
  };

  const { toast } = useToast();

  const sendShare = async (e: React.FormEvent) => {
    e.preventDefault();
    const to = shareEmail.trim();
    if (!to || shareSending) return;
    setShareSending(true);
    try {
      const res = await fetch("/api/share/send-invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trip_id: trip.id, email: to }),
      });
      const data = (await res.json()) as { sent?: boolean; reason?: string; url?: string; detail?: string; error?: string };
      if (data.sent) {
        setShareSentTo(to);
        setShareEmail("");
        refreshShare();
        toast({ message: `Sent to ${to}` });
        return;
      }
      if (data.error) { toast({ message: data.error }); return; }
      if (data.reason === "provider-error") { toast({ message: data.detail ?? "The mail provider refused it." }); return; }
      const link = data.url ?? absoluteShareUrl();
      if (link) {
        const subject = encodeURIComponent(`Join me on ${trip.title ?? "this journey"}`);
        const body = encodeURIComponent(`Here's the plan — open this to see it:\n\n${link}\n`);
        window.location.href = `mailto:${encodeURIComponent(to)}?subject=${subject}&body=${body}`;
      } else {
        toast({ message: "Couldn't send that. Try the link instead." });
      }
    } catch {
      toast({ message: "Couldn't send that. Your connection may be down." });
    } finally {
      setShareSending(false);
    }
  };

  const createLink = async () => {
    if (linkBusy) return;
    setLinkBusy(true);
    try {
      const token = await createShareLink(trip.id);
      setShareToken(token);
    } catch {
      toast({ message: "Couldn't create the link. Try again." });
    } finally {
      setLinkBusy(false);
    }
  };
  const copyLink = async () => {
    const url = absoluteShareUrl();
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      toast({ message: "Link copied" });
    } catch {
      toast({ message: "Couldn't copy. Long-press the link to copy it." });
    }
  };
  const revokeLink = async () => {
    if (linkBusy) return;
    setLinkBusy(true);
    try {
      await revokeShareLink(trip.id);
      setShareToken(null);
      // Guests are NOT cleared: they joined, and joining (not the link) is
      // what lets them in. The list stays so they can still be removed.
      setConfirmRevoke(false);
      toast({ message: revokeToast(guests.length) });
    } catch {
      toast({ message: "Couldn't revoke the link. Try again." });
    } finally {
      setLinkBusy(false);
    }
  };
  // The Can edit switch (20 Dec 2026): flips at once, puts itself back if the save fails.
  const flipCanEdit = async (userId: string, canEdit: boolean) => {
    setGuests((prev) => prev.map((g) => (g.userId === userId ? { ...g, canEdit } : g)));
    try {
      await setGuestCanEdit(trip.id, userId, canEdit);
    } catch {
      setGuests((prev) => prev.map((g) => (g.userId === userId ? { ...g, canEdit: !canEdit } : g)));
      toast({ message: "Couldn't change that. Try again." });
    }
  };

  const dropGuest = async (userId: string) => {
    const gone = guests.find((g) => g.userId === userId);
    setGuests((prev) => prev.filter((g) => g.userId !== userId));
    setConfirmRemove(null);
    try {
      await removeGuest(trip.id, userId);
      toast({ message: `Removed ${gone?.name ?? gone?.email ?? "them"}` });
    } catch {
      if (gone) setGuests((prev) => [...prev, gone]);
      toast({ message: "Couldn't remove them. Try again." });
    }
  };

  const handleDelete = async () => {
    if (deleting) return;
    setDeleting(true);
    const failure = await deleteJourney(createClient(), trip.id);
    if (failure) {
      setDeleting(false);
      toast({ message: failure });
      return;
    }
    leave();
  };

  // ── Calendar picker helpers ─────────────────────────────────────────────────

  const openDatePicker = () => {
    const d = new Date(startDate + "T00:00:00");
    setCalYear(d.getFullYear());
    setCalMonth(d.getMonth());
    setPickStart(startDate);
    setPickEnd(endDate);
    setPickPhase("start");
    setShowDatePicker(true);
  };

  const prevMonth = () => {
    if (calMonth === 0) { setCalMonth(11); setCalYear((y) => y - 1); }
    else setCalMonth((m) => m - 1);
  };
  const nextMonth = () => {
    if (calMonth === 11) { setCalMonth(0); setCalYear((y) => y + 1); }
    else setCalMonth((m) => m + 1);
  };  // Swipe the month left or right; the arrows stay (6 Oct 2026, Brennan:
  // "scroll left and right without using the arrows").
  const monthSwipe = useSwipeNavigation({ onSwipeLeft: nextMonth, onSwipeRight: prevMonth });


  const handleDayClick = (dateStr: string) => {
    if (pickPhase === "start") {
      setPickStart(dateStr);
      setPickEnd(null);
      setPickPhase("end");
    } else {
      if (pickStart && dateStr < pickStart) {
        setPickStart(dateStr);
        setPickEnd(null);
        // stay in end phase
      } else {
        setPickEnd(dateStr);
        setPickPhase("start");
      }
    }
  };

  const handleDateDone = () => {
    if (pickStart) setStartDate(pickStart);
    if (pickEnd) setEndDate(pickEnd);
    else if (pickStart) setEndDate(pickStart);
    setShowDatePicker(false);
  };

  // Escape closes the innermost thing first. Inside an overlay this listener
  // runs alongside the shell's, which skips Escape while a nested sheet is
  // marked open — so one keypress backs out of the picker, not the screen.
  useEffect(() => {
    if (!showDatePicker && !showDeleteConfirm) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setShowDatePicker(false);
      setShowDeleteConfirm(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [showDatePicker, showDeleteConfirm]);

  const calCells = calendarGrid(calYear, calMonth);

  const calNights =
    pickStart && pickEnd ? Math.max(0, countDays(pickStart, pickEnd) - 1) : null;
  const calSummary =
    pickStart && pickEnd
      ? `${fmtDate(pickStart)} → ${fmtDate(pickEnd)} · ${calNights} night${calNights !== 1 ? "s" : ""}`
      : pickStart
      ? `${fmtDate(pickStart)} → …`
      : "Select start date";

  // ── Render ──────────────────────────────────────────────────────────────────

  return (
    <div className={overlay ? "flex-1 min-h-0 flex flex-col bg-white" : "flex flex-col min-h-dvh bg-white"}>
      {/* Sticky header. Same row in both hosts; only the dismiss glyph
          changes — a back chevron on the page, a close cross in the overlay. */}
      <div className="flex items-center h-11 border-b border-gray-100 flex-shrink-0 relative bg-white sticky top-0 z-10">
        <button
          onClick={dismiss}
          className="flex items-center justify-center w-11 h-11 text-gray-500 hover:text-gray-800 transition-colors flex-shrink-0"
          aria-label={overlay ? "Close" : "Back"}
        >
          {overlay ? (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
              stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          ) : (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none"
              stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="15 18 9 12 15 6" />
            </svg>
          )}
        </button>
        <span className="absolute left-0 right-0 text-center text-[16px] font-semibold text-gray-900 pointer-events-none">
          Settings
        </span>
        {/* No Save button: every field saves itself. This says it did. */}
        <span
          className="absolute right-3 text-[12.5px] pointer-events-none"
          style={{ color: "rgba(26,26,46,0.55)" }}
          aria-live="polite"
        >
          {saving ? "Saving…" : savedOnce && !error && !warning ? "Saved ✓" : ""}
        </span>
      </div>

      {/* Scrollable content. pb-24 in the overlay is the phone keyboard's room
          to scroll the last field clear of itself. */}
      <div
        ref={scrollerRef}
        className={
          overlay
            ? "flex-1 min-h-0 overflow-y-auto w-full pb-24 scroll-pb-24"
            : "flex-1 min-h-0 overflow-y-auto md:max-w-[880px] md:mx-auto md:w-full md:px-10 md:pt-12 md:pb-16"
        }
      >

        {/* ── Settings, rebuilt 9 Dec 2026 to Roam's own rules (mock settings2, prototype
            reviewed on his phone). The name IS the heading and the place sits under it,
            both typed in place: no grey caps label introducing a line. Every other row
            is named by a small icon. Groups are thin outlined boxes on white: hairlines
            alone floated, grey fills read as bubbles. Every change happens on its row;
            nothing opens a sheet that holds a field. The cover photo went: it was not a
            control and it took the top of the screen. ── */}

        {/* ── Alerts ── */}
        {warning && (
          <div className="mx-5 mt-3 px-3 py-2.5 bg-amber-50 border border-amber-100 rounded-xl">
            <p className="text-[13px] text-amber-700 font-medium">{warning}</p>
            {moveOffer && (
              <button
                type="button"
                onClick={async () => { const m = moveOffer; if (await persist({ move: m })) { setSavedOnce(true); toast({ message: "Plans moved and dates saved" }); } }}
                className="mt-2 text-[13px] font-semibold text-[#1A1A2E] underline underline-offset-2"
              >
                Move them to the nearest day and shorten
              </button>
            )}
          </div>
        )}
        {error && (
          <div className="mx-5 mt-3 px-3 py-2.5 bg-red-50 border border-red-100 rounded-xl">
            <p className="text-[13px] text-red-600 font-medium">{error}</p>
          </div>
        )}

        <div className="px-5 pb-6">
          {/* The name and the place, typed straight into the heading. */}
          <div className="pt-6 pb-4">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              aria-label="Journey name"
              placeholder="Journey name"
              className="w-full text-[26px] font-display leading-tight text-[#1A1A2E] bg-transparent outline-none placeholder:text-gray-300"
            />
            <input
              type="text"
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
              aria-label="Destination"
              placeholder="City, Country"
              className="w-full text-[15px] mt-1 bg-transparent outline-none placeholder:text-gray-300"
              style={{ color: "rgba(26,26,46,0.5)" }}
            />
          </div>

          {/* The journey: when, and who. */}
          <div className={GROUP} data-testid="settings-group">
            <button onClick={openDatePicker} aria-label={`Dates: ${dateRangeDisplay}`} className="w-full flex items-center px-4 min-h-[52px] py-2 text-left">
              <SettingsGlyph name="calendar" />
              <span className="flex-1 min-w-0 flex items-center justify-between gap-2 text-[15px] text-[#1A1A2E]">
                <span>{dateRangeDisplay}</span>
                <span style={{ color: "rgba(26,26,46,0.5)" }}>{nightCount} night{nightCount !== 1 ? "s" : ""}</span>
              </span>
              <span aria-hidden="true" className="text-[14px] flex-shrink-0 ml-2" style={{ color: "rgba(26,26,46,0.5)" }}>›</span>
            </button>
            <PartyPicker party={party} onChange={setParty} labelClass="text-gray-400" glyph={<SettingsGlyph name="people" />} />
            {isOwner && <ReplanRow glyph={<SettingsGlyph name="replan" />} onPick={(m) => void replan(m)} />}
          </div>

          {TRAVELLERS_ENABLED && (
            <TravellersSection tripId={trip.id} initialPeople={initialPeople} />
          )}

          {/* Its plans: what's booked, and what the passports need. The cruise switch
              went (9 Dec 2026): a journey is a cruise from the day it is made. */}
          <div className={`${GROUP} mt-3.5`}>
            <BookingsSection tripId={trip.id} days={days} endDate={trip.end_date} glyph={<SettingsGlyph name="bag" />} onLeave={onDismiss} />
            <EntrySection
              tripId={trip.id}
              destination={trip.destination}
              startDate={trip.start_date}
              defaultOpen={scrollTo === "entry"}
              glyph={<SettingsGlyph name="badge" />}
            />
          </div>

          {/* Its people, one block: who has it, Invite by email on its own row, the link.
              id anchors the Plan menu's "Share itinerary" deep link (#share). */}
          {shareAvailable && (
            <div id="share" className={`${GROUP} mt-3.5`} style={{ scrollMarginTop: 24 }}>
              {sharePeople.length >= FOLD_AT && (() => {
                const sum = peopleSummary(sharePeople);
                return (
                  <button type="button" onClick={() => setPeopleOpen((v) => !v)} aria-expanded={peopleOpen}
                    className="w-full flex items-center px-4 min-h-[52px] py-2 text-left" data-testid="people-fold">
                    <span className="flex mr-3 flex-shrink-0">
                      {sharePeople.slice(0, 4).map((p, i) => (
                        <span key={p.key} style={{ marginLeft: i ? -8 : 0 }}><Face letter={faceLetter(p.label)} colour={faceColour(p.key)} size={26} /></span>
                      ))}
                    </span>
                    <span className="flex-1 min-w-0 flex items-center justify-between gap-2 text-[15px] text-[#1A1A2E]">
                      <span className="truncate">{sum.label}</span>
                      {sum.waiting && <span className="text-[13px] flex-shrink-0" style={{ color: "rgba(26,26,46,0.5)" }}>{sum.waiting}</span>}
                    </span>
                    <span aria-hidden="true" className="text-[14px] flex-shrink-0 ml-2" style={{ color: "rgba(26,26,46,0.5)", display: "inline-block", transform: peopleOpen ? "rotate(90deg)" : "none" }}>›</span>
                  </button>
                );
              })()}
              {(sharePeople.length < FOLD_AT || peopleOpen) && (
                <>
                  {isOwner && (
                    <div className="flex items-center px-4 min-h-[52px] py-2">
                      <span className="w-6 mr-3.5 flex justify-center"><Face letter="Y" colour="#3B5B7A" /></span>
                      <span className="flex-1 text-[15px] text-[#1A1A2E]">You</span>
                      <span className="text-[13px]" style={{ color: "rgba(26,26,46,0.5)" }}>Owner</span>
                    </div>
                  )}
                  {/* Tapping a joined name offers to take them off; they stay listed after the
                      link is revoked, since membership, not the link, lets them in. */}
                  {sharePeople.map((p) => (
                    <div key={p.key} className="flex items-center px-4 min-h-[52px] py-2 gap-2">
                      <span className="w-6 mr-1.5 flex justify-center flex-shrink-0"><Face letter={faceLetter(p.label)} colour={faceColour(p.key)} /></span>
                      {p.userId && confirmRemove === p.userId ? (
                        <>
                          <span className="flex-1 min-w-0 truncate text-[15px] text-[#1A1A2E]">{p.label}</span>
                          <button type="button" onClick={() => dropGuest(p.userId!)} className="h-11 px-2 text-[14px]" style={{ color: "#A8372B" }}>Remove</button>
                          <button type="button" onClick={() => setConfirmRemove(null)} className="h-11 px-1 text-[14px]" style={{ color: "rgba(26,26,46,0.62)" }}>Keep</button>
                        </>
                      ) : p.userId && !isOwner ? (
                        // A co-host sees who has it and what they can do; changing that is the owner's.
                        <span className="flex-1 min-w-0 flex flex-col justify-center min-h-[44px]">
                          <span className="truncate text-[15px] text-[#1A1A2E]">{p.label}</span>
                          <span className="truncate text-[12.5px]" style={{ color: p.canEdit ? "#1A1A2E" : "rgba(26,26,46,0.5)" }}>{p.canEdit ? "Can make changes" : "View only"}</span>
                        </span>
                      ) : p.userId ? (
                        <>
                          {/* Tapping the name still offers Remove; the switch beside it is Can edit, and
                              the line under the name says what it means right now. */}
                          <button type="button" onClick={() => setConfirmRemove(p.userId!)} title={p.email ?? undefined} aria-label={`Remove ${p.label}`}
                            className="flex-1 min-w-0 min-h-[44px] flex flex-col justify-center text-left">
                            <span className="truncate text-[15px] text-[#1A1A2E]">{p.label}</span>
                            <span className="truncate text-[12.5px]" style={{ color: p.canEdit ? "#1A1A2E" : "rgba(26,26,46,0.5)" }}>{p.canEdit ? "Can make changes" : "View only"}</span>
                          </button>
                          <button type="button" role="switch" aria-checked={p.canEdit} aria-label={`${p.label} can edit`}
                            onClick={() => flipCanEdit(p.userId!, !p.canEdit)}
                            className="relative flex-shrink-0 w-11 h-[26px] rounded-full transition-colors duration-200"
                            style={{ background: p.canEdit ? "#1A1A2E" : "#D8D6D1" }}>
                            <span aria-hidden="true" className="absolute top-[2px] w-[22px] h-[22px] rounded-full bg-white transition-all duration-200"
                              style={{ left: p.canEdit ? 20 : 2, boxShadow: "0 1px 3px rgba(0,0,0,0.25)" }} />
                          </button>
                        </>
                      ) : (
                        <span className="flex-1 min-w-0 flex items-center justify-between gap-2">
                          <span className="truncate text-[15px]" style={{ color: "rgba(26,26,46,0.72)" }}>{p.label}</span>
                          <span className="text-[13px] flex-shrink-0" style={{ color: "rgba(26,26,46,0.5)" }}>{p.state}</span>
                        </span>
                      )}
                    </div>
                  ))}
                </>
              )}

              {/* Inviting is adding to the list: a dotted + and the words, so the email box
                  reads as sharing (Brennan, 9 Dec 2026: "no one will understand" a bare box).
                  Inviting, the link and the rows below are the owner's (a co-host's server calls are refused). */}
              {isOwner && (<>
              <form onSubmit={sendShare} className="flex items-center px-4 min-h-[52px] py-1">
                <span aria-hidden="true" className="w-6 h-6 mr-3.5 flex-shrink-0 rounded-full flex items-center justify-center text-[16px] leading-none"
                  style={{ border: "1.5px dashed rgba(26,26,46,0.35)", color: "rgba(26,26,46,0.55)" }}>+</span>
                <input
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  value={shareEmail}
                  onChange={(e) => setShareEmail(e.target.value)}
                  placeholder="Invite by email"
                  aria-label="Invite by email"
                  className="flex-1 min-w-0 text-[16px] text-[#1A1A2E] bg-transparent outline-none placeholder:text-gray-400"
                />
                <button type="submit" disabled={shareSending || !shareEmail.trim()}
                  className="h-11 px-1 ml-2 text-[15px] font-semibold flex-shrink-0 disabled:opacity-30" style={{ color: "#1A1A2E" }}>
                  {shareSending ? "Sending…" : "Send"}
                </button>
              </form>
              {shareSentTo && (
                <p className="text-[12.5px] pl-[54px] pr-4 pb-2.5 -mt-1" style={{ color: "rgba(26,26,46,0.62)" }}>
                  Sent. They’ll see each change as you make it.
                </p>
              )}

              {/* The link: Copy link and the way out. Preview and Picture went (9 Dec 2026):
                  the copied link shows the guest page, and the sideways map is the whole trip. */}
              <div className="flex items-center px-4 min-h-[52px] py-1">
                <SettingsGlyph name="link" />
                {!sharePath ? (
                  <button type="button" onClick={createLink} disabled={linkBusy} className="h-11 text-[15px] text-[#1A1A2E] disabled:opacity-40">
                    {linkBusy ? "Making a link…" : "Make a link"}
                  </button>
                ) : confirmRevoke ? (
                  <span className="flex-1 min-w-0 flex items-center justify-between gap-2 text-[13px]">
                    {/* Say what really happens: revoking stops the link, it does not remove anyone who joined. */}
                    <span style={{ color: "rgba(26,26,46,0.62)" }}>{revokeWarning(guests.length)}</span>
                    <span className="flex-shrink-0 flex">
                      <button type="button" onClick={revokeLink} disabled={linkBusy} className="h-11 px-2" style={{ color: "#A8372B" }}>Revoke</button>
                      <button type="button" onClick={() => setConfirmRevoke(false)} className="h-11 px-1" style={{ color: "rgba(26,26,46,0.62)" }}>Keep</button>
                    </span>
                  </span>
                ) : (
                  <span className="flex-1 flex items-center justify-between">
                    <button type="button" onClick={copyLink} className="h-11 text-[15px] text-[#1A1A2E]">Copy link</button>
                    <button type="button" onClick={() => setConfirmRevoke(true)} className="h-11 px-1 text-[13px]" style={{ color: "rgba(26,26,46,0.5)" }}>Revoke</button>
                  </span>
                )}
              </div>
              </>)}
            </div>
          )}

          {/* Housekeeping, as plain rows; Delete last and red. Archived journeys offer Restore. The owner's alone. */}
          {isOwner && (
          <div className={`${GROUP} mt-3.5`}>
            {isOwner && (
              <button onClick={() => setCopying(true)} className="w-full flex items-center justify-between px-4 min-h-[52px] text-left text-[15px] text-[#1A1A2E]">
                Copy to new dates
                <span aria-hidden="true" className="text-[14px]" style={{ color: "rgba(26,26,46,0.5)" }}>›</span>
              </button>
            )}
            <button onClick={trip.archived ? handleRestore : handleArchive} className="w-full flex items-center px-4 min-h-[52px] text-left text-[15px] text-[#1A1A2E]">
              {trip.archived ? "Restore this journey" : "Archive this journey"}
            </button>
            <button onClick={() => setShowDeleteConfirm(true)} className="w-full flex items-center px-4 min-h-[52px] text-left text-[15px]" style={{ color: "#A8372B" }}>
              Delete journey
            </button>
          </div>
          )}
        </div>

      </div>{/* end scrollable */}

      {copying && <CopyJourneySheet trip={trip} onClose={() => setCopying(false)} onCopied={variant === "overlay" ? onDismiss : undefined} />}

      {/* ── Delete confirmation sheet ── */}
      {showDeleteConfirm && (
        <ConfirmDelete title={trip.title} onConfirm={handleDelete} onCancel={() => setShowDeleteConfirm(false)} busy={deleting} layer={90} nested />
      )}

      {/* ── Date range picker sheet ── */}
      {showDatePicker && (
        <div {...NESTED_SHEET_ATTR}>
          <div
            className="fixed inset-0 bg-black/40 z-[90]"
            onClick={() => setShowDatePicker(false)}
          />
          <div
            ref={dateDrag.sheetRef}
            onTouchStart={dateDrag.onTouchStart}
            onTouchMove={dateDrag.onTouchMove}
            onTouchEnd={dateDrag.onTouchEnd}
            onTouchCancel={dateDrag.onTouchCancel}
            className="fixed bottom-0 left-0 right-0 bg-white rounded-t-2xl z-[90] max-w-mobile mx-auto flex flex-col"
            style={{ maxHeight: "90%" }}
          >
            {/* Drag handle */}
            <div className="flex justify-center pt-3 pb-1 flex-shrink-0">
              <div className="w-9 h-1 bg-gray-200 rounded-full" />
            </div>

            {/* Sheet title */}
            <p className="text-center font-display italic text-base text-gray-900 pb-3 flex-shrink-0">
              Select dates
            </p>

            <div className="flex-1 min-h-0 overflow-y-auto px-4 pb-2">
              {/* Month navigation */}
              <div className="flex items-center justify-between mb-4">
                <button
                  onClick={prevMonth}
                  className="w-8 h-8 flex items-center justify-center text-gray-400 hover:text-gray-700 transition-colors"
                  aria-label="Previous month"
                >
                  ‹
                </button>
                <span className="text-[14px] font-semibold text-gray-800">
                  {MONTHS[calMonth]} {calYear}
                </span>
                <button
                  onClick={nextMonth}
                  className="w-8 h-8 flex items-center justify-center text-gray-400 hover:text-gray-700 transition-colors"
                  aria-label="Next month"
                >
                  ›
                </button>
              </div>

              {/* Day-of-week headers */}
              <div className="grid grid-cols-7 mb-1">
                {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
                  <div
                    key={i}
                    className="h-7 flex items-center justify-center text-[9px] text-gray-400 uppercase"
                  >
                    {d}
                  </div>
                ))}
              </div>

              {/* Calendar grid */}
              <div className="grid grid-cols-7" data-testid="month-grid" {...monthSwipe}>
                {calCells.map((dateStr, i) => {
                  if (!dateStr) return <div key={`e-${i}`} className="h-9" />;
                  const dayNum = parseInt(dateStr.split("-")[2]);
                  const isStartSel = dateStr === pickStart;
                  const isEndSel = dateStr === pickEnd;
                  const isSelected = isStartSel || isEndSel;
                  const inRange =
                    !!(pickStart && pickEnd && dateStr > pickStart && dateStr < pickEnd);
                  return (
                    <div
                      key={dateStr}
                      className={`relative h-9 flex items-center justify-center ${
                        inRange ? "bg-[#1A1A2E]/10" : ""
                      }`}
                    >
                      <button
                        onClick={() => handleDayClick(dateStr)}
                        className={`w-8 h-8 flex items-center justify-center text-[13px] transition-colors ${
                          isSelected
                            ? "bg-[#1A1A2E] text-white rounded-md"
                            : "text-gray-800 hover:bg-gray-100 rounded-md"
                        }`}
                      >
                        {dayNum}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Footer — summary + Done */}
            <div className="flex-shrink-0 flex items-center justify-between px-5 py-4 border-t border-gray-50">
              <p className="font-display italic text-[12px] text-gray-400 flex-1 pr-3">
                {calSummary}
              </p>
              <button
                onClick={handleDateDone}
                disabled={!pickStart || !pickEnd}
                className="bg-[#1A1A2E] text-white text-xs font-semibold rounded-full px-5 py-2 disabled:opacity-40 active:scale-95 transition-all"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
