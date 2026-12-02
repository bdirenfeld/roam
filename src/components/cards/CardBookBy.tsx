"use client";

/**
 * "Book by" on a card (2 Dec 2026, Brennan approved the flow mock v3b). A booking deadline lives on
 * the card it is for: one field, like Notes or Cost — hidden until it is set, or until Add details
 * is on. Tap it to pick the day and time in the seller's zone (Tokyo, for Ghibli tickets); Roam
 * shows your time beside it. It is done once the card is marked Booked, so then it goes.
 *
 * The first deadline ever set asks once to put deadlines in the phone's calendar (deadlines/CalendarAsk).
 * An AI sets the same thing through the connector (add_deadline with card_id).
 */
import { createPortal } from "react-dom";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useToast } from "@/components/ui/Toast";
import { zonedToUtc, zoneName, type Deadline } from "@/lib/deadlines/deadlines";
import { bookByLine, cardZone, pickerValue } from "@/lib/deadlines/calendarAsk";
import { askForCalendar } from "@/components/deadlines/CalendarAsk";

const INK = "#1A1A2E";
const CAPTION = "rgba(26,26,46,0.55)";
const FIELD = "w-full rounded-xl px-3 py-2.5 text-[15px] outline-none";

interface Props {
  cardId: string;
  tripId: string;
  /** What the deadline is called when it is set here: the card's place, "Ghibli Museum". */
  title: string;
  /** False for a guest or a shared view. */
  canEdit: boolean;
  /** Add details is on: show the empty field. */
  showEmpty: boolean;
  /** The card is marked Booked: its deadline is done. */
  booked: boolean;
}

export default function CardBookBy({ cardId, tripId, title, canEdit, showEmpty, booked }: Props) {
  const { toast } = useToast();
  const [own, setOwn] = useState<Deadline | null>(null);
  const [tripZones, setTripZones] = useState<Pick<Deadline, "time_zone">[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [picking, setPicking] = useState(false);
  const [form, setForm] = useState({ date: "", time: "10:00", zone: "" });
  const viewerTz = useMemo(() => (typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "America/Toronto"), []);

  const load = useCallback(async () => {
    const supabase = createClient();
    const { data } = await supabase.from("trip_deadlines").select("id, trip_id, title, due_at, time_zone, note, card_id, done_at").eq("trip_id", tripId).order("due_at");
    const all = (data ?? []) as Deadline[];
    setOwn(all.find((d) => d.card_id === cardId && !d.done_at) ?? null);
    setTripZones(all.map((d) => ({ time_zone: d.time_zone })));
    setLoaded(true);
  }, [cardId, tripId]);
  useEffect(() => { void load(); }, [load]);

  if (!loaded || booked) return null;
  if (!own && !(canEdit && showEmpty)) return null;

  const open = () => {
    if (!canEdit) return;
    const zone = cardZone(own, tripZones, viewerTz);
    setForm(own ? { ...pickerValue(own.due_at, zone), zone } : { date: "", time: "10:00", zone });
    setPicking(true);
  };

  const save = async () => {
    const due = form.date ? zonedToUtc(form.date, form.time || "10:00", form.zone) : null;
    if (!due) { toast({ message: "Pick a day." }); return; }
    const supabase = createClient();
    const first = !own;
    const { error } = own
      ? await supabase.from("trip_deadlines").update({ due_at: due, time_zone: form.zone }).eq("id", own.id)
      : await supabase.from("trip_deadlines").insert({ trip_id: tripId, card_id: cardId, title, due_at: due, time_zone: form.zone });
    if (error) { toast({ message: "Couldn't save that. Try again." }); return; }
    setPicking(false);
    await load();
    if (first) askForCalendar({ tripId, deadline: { title, due_at: due, time_zone: form.zone } });
  };

  const remove = async () => {
    if (!own) return;
    const { error } = await createClient().from("trip_deadlines").delete().eq("id", own.id);
    if (error) { toast({ message: "Couldn't remove that. Try again." }); return; }
    setPicking(false);
    setOwn(null);
  };

  const line = own ? bookByLine(own.due_at, own.time_zone, viewerTz) : null;
  const preview = form.date ? zonedToUtc(form.date, form.time || "10:00", form.zone) : null;
  const previewHere = preview && form.zone !== viewerTz ? bookByLine(preview, form.zone, viewerTz).here : null;
  const zones = (() => { try { return (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("timeZone") ?? []; } catch { return []; } })();

  return (
    <>
      {/* Headed like the card's other fields ("What to order", "Notes"): SectionLabel's look. */}
      <button type="button" data-testid="card-book-by" onClick={open} disabled={!canEdit} className="w-full block text-left mb-5 disabled:cursor-default">
        <span className="block">
          <span className="block text-[14.5px] font-semibold mb-2" style={{ color: INK }}>Book by</span>
          {line ? (
            <span className="block text-sm" style={{ color: INK }}>
              {line.there}{line.here && <span style={{ color: CAPTION }}> · {line.here}</span>}
            </span>
          ) : (
            <span className="block text-sm italic text-gray-300">Add a date…</span>
          )}
        </span>
      </button>

      {picking && typeof document !== "undefined" && createPortal(
        <div className="fixed inset-0 z-[85]" data-testid="book-by-picker">
          <button type="button" aria-label="Close" className="absolute inset-0 bg-black/40" onClick={() => setPicking(false)} />
          <div role="dialog" aria-label="Book by" className="absolute inset-x-0 bottom-0 bg-white rounded-t-[18px] px-[22px] pt-3 pb-7 max-w-mobile mx-auto">
            <div className="w-9 h-1 rounded-full mx-auto mb-4" style={{ background: "rgba(26,26,46,0.18)" }} />
            <p className="text-[18px] font-semibold" style={{ color: INK }}>Book by</p>
            <p className="text-[13px] mb-3.5" style={{ color: CAPTION }}>When do tickets go on sale, or sell out?</p>
            <div className="flex gap-2">
              <input type="date" aria-label="Day" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className={`${FIELD} flex-1`} style={{ background: "#F3F4F6", color: INK }} />
              <input type="time" aria-label="Time" value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} className={`${FIELD} w-[118px]`} style={{ background: "#F3F4F6", color: INK }} />
            </div>
            <label className="flex items-center gap-1.5 mt-2.5 text-[12.5px]" style={{ color: CAPTION }}>
              <span className="relative">
                <span className="underline underline-offset-2">{form.zone === viewerTz ? "Your time" : `${zoneName(form.zone)} time`}</span>
                {zones.length > 0 && (
                  <select aria-label="Time zone" value={form.zone} onChange={(e) => setForm({ ...form, zone: e.target.value })} className="absolute inset-0 opacity-0">
                    {(zones.includes(form.zone) ? zones : [form.zone, ...zones]).map((z) => <option key={z} value={z}>{z.replace(/_/g, " ")}</option>)}
                  </select>
                )}
              </span>
              {previewHere && <span>· {previewHere.replace(" your time", " for you")}</span>}
            </label>
            <button type="button" data-testid="book-by-done" onClick={() => void save()} className="w-full rounded-xl py-3.5 mt-4 text-[14.5px] font-semibold active:opacity-80" style={{ background: INK, color: "#fff" }}>Done</button>
            {own && (
              <button type="button" onClick={() => void remove()} className="w-full text-center text-[14px] pt-3" style={{ color: CAPTION }}>Remove</button>
            )}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
