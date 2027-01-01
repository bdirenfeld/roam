"use client";

import { useEffect, useState } from "react";
import { activityDays, clock, DAY_LINES, DAYS_SHOWN, type Day, type Line, type RawActivity } from "@/lib/admin/activity";

export type Item = { what: string; name: string; note: string };
export type Fault = { at: string; message: string; screen: string };
/** How a person's window reads what it shows only when asked: their days, the stops behind one line, their errors. */
export interface ActivityDoor {
  days: (userId: string) => Promise<RawActivity | null>;
  /** Everything done on one trip, by anyone. */
  tripDays?: (tripId: string) => Promise<RawActivity | null>;
  items: (userId: string, open: NonNullable<Line["open"]>) => Promise<Item[] | null>;
  errors: (userId: string) => Promise<Fault[] | null>;
}

/** One line. A planning line opens to the stops it changed, by name; it is read the first time it is opened. */
function Ev({ l, userId, door }: { l: Line; userId: string; door: ActivityDoor }) {
  const [open, setOpen] = useState(false), [items, setItems] = useState<Item[] | null | "no">(null);
  const tap = () => {
    setOpen(!open);
    if (!open && items === null && l.open) void door.items(l.open.who ?? userId, l.open).then((x) => setItems(x ?? "no"), () => setItems("no"));
  };
  const words = <><span className="ac-t">{l.time}</span><span className="ac-w">{l.text}{l.ai && <i className="ac-ai">AI</i>}{l.detail && <small>{l.detail}</small>}</span></>;
  if (!l.open) return <div className="ac-ev">{words}</div>;
  return (
    <div className="ac-ev ac-can">
      <button type="button" className="ac-row" aria-expanded={open} onClick={tap}>{words}<i className="ac-ch" aria-hidden="true">{open ? "⌃" : "⌄"}</i></button>
      {open && (items === null ? <p className="ac-wait">Loading…</p> : items === "no" ? <p className="ac-wait">Couldn&apos;t load that.</p> : items.length === 0 ? <p className="ac-wait">Nothing to list.</p>
        : <ul className="ac-items">{items.map((x, i) => <li key={i}><span>{x.what}</span><b>{x.name}</b>{x.note && <em>{x.note}</em>}</li>)}</ul>)}
    </div>
  );
}

/** One day's box: its first lines, and the rest behind "N more today". */
function DayBox({ d, userId, door }: { d: Day; userId: string; door: ActivityDoor }) {
  const [all, setAll] = useState(false), cut = !all && d.lines.length > DAY_LINES + 1, lines = cut ? d.lines.slice(0, DAY_LINES) : d.lines;
  return (
    <>
      <p className="ac-day">{d.label}{(d.total || d.seen) && <em>{[d.total, d.seen].filter(Boolean).join(" · ")}</em>}</p>
      <div className="bx ac-bx">
        {lines.map((l, i) => <Ev key={i} l={l} userId={userId} door={door} />)}
        {cut && <div className="ac-ev"><span className="ac-t" /><button type="button" className="ac-lnk" onClick={() => setAll(true)}>{d.lines.length - DAY_LINES} more today</button></div>}
      </div>
    </>
  );
}

/**
 * Recent activity in a person's window (29 Dec 2026): what they did, day by day, read when the window opens.
 * Nothing shows while it loads, when it can't be read, or when there is nothing to show.
 */
export function Activity({ userId, tripId, door }: { userId: string; /** A trip's own activity, whoever did it, in place of one person's. */ tripId?: string; door: ActivityDoor }) {
  const [days, setDays] = useState<Day[] | null>(null), [more, setMore] = useState(false);
  useEffect(() => {
    let on = true;
    void (tripId ? door.tripDays?.(tripId) ?? Promise.resolve(null) : door.days(userId)).then((raw) => { if (on && raw) setDays(activityDays(raw, new Date())); }).catch(() => {});
    return () => { on = false; };
  }, [userId, tripId, door]);
  if (!days?.length) return null;
  return (
    <div role="region" aria-label="Recent activity">
      <h3>Recent activity</h3>
      {(more ? days : days.slice(0, DAYS_SHOWN)).map((d) => <DayBox key={d.key} d={d} userId={userId} door={door} />)}
      {!more && days.length > DAYS_SHOWN && <button type="button" className="ac-lnk ac-earlier" onClick={() => setMore(true)}>Show earlier</button>}
    </div>
  );
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** What went wrong for one person in the last thirty days: when, on which screen, and the error as the app logged it. */
export function Faults({ userId, door }: { userId: string; door: ActivityDoor }) {
  const [rows, setRows] = useState<Fault[] | null | "no">(null);
  useEffect(() => { let on = true; void door.errors(userId).then((x) => { if (on) setRows(x ?? "no"); }, () => { if (on) setRows("no"); }); return () => { on = false; }; }, [userId, door]);
  if (rows === null) return <p className="ac-wait ac-in">Loading…</p>;
  if (rows === "no") return <p className="ac-wait ac-in">Couldn&apos;t load that.</p>;
  return (
    <ul className="ac-faults" aria-label="Errors">
      {rows.map((e, i) => { const d = new Date(e.at); return <li key={i}><span>{d.getDate()} {MONTHS[d.getMonth()]}, {clock(d)} · {e.screen}</span><code>{e.message}</code></li>; })}
    </ul>
  );
}
