"use client";

import { useEffect, useState } from "react";
import { activityDays, DAY_LINES, DAYS_SHOWN, type Day, type RawActivity } from "@/lib/admin/activity";

export type LoadActivity = (userId: string) => Promise<RawActivity | null>;

/** One day's box: its first lines, and the rest behind "N more today". */
function DayBox({ d }: { d: Day }) {
  const [all, setAll] = useState(false), cut = !all && d.lines.length > DAY_LINES + 1, lines = cut ? d.lines.slice(0, DAY_LINES) : d.lines;
  return (
    <>
      <p className="ac-day">{d.label}{d.seen && <em>{d.seen}</em>}</p>
      <div className="bx ac-bx">
        {lines.map((l, i) => <div key={i} className="ac-ev"><span className="ac-t">{l.time}</span><span className="ac-w">{l.text}{l.ai && <i className="ac-ai">AI</i>}{l.detail && <small>{l.detail}</small>}</span></div>)}
        {cut && <div className="ac-ev"><span className="ac-t" /><button type="button" className="ac-lnk" onClick={() => setAll(true)}>{d.lines.length - DAY_LINES} more today</button></div>}
      </div>
    </>
  );
}

/**
 * Recent activity in a person's window (29 Dec 2026): what they did, day by day, read when the window opens.
 * Nothing shows while it loads, when it can't be read, or when there is nothing to show.
 */
export function Activity({ userId, load }: { userId: string; load: LoadActivity }) {
  const [days, setDays] = useState<Day[] | null>(null), [more, setMore] = useState(false);
  useEffect(() => {
    let on = true;
    void load(userId).then((raw) => { if (on && raw) setDays(activityDays(raw, new Date())); }).catch(() => {});
    return () => { on = false; };
  }, [userId, load]);
  if (!days?.length) return null;
  return (
    <section aria-label="Recent activity">
      <h3>Recent activity</h3>
      {(more ? days : days.slice(0, DAYS_SHOWN)).map((d) => <DayBox key={d.key} d={d} />)}
      {!more && days.length > DAYS_SHOWN && <button type="button" className="ac-lnk ac-earlier" onClick={() => setMore(true)}>Show earlier</button>}
    </section>
  );
}
