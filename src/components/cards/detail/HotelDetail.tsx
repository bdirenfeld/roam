"use client";

import type { Card } from "@/types/database";
import FieldRow, { SectionLabel } from "./FieldRow";
import { clock, type ArriveGap, type LeaveGap } from "@/lib/stays/flightGap";
import { stayTerms, cancelLabel, PAYMENT_LABEL } from "@/lib/stays/bookingTerms";

interface Props {
  card: Card;
  onSaveDetails?: (field: string, value: unknown) => void;
  showEmpty?: boolean;
  /** The check-out the journey implies (lib/stays/stayRuns) when none is written. */
  stayCheckOut?: string | null;
  /** The check-in day (the card's own day, YYYY-MM-DD). The check-out picker
   *  starts there: with no floor it opened on today's month, a year before a
   *  2027 trip (Don's feedback, Nov 2026). */
  checkInDay?: string | null;
  /** Opens the hotel picker (StayDatesSheet): one calendar for both days and
   *  the two times. Either row opens it; a hotel has no time chip of its own. */
  onEditStay?: () => void;
  /** The flights against this stay's hours (lib/stays/flightGap, 27 Nov 2026): landing well before
   *  check-in, or flying well after check-out. One orange line under the row, and what to ask for. */
  gaps?: { arrive: ArriveGap | null; leave: LeaveGap | null } | null;
}

function fmtTime(t: string | null): string | null {
  if (!t) return null;
  const [h, m] = t.split(":").map(Number);
  const p = h >= 12 ? "PM" : "AM";
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")} ${p}`;
}

/** One stay row (16 Nov 2026, Brennan picked "B"): grey icon, a small grey
 *  label above the value, no lines. Tighter than a row per field. */
export function StayRow({ icon, label, children, below }: { icon: string; label: string; children: React.ReactNode; below?: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <span aria-hidden="true" className="material-symbols-outlined mt-0.5" style={{ fontSize: 18, color: "rgba(26,26,46,0.5)", fontVariationSettings: "'FILL' 0, 'wght' 400, 'GRAD' 0, 'opsz' 20" }}>{icon}</span>
      <div className="flex-1 min-w-0">
        <p className="text-[11px] font-medium leading-tight" style={{ color: "rgba(26,26,46,0.5)" }}>{label}</p>
        <div className="flex text-[14px] font-medium mt-px" style={{ color: "#1A1A2E" }}>{children}</div>
        {below}
      </div>
    </div>
  );
}

/** The opening-hours clash's orange line (CardBottomSheet), with what to ask the hotel under it. */
function GapLine({ testId, lead, rest, ask }: { testId: string; lead: string; rest: string; ask: string }) {
  return (
    <p data-testid={testId} className="mt-1.5 flex items-start gap-1.5 text-[13px] leading-snug" style={{ color: "#B0541F" }}>
      <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" fill="currentColor" viewBox="0 0 256 256" className="flex-shrink-0 mt-[3px]" aria-hidden="true"><path d="M128,26A102,102,0,1,0,230,128,102.12,102.12,0,0,0,128,26Zm0,192a90,90,0,1,1,90-90A90.1,90.1,0,0,1,128,218Zm-6-82V80a6,6,0,0,1,12,0v56a6,6,0,0,1-12,0Zm16,36a10,10,0,1,1-10-10A10,10,0,0,1,138,172Z" /></svg>
      <span>
        <span className="font-medium">{lead}</span><span style={{ opacity: 0.8 }}> · {rest}</span>
        <span className="block mt-0.5" style={{ color: "rgba(26,26,46,0.6)" }}>{ask}</span>
      </span>
    </p>
  );
}

const isIso = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
const fmtDay = (iso: string) => new Date(iso + "T00:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });

export default function HotelDetail({ card, onSaveDetails, showEmpty = false, stayCheckOut = null, checkInDay = null, onEditStay, gaps = null }: Props) {
  const d = card.details as { confirmation?: string; notes?: string; check_out?: unknown; check_out_date?: unknown };
  const save = (field: string) =>
    onSaveDetails ? (v: string) => onSaveDetails(field, v || null) : undefined;
  const hide = !showEmpty;

  const checkIn  = fmtTime(card.start_time);
  const checkOut = fmtTime(card.end_time);
  // The day you leave (1 Oct 2026): it is what makes the hotel cover every
  // night between, on the week's band and the phone's map. Written on the card
  // if set; otherwise the day the band already shows, so the two agree.
  const leaveDay = isIso(d.check_out) ? d.check_out : isIso(d.check_out_date) ? d.check_out_date : isIso(stayCheckOut) ? stayCheckOut : "";
  const canSetLeave = !!onSaveDetails && !!card.day_id;
  // The booking's terms (12 Dec 2026, lib/stays/bookingTerms): read off the uploaded confirmation, or set by the AI.
  const terms = stayTerms(card.details as Record<string, unknown>);
  const today = new Date().toLocaleDateString("en-CA");
  const hasStayData = checkIn || checkOut || d.confirmation || leaveDay || terms.cancel_by || terms.payment || terms.includes;
  // Each end of the stay reads as a date AND a time, and check-out says how
  // many nights (Don, Nov 2026: "the check-in / check-out times don't have a
  // date", and he could not tell one hotel card covered several nights).
  const inDay = isIso(checkInDay) ? checkInDay : null;
  const nights = inDay && leaveDay ? Math.round((Date.parse(leaveDay) - Date.parse(inDay)) / 86_400_000) : 0;
  const checkInText = [inDay ? fmtDay(inDay) : null, checkIn].filter(Boolean).join(" · ");
  const checkOutLabel = nights > 0 ? `Check-out · ${nights} ${nights === 1 ? "night" : "nights"}` : "Check-out";

  return (
    <div className="space-y-6">
      {/* STAY (16 Nov 2026): no uppercase
          labels, no colour emoji, and no empty "yyyy-mm-dd" box. An unset
          check-out says "Add a date"; the real date input sits over it, so a
          tap still opens the phone's own picker. Small label above each value, no lines. */}
      {(showEmpty || hasStayData || canSetLeave) && (
        <div data-testid="hotel-stay" className="space-y-3.5">
          {(checkInText || onEditStay) && (
            <StayRow icon="key" label="Check-in" below={gaps?.arrive && (
              <GapLine testId="gap-arrive" lead={`You land ${clock(gaps.arrive.land)}`} rest={`${gaps.arrive.hours} h early`} ask="Ask for early check-in, or leave your bags." />
            )}>
              {onEditStay ? (
                <button type="button" onClick={onEditStay} aria-label="Change the stay's dates and times"
                  className="relative flex-1 min-w-0 flex items-center justify-between text-left">
                  <span data-testid="checkin-value" style={{ color: checkInText ? "#1A1A2E" : "rgba(26,26,46,0.45)" }}>{checkInText || "Add a time"}</span>
                  <span aria-hidden="true" className="material-symbols-outlined" style={{ fontSize: 18, color: "rgba(26,26,46,0.35)" }}>chevron_right</span>
                </button>
              ) : (
                <span data-testid="checkin-value">{checkInText}</span>
              )}
            </StayRow>
          )}
          {(canSetLeave || leaveDay) && (
            <StayRow icon="luggage" label={checkOutLabel} below={gaps?.leave && (
              <GapLine testId="gap-leave" lead={`Flight ${clock(gaps.leave.flight)}`} rest={`leave at ${clock(gaps.leave.leaveAt)}`} ask="Ask for late check-out, or leave your bags." />
            )}>
              {onEditStay ? (
                <button type="button" onClick={onEditStay} aria-label="Change the stay's dates and times"
                  className="relative flex-1 min-w-0 flex items-center justify-between text-left">
                  <span data-testid="checkout-value" style={{ color: leaveDay ? "#1A1A2E" : "rgba(26,26,46,0.45)" }}>
                    {leaveDay ? [fmtDay(leaveDay), checkOut].filter(Boolean).join(" · ") : "Add a date"}
                  </span>
                  <span aria-hidden="true" className="material-symbols-outlined" style={{ fontSize: 18, color: "rgba(26,26,46,0.35)" }}>chevron_right</span>
                </button>
              ) : (
              <span className="relative flex-1 min-w-0 flex items-center justify-between">
                <span data-testid="checkout-value" style={{ color: leaveDay ? "#1A1A2E" : "rgba(26,26,46,0.45)" }}>
                  {leaveDay ? [fmtDay(leaveDay), checkOut].filter(Boolean).join(" · ") : "Add a date"}
                </span>
                {canSetLeave && (
                  <>
                    <span aria-hidden="true" className="material-symbols-outlined" style={{ fontSize: 18, color: "rgba(26,26,46,0.35)" }}>chevron_right</span>
                    <input
                      type="date"
                      aria-label="Check-out day"
                      value={leaveDay}
                      min={isIso(checkInDay) ? checkInDay : undefined}
                      onChange={(e) => onSaveDetails!("check_out", e.target.value || null)}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    />
                  </>
                )}
              </span>
              )}
            </StayRow>
          )}
          {checkOut && !(canSetLeave || leaveDay) && (
            <StayRow icon="schedule" label="Check-out time">{checkOut}</StayRow>
          )}
          <FieldRow icon="📋" label="Confirmation" value={d.confirmation}
            placeholder="Add confirmation code…" onSave={save("confirmation")} hideWhenEmpty={hide} />
          {(terms.cancel_by || (showEmpty && onSaveDetails)) && (
            <StayRow icon="event_available" label={terms.cancel_by ? cancelLabel(terms.cancel_by, today) : "Free cancellation until"}>
              <span className="relative flex-1 min-w-0 flex items-center justify-between">
                <span data-testid="cancel-by-value" style={{ color: terms.cancel_by ? "#1A1A2E" : "rgba(26,26,46,0.45)" }}>
                  {terms.cancel_by ? fmtDay(terms.cancel_by) : "Add a date"}
                </span>
                {onSaveDetails && (
                  <input
                    type="date"
                    aria-label="Free cancellation until"
                    value={terms.cancel_by ?? ""}
                    onChange={(e) => onSaveDetails("cancel_by", e.target.value || null)}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  />
                )}
              </span>
            </StayRow>
          )}
          {terms.payment && (
            <StayRow icon="payments" label="Payment"><span data-testid="payment-value">{PAYMENT_LABEL[terms.payment]}</span></StayRow>
          )}
          <FieldRow icon="room_service" label="Includes" value={terms.includes}
            placeholder="Breakfast, a credit, late checkout…" onSave={save("includes")} hideWhenEmpty={hide} />
        </div>
      )}

      {/* NOTES */}
      {(showEmpty || d.notes) && (
        <div>
          {/* No "Notes" label while reading (6 Oct 2026): the note is plainly the note. Kept in the Add details form beside the other labelled fields. */}
          {showEmpty && <SectionLabel>Notes</SectionLabel>}
          <FieldRow value={d.notes} placeholder="Add a note…"
            onSave={save("notes")} multiline hideWhenEmpty={hide} />
          {/* The note shows under "Tonight" on the shared link, which can be
              forwarded (2 Oct 2026): fine for check-in time and Wi-Fi, not a
              door code. Journey notes never reach that page. */}
          {onSaveDetails && card.day_id && (
            <p className="mt-1.5 text-[11.5px] leading-snug" style={{ color: "rgba(26,26,46,0.55)" }} data-testid="hotel-note-shared">
              Guests can see this.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
