"use client";

import { useState } from "react";
import { STEPS, STOPS, matches, numbers, type Model, type Person, type Who } from "@/lib/admin/model";
import { MONTHS, before, dm, monthsIn, periodName, span, step } from "@/lib/admin/period";
import { Change, MoneyBox, Split } from "./Money";
import { Face, Over, exact } from "./bits";

export type Metric = "New people" | "Used Roam" | "Came back" | "New customers";
const METRICS: Metric[] = ["New people", "Used Roam", "Came back", "New customers"];

/** One number for a period, and the people behind it. */
export function metric(m: Model, k: Metric, per: string, who: Who, viewed: string): { v: number; text: string; people: [Person, string][] } {
  const n = numbers(m, per, who, viewed), on = (p: Person) => (p.last ? `Last on ${p.last === m.today ? "today" : dm(p.last)}` : "Never got in");
  if (k === "New people") return { v: n.joined.length, text: n.joined.length.toLocaleString("en-CA"), people: n.joined.map((p) => [p, `Joined ${dm(p.joined)}`]) };
  if (k === "Used Roam") return { v: n.used.length, text: n.used.length.toLocaleString("en-CA"), people: n.used.map((p) => [p, on(p)]) };
  if (k === "New customers") return { v: n.customers.length, text: n.customers.length.toLocaleString("en-CA"), people: n.customers.map((p) => [p, exact(n.sales.filter((s) => s.user === p.id).reduce((a, s) => a + s.amount, 0))]) };
  const v = n.placed.length ? Math.round((n.back.length / n.placed.length) * 100) : 0, came = new Set(n.back);
  return { v, text: `${v}%`, people: n.placed.slice().sort((a, b) => +came.has(b) - +came.has(a)).map((p) => [p, came.has(p) ? `Planned on ${p.worked.length} days` : "Planned on one day"]) };
}

export default function Dashboard({ m, per, who, setPer, picks, openList, openPerson }: {
  m: Model; per: string; who: Who; setPer: (k: string) => void; picks: React.ReactNode; openList: (name: string, people: Person[]) => void; openPerson: (p: Person) => void;
}) {
  const [graph, setGraph] = useState<Metric | null>(null);
  const prev = before(per, m.today, m.first), cur = m.today.slice(0, 7), last = [span(per)[1].slice(0, 7), cur].sort()[0];
  const joined = numbers(m, per, who).joined, eight = Array.from({ length: 8 }, (_, i) => step(last, i - 7));
  return (
    <div id="dash">
      {picks}
      <MoneyBox m={m} per={per} who={who} setPer={setPer} />
      <div className="ks">
        {METRICS.map((k) => {
          const now = metric(m, k, per, who, per), was = prev ? metric(m, k, prev, who, per).v : 0, bars = eight.map((x) => metric(m, k, x, who, per).v), top = Math.max(1, ...bars);
          return (
            <button key={k} type="button" className="k" onClick={() => setGraph(k)}>
              <div><span>{k}</span><b>{now.text}</b>{k === "Came back" ? <em>planned on a second day</em> : <Change now={now.v} was={was} prev={prev} />}</div>
              <div className="sp" aria-hidden="true">{bars.map((v, i) => <i key={i} className={i === 7 ? "on" : ""} style={{ height: `${Math.max(6, (v / top) * 100)}%` }} />)}</div>
            </button>
          );
        })}
      </div>
      <section id="fun"><h2>How far new people got</h2>
        {!joined.length ? <p className="ok">Nobody joined.</p> : STEPS.map((t, i) => {
          const got = joined.filter((p) => p.reached >= i);
          return <button key={t} type="button" className="st" onClick={() => openList(i ? `Got to ${t}` : t, got)}><span>{t}</span><div className="bg"><i style={{ width: `${(got.length / joined.length) * 100}%` }} /></div><b>{got.length.toLocaleString("en-CA")}</b><em>{i ? `${Math.round((got.length / joined.length) * 100)}%` : ""}</em></button>;
        })}
      </section>
      <section id="need"><h2>Stuck at</h2>
        {STOPS.map((t) => {
          const every = m.people.filter((p) => p.why === t), some = every.filter((p) => matches(p, who, per));
          return <button key={t} type="button" className="sk" onClick={() => openList(some.length === every.length ? t : `${t}, ${who.toLowerCase()}`, some)}><span>{t}</span><b>{some.length.toLocaleString("en-CA")}</b><i aria-hidden="true">›</i></button>;
        })}
      </section>
      <Split m={m} per={per} who={who} />
      {graph && <Graph m={m} k={graph} per={per} who={who} last={last} onClose={() => setGraph(null)} openPerson={openPerson} />}
    </div>
  );
}

function Graph({ m, k, per, who, last, onClose, openPerson }: { m: Model; k: Metric; per: string; who: Who; last: string; onClose: () => void; openPerson: (p: Person) => void }) {
  const whole = monthsIn(per).length === 1 && !per.includes("..");
  const [at, setAt] = useState(whole ? per : last), [over, setOver] = useState<string | null>(null);
  const cur = m.today.slice(0, 7), end = at > step(cur, -12) ? cur : step(at, 6), months = Array.from({ length: 12 }, (_, i) => step(end, i - 11));
  const vals = months.map((x) => metric(m, k, x, who, per)), top = Math.max(1, ...vals.map((x) => x.v)), shown = metric(m, k, over ?? at, who, per), list = metric(m, k, at, who, per).people;
  return (
    <Over label={k} onClose={onClose}>
      <div className="gh"><span>{k}, {periodName(over ?? at)}</span><b>{shown.text}</b></div>
      <div className="ch gc">
        {months.map((x, i) => (
          <button key={x} type="button" className={x === at ? "cur" : ""} aria-label={`${periodName(x)}: ${vals[i].text}`} onMouseEnter={() => setOver(x)} onMouseLeave={() => setOver(null)} onClick={() => { setAt(x); setOver(null); }}>
            <div><i style={{ height: `${Math.max((vals[i].v / top) * 100, vals[i].v ? 3 : 0)}%` }} />{vals[i].v > 0 && <b style={{ bottom: `${(vals[i].v / top) * 100}%` }}>{vals[i].text}</b>}</div>
            <span>{MONTHS[+x.slice(5) - 1]}</span>
          </button>
        ))}
      </div>
      {list.length > 0 && <div className="bx">{list.slice(0, 40).map(([p, x]) => <button key={p.id} type="button" className="rw" onClick={() => openPerson(p)}><Face name={p.label} /><span>{p.label}</span><small>{x}</small><i aria-hidden="true">›</i></button>)}</div>}
      {list.length > 40 && <p className="ok">and {list.length - 40} more</p>}
    </Over>
  );
}
