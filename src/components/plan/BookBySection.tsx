"use client";

/**
 * "Book by" at the top of the Bookings sheet (29 Nov 2026, mock approved:
 * https://claude.ai/artifact/FseMW2PVdPKcThJjm5yEe1). The trip's booking deadlines by date — Ghibli
 * tickets on sale, flights opening — each in its own city's time and yours. A circle ticks one; a
 * deadline tied to a card ticks itself when that card is marked Booked. "Put these in the calendar"
 * adds one calendar to the phone with every deadline from every trip (lib/deadlines toIcs). Labels
 * only, no explaining second lines (Brennan, 29 Nov 2026).
 */
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { getAuthUser } from "@/lib/supabase/authUser";
import { useToast } from "@/components/ui/Toast";
import { ordered, whenLabel, timesLine, isDone, calendarLinks, zonedToUtc, type Deadline } from "@/lib/deadlines/deadlines";

const INK = "#1A1A2E";
const CAPTION = "rgba(26,26,46,0.62)";
const RULE = "rgba(26,26,46,0.10)";
const HEAD = "text-[11px] font-semibold uppercase tracking-[0.12em]";

interface CardRef { id: string; day_id: string | null; confirmed: boolean | null }

export default function BookBySection({ tripId }: { tripId: string }) {
  const router = useRouter();
  const { toast } = useToast();
  const [list, setList] = useState<Deadline[] | null>(null);
  const [cards, setCards] = useState<Map<string, CardRef>>(new Map());
  const [owner, setOwner] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [calOpen, setCalOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ title: "", date: "", time: "10:00" });
  const viewerTz = typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "America/Toronto";

  const load = useCallback(async () => {
    const supabase = createClient();
    const user = await getAuthUser(supabase);
    const [{ data: trip }, { data: rows }, { data: feed }] = await Promise.all([
      supabase.from("trips").select("user_id").eq("id", tripId).maybeSingle(),
      supabase.from("trip_deadlines").select("id, trip_id, title, due_at, time_zone, note, card_id, done_at").eq("trip_id", tripId).order("due_at"),
      user ? supabase.from("calendar_feeds").select("token").eq("user_id", user.id).maybeSingle() : Promise.resolve({ data: null }),
    ]);
    const ds = (rows ?? []) as Deadline[];
    const ids = ds.map((d) => d.card_id).filter((x): x is string => !!x);
    const { data: cs } = ids.length ? await supabase.from("cards").select("id, day_id, confirmed").in("id", ids) : { data: [] };
    setCards(new Map(((cs ?? []) as CardRef[]).map((c) => [c.id, c])));
    setOwner(!!user && (trip as { user_id?: string } | null)?.user_id === user.id);
    setToken((feed as { token?: string } | null)?.token ?? null);
    setList(ds);
  }, [tripId]);
  useEffect(() => { void load(); }, [load]);

  if (!list || (!owner && !list.length)) return null;
  const booked = new Set(Array.from(cards.values()).filter((c) => c.confirmed).map((c) => c.id));
  const { open, done } = ordered(list, booked);
  const now = new Date();

  const tick = async (d: Deadline) => {
    if (d.card_id && booked.has(d.card_id)) { toast({ message: "Done because its card is booked" }); return; }
    const done_at = d.done_at ? null : new Date().toISOString();
    setList((l) => (l ?? []).map((x) => (x.id === d.id ? { ...x, done_at } : x)));
    const { error } = await createClient().from("trip_deadlines").update({ done_at }).eq("id", d.id);
    if (error) { toast({ message: "Couldn't save that. Try again." }); void load(); }
  };

  const openCard = (d: Deadline) => {
    const c = d.card_id ? cards.get(d.card_id) : null;
    if (c?.day_id) router.push(`/trips/${tripId}/days/${c.day_id}?card=${c.id}`);
  };

  const subscribe = async (which: "google" | "webcal") => {
    const supabase = createClient();
    let t = token;
    if (!t) {
      const user = await getAuthUser(supabase);
      if (!user) return;
      const fresh = Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"[b % 64]).join("");
      const { error } = await supabase.from("calendar_feeds").insert({ user_id: user.id, token: fresh });
      if (error) { toast({ message: "Couldn't make the calendar link. Try again." }); return; }
      t = fresh; setToken(fresh);
    }
    const links = calendarLinks(window.location.origin, t);
    setCalOpen(false);
    window.open(which === "google" ? links.google : links.webcal, "_blank");
  };

  const add = async () => {
    const due = form.title.trim() && form.date ? zonedToUtc(form.date, form.time || "10:00", viewerTz) : null;
    if (!due) { toast({ message: "Give it a name and a date." }); return; }
    const { error } = await createClient().from("trip_deadlines").insert({ trip_id: tripId, title: form.title.trim(), due_at: due, time_zone: viewerTz });
    if (error) { toast({ message: "Couldn't add that. Try again." }); return; }
    setForm({ title: "", date: "", time: "10:00" }); setAdding(false); void load();
  };

  const row = (d: Deadline) => {
    const isOff = isDone(d, booked);
    const w = whenLabel(d.due_at, now, d.time_zone);
    const linked = !!(d.card_id && cards.get(d.card_id)?.day_id);
    return (
      <div key={d.id} className="flex items-center" style={{ borderTop: `1px solid ${RULE}` }} data-testid="deadline-row" data-done={isOff ? "1" : "0"}>
        <button type="button" role="checkbox" aria-checked={isOff} aria-label={`${d.title}: ${isOff ? "done" : "to do"}`} disabled={!owner}
          onClick={() => void tick(d)} className="-ml-[10px] w-11 h-11 grid place-items-center flex-shrink-0">
          <span aria-hidden="true" className="w-6 h-6 rounded-full grid place-items-center" style={isOff ? { background: INK } : { border: `2px solid ${INK}` }}>
            {isOff && <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"><polyline points="5 12.5 10 17 19 7" /></svg>}
          </span>
        </button>
        <button type="button" onClick={() => openCard(d)} disabled={!linked} className="flex-1 min-w-0 flex items-center gap-2 py-[11px] pl-1.5 text-left disabled:cursor-default">
          <span className="flex-1 min-w-0">
            <span className="flex items-baseline gap-2">
              <span className="flex-1 min-w-0 truncate text-[15px] font-semibold" style={{ color: isOff ? "rgba(26,26,46,0.45)" : INK, textDecoration: isOff ? "line-through" : undefined }}>{d.title}</span>
              {!isOff && (
                <span data-testid="deadline-when" className="flex-none text-[12px] font-semibold px-[7px] py-[2px] rounded-full"
                  style={w.tone === "late" ? { background: "#FBE3E1", color: "#B03A2E" } : w.tone === "soon" ? { background: "#FBE9DD", color: "#B0541F" } : { background: "#F2F2F5", color: "rgba(26,26,46,0.7)" }}>{w.label}</span>
              )}
            </span>
            {!isOff && <span className="block text-[12.5px] mt-0.5 leading-snug" style={{ color: CAPTION }}>{timesLine(d.due_at, d.time_zone, viewerTz)}</span>}
          </span>
          {linked && <span aria-hidden="true" className="text-[17px] flex-shrink-0" style={{ color: "rgba(26,26,46,0.4)" }}>›</span>}
        </button>
      </div>
    );
  };

  return (
    <div data-testid="book-by" className="mb-2">
      <p className={`${HEAD} mt-1 mb-1.5`} style={{ color: "rgba(26,26,46,0.5)" }}>Book by</p>
      {owner && list.length > 0 && (token ? (
        <div data-testid="calendar-on" className="flex items-center gap-2.5 rounded-[14px] px-3 py-3 mb-2" style={{ background: "#E3EFDD", color: "#2F5A2F" }}>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /><polyline points="9 15 11 17 15 13" /></svg>
          <span className="text-[14px] font-semibold">In your calendar</span>
        </div>
      ) : (
        <button type="button" data-testid="calendar-add" onClick={() => setCalOpen(true)} className="w-full flex items-center gap-2.5 rounded-[14px] px-3 py-3 mb-2 text-left active:opacity-80" style={{ background: INK, color: "#fff" }}>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4M12 13v5M9.5 15.5h5" /></svg>
          <span className="flex-1 text-[14px] font-semibold">Put these in the calendar</span>
          <span aria-hidden="true" style={{ color: "rgba(255,255,255,0.6)" }}>›</span>
        </button>
      ))}
      {open.map(row)}
      {done.length > 0 && (
        <>
          <button type="button" onClick={() => setShowDone((v) => !v)} className="w-full text-left py-2.5 text-[13px]" style={{ borderTop: `1px solid ${RULE}`, color: "rgba(26,26,46,0.55)" }}>
            {showDone ? "Hide done" : `Done · ${done.length}`}
          </button>
          {showDone && done.map(row)}
        </>
      )}
      {owner && (adding ? (
        <div className="py-3" style={{ borderTop: `1px solid ${RULE}` }} data-testid="deadline-form">
          <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="What, e.g. Ghibli Museum tickets" autoFocus
            className="w-full rounded-xl px-3 py-2.5 text-[14px] outline-none" style={{ background: "#F3F4F6", color: INK }} />
          <div className="flex gap-2 mt-2">
            <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className="flex-1 rounded-xl px-3 py-2.5 text-[14px] outline-none" style={{ background: "#F3F4F6", color: INK }} />
            <input type="time" value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} className="w-[110px] rounded-xl px-3 py-2.5 text-[14px] outline-none" style={{ background: "#F3F4F6", color: INK }} />
          </div>
          <div className="flex gap-2 mt-2">
            <button type="button" onClick={() => setAdding(false)} className="flex-1 rounded-xl py-2.5 text-[14px] font-semibold" style={{ background: "#F2F2F5", color: INK }}>Cancel</button>
            <button type="button" onClick={() => void add()} className="flex-1 rounded-xl py-2.5 text-[14px] font-semibold" style={{ background: INK, color: "#fff" }}>Add</button>
          </div>
        </div>
      ) : (
        <button type="button" data-testid="deadline-add" onClick={() => setAdding(true)} className="w-full flex items-center gap-2.5 py-3 text-[14px] font-medium" style={{ borderTop: `1px solid ${RULE}`, color: "rgba(26,26,46,0.6)" }}>
          <span aria-hidden="true" className="w-6 h-6 rounded-full grid place-items-center text-[15px]" style={{ border: "1.5px dashed rgba(26,26,46,0.35)" }}>+</span>
          Add a deadline
        </button>
      ))}
      <p className={`${HEAD} mt-3 mb-1`} style={{ color: "rgba(26,26,46,0.5)" }}>To book</p>
      {calOpen && (
        <div className="fixed inset-0 z-[70]" data-testid="calendar-sheet">
          <button type="button" aria-label="Close" className="absolute inset-0 bg-black/35" onClick={() => setCalOpen(false)} />
          <div className="absolute inset-x-0 bottom-0 bg-white rounded-t-[18px] px-5 pt-2.5 pb-7 max-w-mobile mx-auto">
            <div className="w-9 h-1 rounded-full mx-auto mb-3.5" style={{ background: "rgba(26,26,46,0.18)" }} />
            <p className="text-[18px] font-semibold mb-3" style={{ color: INK }}>Put these in the calendar</p>
            <button type="button" onClick={() => void subscribe("google")} className="w-full rounded-xl py-3 text-[14px] font-semibold mb-2" style={{ background: INK, color: "#fff" }}>Google Calendar</button>
            <button type="button" onClick={() => void subscribe("webcal")} className="w-full rounded-xl py-3 text-[14px] font-semibold mb-2" style={{ background: "#F2F2F5", color: INK }}>Apple or Outlook</button>
            <button type="button" onClick={() => setCalOpen(false)} className="w-full rounded-xl py-3 text-[14px] font-semibold" style={{ background: "#F2F2F5", color: INK }}>Not now</button>
          </div>
        </div>
      )}
    </div>
  );
}
