"use client";

import { Activity, type ActivityDoor } from "./Activity";
import { useEffect, useState } from "react";
import { awayIn, type Model, type Person, type Trip } from "@/lib/admin/model";
import type { Shared } from "@/lib/admin/shared";
import { dm, rangeLabel } from "@/lib/admin/period";
import { Cover, DayBar, Row } from "./bits";
import { onText } from "@/lib/admin/shown";
import { useCols } from "./cols";
import { TRIPS_SORT, ariaSort, arrow, nextSort, sortBy, type ColSort } from "@/lib/admin/sortRows";

export const SORTS = { "Last planned": (a: Trip, b: Trip) => b.last.localeCompare(a.last), "Trip date": (a: Trip, b: Trip) => +(a.phase === "Past") - +(b.phase === "Past") || (a.phase === "Past" ? (b.start ?? "").localeCompare(a.start ?? "") : (a.start ?? "9999").localeCompare(b.start ?? "9999")), "Most planned": (a: Trip, b: Trip) => b.planned - a.planned };
export type Sort = keyof typeof SORTS;
const dates = (t: Trip) => (t.start ? rangeLabel(t.start, t.end ?? t.start) : "");
const soon = (s: string) => /days|tomorrow/.test(s);
const last = (t: Trip, today: string) => (t.last === today ? "Today" : dm(t.last));

export function TripList({ m, rows, sel, wide, pick, sort }: { m: Model; rows: Trip[]; sel: Trip | null; wide: boolean; pick: (t: Trip) => void; sort: Sort; setSort: (s: Sort) => void }) {
  const [n, setN] = useState(40);
  const c = useCols("trips");
  // A click on a heading sorts by it; again flips it. Choosing from "Sort by" goes back to that order.
  const [by, setBy] = useState<ColSort | null>(null);
  useEffect(() => { setBy(null); }, [sort]);
  if (!rows.length) return <p className="none">Nothing here.</p>;
  const sorted = wide ? sortBy(rows, TRIPS_SORT, by, m.today) : rows;
  const shown = sorted.slice(0, n);
  if (sel && !shown.includes(sel) && rows.includes(sel)) shown.unshift(sel);
  const more = rows.length > n && <button type="button" className="more" onClick={() => setN(n + 200)}>Show more</button>;
  if (!wide) {
    return <><div className="bx flat">{shown.map((t) => { const w = awayIn(t, m.today); return (
      <button key={t.id} type="button" className="row" onClick={() => pick(t)}><Cover src={t.cover} /><div className="in"><div className="l"><strong>{t.name}</strong><span className={soon(w) ? "soon" : t.phase === "Past" ? "" : "ink"}>{dates(t).replace(/ 20\d\d/g, "") || "No dates"}</span></div><div className="l"><em>{t.who.label}{t.country && !t.name.includes(t.country) ? ` · ${t.country}` : ""}</em>{t.days > 0 && <em>{t.filled} of {t.days} days</em>}</div></div></button>
    ); })}</div>{more}</>;
  }
  // Before a heading is clicked, the arrow marks the order "Sort by" chose.
  const FROM_PICK: Record<Sort, number> = { "Trip date": 1, "Most planned": 4, "Last planned": 5 };
  const TRIP_COLS = ["Trip", "When", "Country", "Travellers", "Days planned", "Last planned"];
  return <><table className="tt"><thead><tr>{TRIP_COLS.map((h, i) => <th key={h} style={c.w(i)} aria-sort={by ? ariaSort(by, i) : FROM_PICK[sort] === i ? "descending" : "none"}><button type="button" title={`Sort by ${h}`} onClick={() => setBy(nextSort(by, i, TRIPS_SORT))}>{h}{by ? arrow(by, i) : FROM_PICK[sort] === i ? " \u2193" : ""}</button>{i < 5 && c.grip(i)}</th>)}</tr></thead><tbody>
    {shown.map((t) => { const w = awayIn(t, m.today); return (
      <tr key={t.id} className={t === sel ? "sel" : ""} onClick={() => pick(t)}>
        <td><button type="button" className="t"><Cover src={t.cover} /><span>{t.name}<small>{t.who.label}</small></span></button></td>
        <td><span className={soon(w) ? "soon" : ""}>{w}</span><small>{dates(t)}</small></td>
        <td>{t.country}</td><td>{t.party}</td>
        <td>{t.days > 0 && <div className="bar"><DayBar days={t.days} filled={t.filled} />{t.filled} of {t.days}</div>}</td><td className="s">{last(t, m.today)}</td>
      </tr>); })}
  </tbody></table>{more}</>;
}

type Plan = { ship?: boolean; days: { date: string; items: { at: string; name: string }[] }[]; saved: string[] };
const weekday = (d: string) => `${"Sun Mon Tue Wed Thu Fri Sat".split(" ")[new Date(d + "T12:00:00Z").getUTCDay()]} ${dm(d)}`;

export function TripCard({ m, t, openPerson, shared, activity }: { m: Model; t: Trip; openPerson: (p: Person) => void; /** Who it is shared with. */ shared?: Shared; /** What was done on it lately, and by whom. */ activity?: ActivityDoor }) {
  const [plan, setPlan] = useState<Plan | "failed" | null>(null), over = t.phase === "Past";
  useEffect(() => {
    let off = false;
    setPlan(null);
    fetch(`/api/admin/trip/${t.id}`).then((r) => (r.ok ? r.json() : Promise.reject())).then((j: Plan) => { if (!off) setPlan(j); }).catch(() => { if (!off) setPlan("failed"); });
    return () => { off = true; };
  }, [t.id]);
  const ship = !!t.ship || !!plan && plan !== "failed" && !!plan.ship;
  // Empty days in a row read as one line.
  const groups: { from: string; to: string; items: Plan["days"][number]["items"] }[] = [];
  if (plan && plan !== "failed") for (const d of plan.days) { const g = groups[groups.length - 1]; if (!d.items.length && g && !g.items.length) g.to = d.date; else groups.push({ from: d.date, to: d.date, items: d.items }); }
  return (
    <>
      <h2>{t.name}</h2><p className="sub">{t.start ? `${dates(t)} ${t.start.slice(0, 4)} · ${awayIn(t, m.today)}` : "No dates"}</p>
      <div className="bx">
        <Row icon="people" label={t.who.label} value={onText(t.who, m.today)} onClick={() => openPerson(t.who)} />
        {t.country && <Row icon="pin" label={t.place ?? t.country} value={t.party ? `${t.party} ${t.party === 1 ? "traveller" : "travellers"}` : ""} />}
        <Row icon="flight" label={t.flight ? "Flights in" : "No flights"} rust={!t.flight && !over} />
        <Row icon="bag" label={t.stay ? "Stay in" : ship ? "On the ship" : "No place to stay"} rust={!t.stay && !ship && !over} />
        <Row icon="calendar" label={`${t.filled} of ${t.days} days planned`} rust={t.filled < t.days / 2 && !over} />
      </div>
      <a className="go" href={`/admin/view/${t.id}`}>Open trip</a>
      {shared && <><h3>Shared with</h3>{shared.joined.length + shared.invited.length === 0 ? <p className="sub">Nobody yet</p> : <div className="bx" data-testid="shared-with">
        {shared.joined.map((p) => <Row key={p.id} icon="people" label={p.label} value="Joined" onClick={() => openPerson(p)} />)}
        {shared.invited.map((e) => <Row key={e} icon="people" label={e} value="Invited" />)}
      </div>}</>}
      {activity && <Activity key={t.id} userId="" tripId={t.id} door={activity} />}
      {plan === "failed" ? <p className="dn">Couldn&apos;t load the plan.</p> : plan && <>
        {plan.days.some((d) => d.items.length) && <><h3>Plan</h3>{groups.map((g) => (
          <div key={g.from} className={`d${g.items.length ? "" : " no"}`}><b>{weekday(g.from)}</b>{g.items.length ? <div>{g.items.map((x, i) => <div key={i} className="i"><em>{x.at}</em><span>{x.name}</span></div>)}</div> : <span>Nothing planned{g.to !== g.from ? ` to ${weekday(g.to)}` : ""}</span>}</div>
        ))}</>}
        {plan.saved.length > 0 && <><h3>Saved</h3><p className="sub">{plan.saved.slice(0, 12).join(", ")}{plan.saved.length > 12 ? ` and ${plan.saved.length - 12} more` : ""}</p></>}
      </>}
    </>
  );
}
