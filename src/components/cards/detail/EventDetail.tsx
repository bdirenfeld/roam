"use client";

import type { Card } from "@/types/database";
import FieldRow, { SectionLabel } from "./FieldRow";
import CostPerPersonRow from "./CostPerPersonRow";
import ArrayField from "./ArrayField";
import { toStringList } from "@/lib/cardDetails";
import { eventDates, readEvent, TICKET_LABEL } from "@/lib/mcp/event";

/** "9:00 am" from "09:00". */
const clock = (t: string | null) => {
  if (!t) return "";
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
};
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const dayLabel = (d: string) => `${WD[new Date(d + "T12:00:00Z").getUTCDay()]} ${eventDates({ start_date: d, end_date: d })}`;

interface Props {
  card: Card;
  onSaveDetails?: (field: string, value: unknown) => void;
  showEmpty?: boolean;
}

export default function EventDetail({ card, onSaveDetails, showEmpty = false }: Props) {
  const d = card.details as {
    cost_per_person?: number;
    venue?: string;
    gates_open?: string;
    what_to_bring?: string[];
    notes?: string;
  };
  const save = (field: string) =>
    onSaveDetails ? (v: string) => onSaveDetails(field, v || null) : undefined;
  const hide = !showEmpty;

  const whatToBring: string[] = toStringList(d.what_to_bring);
  const hasEventData = d.venue || d.gates_open;
  // An event card from the connector (12 Dec 2026, lib/mcp/event): its dates, tickets and schedule.
  const ev = readEvent(card.details as Record<string, unknown> | null);
  const byDay = ev ? Array.from(new Set(ev.schedule.map((s) => s.date))).map((date) => ({ date, items: ev.schedule.filter((s) => s.date === date) })) : [];

  return (
    <div className="space-y-6">
      {ev && (
        <div data-testid="event-facts">
          <div className="space-y-4">
            <FieldRow icon="📅" label="Dates" value={eventDates(ev)} hideWhenEmpty />
            <FieldRow icon="🎟️" label="Tickets" value={TICKET_LABEL[ev.tickets]} hideWhenEmpty />
          </div>
          {ev.ticket_url && (
            <a href={ev.ticket_url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-[13px] underline" style={{ color: "#1A1A2E" }}>Ticket page</a>
          )}
        </div>
      )}
      {ev && byDay.length > 0 && (
        <div data-testid="event-schedule">
          <SectionLabel>Schedule</SectionLabel>
          {ev.schedule_basis && <p className="-mt-1 mb-2 text-[12.5px]" style={{ color: "#9A4A1F" }}>{ev.schedule_basis}</p>}
          <div className="space-y-3">
            {byDay.map((g) => (
              <div key={g.date}>
                <p className="text-[12.5px] font-medium" style={{ color: "rgba(26,26,46,0.62)" }}>{dayLabel(g.date)}</p>
                <ul className="mt-1 space-y-1">
                  {g.items.map((s, i) => (
                    <li key={i} className="flex gap-3 text-[13.5px]" style={{ color: "#1A1A2E" }}>
                      <span className="w-[64px] shrink-0" style={{ color: "rgba(26,26,46,0.62)" }}>{clock(s.time)}</span>
                      <span className="min-w-0">{s.title}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}
      {/* EVENT INFO */}
      {(showEmpty || hasEventData) && (
        <div>
          <SectionLabel>Event Info</SectionLabel>
          <div className="space-y-4">
            <FieldRow icon="🏟️" label="Venue" value={d.venue}
              placeholder="Add venue…" onSave={save("venue")} hideWhenEmpty={hide} />
            <FieldRow icon="🚪" label="Gates open" value={d.gates_open}
              placeholder="Add time gates open…" onSave={save("gates_open")} hideWhenEmpty={hide} />
          </div>
        </div>
      )}

      {/* WHAT TO BRING */}
      <ArrayField label="What to bring" items={whatToBring} placeholder="Nothing listed yet…"
        newItemPlaceholder="Add an item…"
        onSave={onSaveDetails ? (items) => onSaveDetails("what_to_bring", items) : undefined}
        bulletClass="bg-activity" hideWhenEmpty={hide} />

      {/* NOTES */}
      {(showEmpty || d.notes) && (
        <div>
          {/* No "Notes" label while reading (6 Oct 2026): the note is plainly the note. Kept in the Add details form beside the other labelled fields. */}
          {showEmpty && <SectionLabel>Notes</SectionLabel>}
          <FieldRow value={d.notes} placeholder="Add a note…"
            onSave={save("notes")} multiline hideWhenEmpty={hide} />
        </div>
      )}
      {/* Cost per person — what the Estimate's Excursions line adds up.
          Typed in the currency you were quoted in. */}
      {(showEmpty || d.cost_per_person != null) && (
        <div>
          <SectionLabel>Cost</SectionLabel>
          <CostPerPersonRow card={card} onSaveDetails={onSaveDetails} hideWhenEmpty={hide} />
        </div>
      )}
    </div>
  );
}
