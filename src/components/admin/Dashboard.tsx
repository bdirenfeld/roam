"use client";

import { useEffect, useMemo, useState } from "react";
import { STEPS, STOPS, matches, numbers, type Model, type Person, type Who } from "@/lib/admin/model";
import { MONTHS, before, monthsIn, periodName, span, step } from "@/lib/admin/period";
import { METRICS, axis, metric, nextMetric, type Metric } from "@/lib/admin/shown";
import { dm } from "@/lib/admin/period";
import type { Stopped } from "@/lib/admin/autopilot";
import { Change, MoneyBox, Split } from "./Money";
import { Face, Over } from "./bits";
import { WARNING } from "@/lib/admin/alerts";
import { KINDS, duds, kinds, nextGroups, nextList, nextRun, runText, type LastRun, type Next } from "@/lib/admin/kinds";

/** How a message goes, as the owner reads it. */
const WAY = { email: "Email", app: "In Roam", ai: "Their AI" } as const, WAYS = ["email", "app", "ai"] as const, HOW = { email: "by email", app: "in Roam", ai: "through their AI" } as const;
/**
 * What the next run sends, one row for each message however many people get it (25 Dec 2026: a hundred messages one
 * under another can't be read). Each row: how many, how they go, and the words with a blank where they change from
 * person to person. The names are behind the row.
 */
function NextRun({ going, when, onClose, openPerson }: { going: Next[]; when: string; onClose: () => void; openPerson: (p: Person) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <Over label={`Next run ${when}`} onClose={onClose}>
      <h2>Next run {when}</h2>
      <div className="bx">{nextGroups(going).map(({ step, words, rows }) => {
        const key = `${step}|${words}`;
        return [
          <button key={key} type="button" className="rw msg" aria-expanded={open === key} onClick={() => setOpen(open === key ? null : key)}>
            <span>{step} · {rows.length.toLocaleString("en-CA")} {rows.length === 1 ? "person" : "people"}
              <em>{WAYS.map((w) => [rows.filter((x) => x.by === w).length, w] as const).filter(([n]) => n).map(([n, w]) => `${n.toLocaleString("en-CA")} ${HOW[w]}`).join(" · ")}</em>
              <em>{words}</em></span><i aria-hidden="true">{open === key ? "⌄" : "›"}</i>
          </button>,
          ...(open === key ? [...rows.slice(0, 40).map((x) => <button key={x.person.id} type="button" className="rw nm" onClick={() => openPerson(x.person)}><Face name={x.person.label} /><span>{x.person.label}</span><small>{WAY[x.by]}</small><i aria-hidden="true">›</i></button>), ...(rows.length > 40 ? [<p key="more" className="ok rw">and {(rows.length - 40).toLocaleString("en-CA")} more</p>] : [])] : []),
        ];
      })}</div>
    </Over>
  );
}
export default function Dashboard({ m, per, who, setPer, picks, openList, openPerson, autopilot, flip, stopped = null, ran = null, next }: {
  m: Model; per: string; who: Who; setPer: (k: string) => void; picks: React.ReactNode; openList: (name: string, people: Person[]) => void; openPerson: (p: Person) => void; autopilot: boolean; flip: () => void; stopped?: Stopped | null; /** What the last run did, and when the next one starts. */ ran?: LastRun | null; next?: string;
}) {
  const [graph, setGraph] = useState<Metric | null>(null);
  // Who Autopilot would write to, leave alone and never write to; and any step it has stopped sending.
  const sort = useMemo(() => kinds(m), [m]), off = useMemo(() => duds(m), [m]), going = useMemo(() => nextList(m), [m]), when = runText(next ? new Date(next) : nextRun(new Date()));
  const [see, setSee] = useState(false);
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
      <section id="fun"><h2>How far new sign-ups got</h2>
        {!joined.length ? <p className="ok">Nobody joined.</p> : STEPS.map((t, i) => {
          const got = joined.filter((p) => p.reached >= i);
          return <button key={t} type="button" className="st" onClick={() => openList(i ? `Got to ${t}` : t, got)}><span>{t}</span><div className="bg"><i style={{ width: `${(got.length / joined.length) * 100}%` }} /></div><b>{got.length.toLocaleString("en-CA")}</b><em>{i ? `${Math.round((got.length / joined.length) * 100)}%` : ""}</em></button>;
        })}
      </section>
      <section id="need"><h2 className="ap">Stuck at<button type="button" role="switch" aria-checked={autopilot} onClick={flip}>Autopilot<i aria-hidden="true" /></button></h2>
        {[...STOPS, ...(m.people.some((p) => p.alerts.length) ? [WARNING] : [])].map((t) => {
          const every = m.people.filter((p) => (t === WARNING ? p.alerts.length > 0 : p.why === t)), some = every.filter((p) => matches(p, who, per));
          return <button key={t} type="button" className="sk" onClick={() => openList(some.length === every.length ? t : `${t}, ${who.toLowerCase()}`, some)}><span>{t}{off.includes(t) && <em>Paused</em>}</span><b>{some.length.toLocaleString("en-CA")}</b><i aria-hidden="true">›</i></button>;
        })}
        {autopilot && <button type="button" className="sk" onClick={() => setSee(true)} disabled={!going.length}><span>Next run {when}</span><b>{going.length.toLocaleString("en-CA")}</b><i aria-hidden="true">›</i></button>}
        {autopilot && ran && <p className="ak on">{ran && <span>Last run {dm(ran.at.slice(0, 10))}: <b>{ran.sent.toLocaleString("en-CA")}</b> sent{ran.failed ? <>, <b>{ran.failed}</b> didn&rsquo;t go</> : null}</span>}</p>}
        {!autopilot && stopped && <p className="ak no">Autopilot stopped itself {dm(stopped.at.slice(0, 10))}: {stopped.reason}</p>}
        <p className="ak">{KINDS.map((k) => <span key={k}>{k === "Stuck" ? "Write to" : k} <b>{sort[k].toLocaleString("en-CA")}</b></span>)}</p>
      </section>
      {see && <NextRun going={going} when={when} onClose={() => setSee(false)} openPerson={openPerson} />}
      <Split m={m} per={per} who={who} />
      {graph && <Graph m={m} k={graph} per={per} who={who} last={last} onClose={() => setGraph(null)} openPerson={openPerson} go={(by) => setGraph(nextMetric(graph, by))} />}
    </div>
  );
}

function Graph({ m, k, per, who, last, onClose, openPerson, go }: { m: Model; k: Metric; per: string; who: Who; last: string; onClose: () => void; openPerson: (p: Person) => void; /** To the next tile (1) or the one before (-1). */ go: (by: number) => void }) {
  const whole = monthsIn(per).length === 1 && !per.includes("..");
  const [at, setAt] = useState(whole ? per : last), [over, setOver] = useState<string | null>(null);
  const cur = m.today.slice(0, 7), end = at > step(cur, -12) ? cur : step(at, 6), months = Array.from({ length: 12 }, (_, i) => step(end, i - 11));
  const vals = months.map((x) => metric(m, k, x, who, per)), pct = k === "Came back", ticks = axis(Math.max(1, ...vals.map((x) => x.v)), pct ? 100 : undefined), top = ticks[ticks.length - 1], shown = metric(m, k, over ?? at, who, per), list = metric(m, k, at, who, per).people;
  // A swipe, or the arrow keys, turns to the next tile's view.
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "ArrowRight") go(1); else if (e.key === "ArrowLeft") go(-1); };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [go]);
  return (
    <Over label={k} onClose={onClose} swipe={go}>
      <div className="gh"><span>{k}, {periodName(over ?? at)}</span><b>{shown.text}</b></div>
      <p className="dots">{METRICS.map((x) => <button key={x} type="button" aria-label={x} aria-pressed={x === k} onClick={() => go(METRICS.indexOf(x) - METRICS.indexOf(k))} />)}</p>
      <div className="ch gc">
        <div className="ax" aria-hidden="true">{ticks.map((t) => <p key={t} style={{ bottom: `${(t / top) * 100}%` }}><u>{pct ? `${t}%` : t.toLocaleString("en-CA")}</u></p>)}</div>
        {months.map((x, i) => (
          <button key={x} type="button" className={x === at ? "cur" : ""} aria-label={`${periodName(x)}: ${vals[i].text}`} onMouseEnter={() => setOver(x)} onMouseLeave={() => setOver(null)} onClick={() => { setAt(x); setOver(null); }}>
            <div><i style={{ height: `${Math.max((vals[i].v / top) * 100, vals[i].v ? 3 : 0)}%` }} />{vals[i].v > 0 && <b style={{ bottom: `${(vals[i].v / top) * 100}%` }}>{pct ? vals[i].text.replace("%", "") : vals[i].text}</b>}</div>
            <span>{MONTHS[+x.slice(5) - 1]}</span>
          </button>
        ))}
      </div>
      {/* The title and graph stay put; the names scroll under them (28 Dec 2026). */}
      <div className="sc">
      {list.length > 0 && <div className="bx">{list.slice(0, 40).map(([p, x]) => <button key={p.id} type="button" className="rw" onClick={() => openPerson(p)}><Face name={p.label} /><span>{p.label}</span><small>{x}</small><i aria-hidden="true">›</i></button>)}</div>}
      {list.length > 40 && <p className="ok">and {list.length - 40} more</p>}
      </div>
    </Over>
  );
}
