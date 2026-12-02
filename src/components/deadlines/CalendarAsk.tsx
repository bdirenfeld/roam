"use client";

/**
 * "Remind you to book?" (2 Dec 2026, Brennan approved the flow mock v3b). Booking deadlines live on
 * their card and in the phone's calendar; this sheet is the one time Roam asks to connect the two.
 *
 * It opens:
 *  - the first time a deadline is set on a card (cards/CardBookBy calls askForCalendar),
 *  - on opening a trip whose deadlines an AI set through the connector, while there is no calendar yet,
 *  - from the Reminders tile in the trip's ··· menu (force: also after "Not now", and to add another phone).
 * "Not now" is remembered on this device and never asks again. One tap subscribes: an iPhone or Mac
 * opens webcal:// (Apple's own "Subscribe?" box follows; Roam can't skip it), Android opens Google
 * Calendar, a computer picks. The feed (/api/calendar/<token>.ics) then keeps itself up to date.
 *
 * Mounted by AppMenu, which every trip screen has; only the first host on a page answers.
 */
import { createPortal } from "react-dom";
import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { getAuthUser } from "@/lib/supabase/authUser";
import { useToast } from "@/components/ui/Toast";
import { calendarLinks, isDone, type Deadline } from "@/lib/deadlines/deadlines";
import { askPreview, calendarTarget, eventTitle, shouldAskOnOpen } from "@/lib/deadlines/calendarAsk";

const INK = "#1A1A2E";
const EVENT = "roam:calendar-ask";
const DISMISSED = "roam.calendarAsk.dismissed";
const ASKED_THIS_VISIT = "roam.calendarAsk.asked";

export interface CalendarAskDetail {
  tripId: string;
  /** From the menu: open even after "Not now", or when the calendar is already on. */
  force?: boolean;
  /** The deadline just set, for the preview. */
  deadline?: Pick<Deadline, "title" | "due_at" | "time_zone">;
}

/** Open the sheet (it decides for itself whether to, unless forced). */
export function askForCalendar(detail: CalendarAskDetail) {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(EVENT, { detail }));
}

let owner: symbol | null = null;
const store = (s: "local" | "session") => { try { return s === "local" ? window.localStorage : window.sessionStorage; } catch { return null; } };

interface State { tripId: string; next: Pick<Deadline, "title" | "due_at" | "time_zone"> | null; on: boolean; force: boolean }

/** Never throws: a page without a signed-in owner (a guest, a test) simply gets no ask. */
async function look(tripId: string) {
  try { return await lookUp(tripId); } catch { return null; }
}

async function lookUp(tripId: string) {
  const supabase = createClient();
  const user = await getAuthUser(supabase);
  if (!user) return null;
  const [{ data: trip }, { data: feed }, { data: rows }] = await Promise.all([
    supabase.from("trips").select("user_id, archived_at").eq("id", tripId).maybeSingle(),
    supabase.from("calendar_feeds").select("token").eq("user_id", user.id).maybeSingle(),
    supabase.from("trip_deadlines").select("id, trip_id, title, due_at, time_zone, card_id, done_at").eq("trip_id", tripId).is("done_at", null).gt("due_at", new Date().toISOString()).order("due_at"),
  ]);
  const list = (rows ?? []) as Deadline[];
  const ids = list.map((d) => d.card_id).filter((x): x is string => !!x);
  const { data: bk } = ids.length ? await supabase.from("cards").select("id").in("id", ids).eq("confirmed", true) : { data: [] };
  const booked = new Set(((bk ?? []) as { id: string }[]).map((c) => c.id));
  const t = trip as { user_id?: string; archived_at?: string | null } | null;
  // An archived trip is out of the calendar feed (api/calendar), so nothing to offer for it.
  const upcoming = t?.archived_at ? [] : list.filter((d) => !isDone(d, booked));
  return {
    userId: user.id,
    owner: t?.user_id === user.id,
    token: (feed as { token?: string } | null)?.token ?? null,
    upcoming,
  };
}

export default function CalendarAsk({ tripId }: { tripId: string | null }) {
  const me = useRef(Symbol("calendar-ask"));
  const [mine, setMine] = useState(false);
  const [state, setState] = useState<State | null>(null);
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    if (owner) return;
    owner = me.current; setMine(true);
    const self = me.current;
    return () => { if (owner === self) owner = null; };
  }, []);

  // Opening a trip whose deadlines were set elsewhere (an AI, through the connector).
  useEffect(() => {
    if (!mine || !tripId) return;
    if (store("local")?.getItem(DISMISSED) || store("session")?.getItem(`${ASKED_THIS_VISIT}:${tripId}`)) return;
    let off = false;
    void look(tripId).then((l) => {
      if (off || !l) return;
      if (!shouldAskOnOpen({ owner: l.owner, hasToken: !!l.token, dismissed: false, upcoming: l.upcoming.length })) return;
      store("session")?.setItem(`${ASKED_THIS_VISIT}:${tripId}`, "1");
      setState({ tripId, next: l.upcoming[0], on: false, force: false });
    });
    return () => { off = true; };
  }, [mine, tripId]);

  // A deadline just set on a card, or the menu's Calendar tile.
  useEffect(() => {
    if (!mine) return;
    const on = (e: Event) => {
      const d = (e as CustomEvent<CalendarAskDetail>).detail;
      if (!d?.tripId) return;
      if (!d.force && store("local")?.getItem(DISMISSED)) return;
      void look(d.tripId).then((l) => {
        if (!l || !l.owner) return;
        if (!d.force && l.token) return;
        setState({ tripId: d.tripId, next: d.deadline ?? l.upcoming[0] ?? null, on: !!l.token, force: !!d.force });
      });
    };
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, [mine]);

  const close = useCallback((dismiss: boolean) => {
    if (dismiss && state && !state.force) store("local")?.setItem(DISMISSED, "1");
    setState(null);
  }, [state]);

  const subscribe = async (which: "google" | "webcal") => {
    if (busy) return;
    setBusy(true);
    try {
      const supabase = createClient();
      const user = await getAuthUser(supabase);
      if (!user) return;
      const { data: feed } = await supabase.from("calendar_feeds").select("token").eq("user_id", user.id).maybeSingle();
      let t = (feed as { token?: string } | null)?.token ?? null;
      if (!t) {
        const fresh = Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"[b % 64]).join("");
        const { error } = await supabase.from("calendar_feeds").insert({ user_id: user.id, token: fresh });
        if (error) { toast({ message: "Couldn't connect your calendar. Try again." }); return; }
        t = fresh;
      }
      const links = calendarLinks(window.location.origin, t);
      setState(null);
      if (which === "google") window.open(links.google, "_blank", "noopener");
      else window.location.href = links.webcal;
    } finally {
      setBusy(false);
    }
  };

  if (!mine || !state) return null;
  const viewerTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const target = calendarTarget(navigator.userAgent);
  const primary = "w-full rounded-xl py-3.5 text-[14.5px] font-semibold active:opacity-80";

  return createPortal(
    <div className="fixed inset-0 z-[90]" data-testid="calendar-ask">
      <button type="button" aria-label="Close" className="absolute inset-0 bg-black/40" onClick={() => close(false)} />
      <div role="dialog" aria-label="Remind you to book?" className="absolute inset-x-0 bottom-0 bg-white rounded-t-[18px] px-[22px] pt-3 pb-7 max-w-mobile mx-auto">
        <div className="w-9 h-1 rounded-full mx-auto mb-4" style={{ background: "rgba(26,26,46,0.18)" }} />
        <div className="grid place-items-center mb-2" aria-hidden="true">
          <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke={INK} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></svg>
        </div>
        <p className="text-[19px] font-semibold text-center mb-4" style={{ color: INK }}>{state.on ? "Your booking deadlines are in your calendar" : "Remind you to book?"}</p>
        {state.next && (
          <div data-testid="calendar-ask-preview" className="rounded-lg px-3 py-2.5 mb-[18px]" style={{ background: "#F2F6FD", borderLeft: "4px solid #2E6FD8" }}>
            <span className="block text-[13.5px]" style={{ color: INK }}>{eventTitle(state.next.title)}</span>
            <span className="block text-[12px] mt-0.5" style={{ color: "rgba(26,26,46,0.55)" }}>{askPreview(state.next, viewerTz)}</span>
          </div>
        )}
        {target === "choose" ? (
          <>
            <button type="button" disabled={busy} onClick={() => void subscribe("google")} className={`${primary} mb-2`} style={{ background: INK, color: "#fff" }}>Google Calendar</button>
            <button type="button" disabled={busy} onClick={() => void subscribe("webcal")} className={primary} style={{ background: "#F2F2F5", color: INK }}>Apple or Outlook</button>
          </>
        ) : (
          <button type="button" disabled={busy} data-testid="calendar-ask-add" onClick={() => void subscribe(target)} className={primary} style={{ background: INK, color: "#fff" }}>
            {state.on ? "Add to this phone's calendar" : "Add to my calendar"}
          </button>
        )}
        <button type="button" data-testid="calendar-ask-not-now" onClick={() => close(true)} className="w-full text-center text-[14px] pt-3" style={{ color: "rgba(26,26,46,0.55)" }}>
          {state.on ? "Close" : "Not now"}
        </button>
      </div>
    </div>,
    document.body,
  );
}
