"use client";

import { useState } from "react";
import { nextStep, stateOf, type Model, type Person, type Trip } from "@/lib/admin/model";
import { dm, rangeLabel } from "@/lib/admin/period";
import { Cover, Face, Row } from "./bits";

export type Act = (p: Person, action: "note" | "flag" | "clear" | "skip" | "unskip" | "block" | "unblock", value?: string) => Promise<string | null>;
export const onText = (p: Person, today: string) => (!p.last ? "Never" : p.last === today ? "Today" : dm(p.last));
const nextText = (p: Person, today: string) => (p.skip ? "Not now" : p.why === "Suspicious" ? (p.blocked ? "–" : "Decide") : nextStep(p, today)?.do ?? "–");

export function PeopleList({ m, rows, sel, wide, pick }: { m: Model; rows: Person[]; sel: Person | null; wide: boolean; pick: (p: Person) => void }) {
  const [n, setN] = useState(60);
  if (!rows.length) return <p className="none">Nobody here.</p>;
  const shown = rows.slice(0, n);
  if (sel && !shown.includes(sel) && rows.includes(sel)) shown.unshift(sel);
  const more = rows.length > n && <button type="button" className="more" onClick={() => setN(n + 200)}>Show more</button>;
  if (!wide) {
    return <><div className="bx flat">{shown.map((p) => { const s = stateOf(p); return (
      <button key={p.id} type="button" className="row" onClick={() => pick(p)}><Face name={p.label} /><div className="in"><div className="l"><strong>{p.label}</strong><span>{p.last ? `On ${onText(p, m.today).replace("Today", "today")}` : ""}</span></div><div className="l"><em className={s.act ? "warn" : ""}>{s.text}</em></div></div></button>
    ); })}</div>{more}</>;
  }
  return <><table className="pt"><thead><tr><th>Person</th><th>Where they are</th><th>Next step</th><th>Last on</th></tr></thead><tbody>
    {shown.map((p) => { const s = stateOf(p); return (
      <tr key={p.id} className={p === sel ? "sel" : ""} onClick={() => pick(p)}>
        <td><button type="button" className="t"><Face name={p.label} /><span>{p.label}</span></button></td><td className={s.act ? "warn" : ""}>{s.text}</td><td>{nextText(p, m.today)}</td><td className="s">{onText(p, m.today)}</td>
      </tr>); })}
  </tbody></table>{more}</>;
}

/** One person: who they are, where they are stuck, what to say, and what Brennan has decided. */
export function PersonCard({ m, p, act, openTrip }: { m: Model; p: Person; act: Act; openTrip: (t: Trip) => void }) {
  const step = nextStep(p, m.today);
  const [text, setText] = useState(step?.message ?? ""), [copied, setCopied] = useState(false), [sure, setSure] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const [note, setNote] = useState(p.note ?? ""), [noting, setNoting] = useState(!!p.note);
  const run = (a: Parameters<Act>[1], v?: string) => { setBusy(true); setErr(""); void act(p, a, v).then((e) => { setBusy(false); setSure(false); setErr(e ?? ""); }); };
  const copy = () => navigator.clipboard.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }, () => setErr("Couldn't copy. Select the message and copy it."));
  return (
    <>
      <div className="hd"><Face name={p.label} big /><div><h2>{p.label}</h2><p>Joined {dm(p.joined)} · {p.last ? `last on ${onText(p, m.today).replace("Today", "today")}` : "never got in"}</p></div></div>
      {err && <p className="dn" role="alert">{err}</p>}
      {p.why === "Suspicious" && (
        <div className="bx actn"><h4>Suspicious</h4><p>{p.suspicion}</p>
          {p.blocked ? <button type="button" className="sec" disabled={busy} onClick={() => run("unblock")}>Unblock</button>
            : sure ? <><small>They can&apos;t sign in again, and any AI they connected is cut off. A screen they already have open can last up to an hour. You can undo this.</small><button type="button" className="go" disabled={busy} onClick={() => run("block")}>Yes, block {p.label}</button><button type="button" className="sec" onClick={() => setSure(false)}>Cancel</button></>
            : <><button type="button" className="go" onClick={() => setSure(true)}>Block</button><button type="button" className="sec" disabled={busy} onClick={() => run("clear")}>Not suspicious</button></>}
        </div>
      )}
      {step && (
        <div className="bx actn"><h4>Stuck at: {p.why}</h4><p>{step.because}</p>
          {p.skip ? <button type="button" className="sec" disabled={busy} onClick={() => run("unskip")}>Bring this back</button> : <>
            <textarea rows={6} aria-label="Message" value={text} onChange={(e) => setText(e.target.value)} />
            <button type="button" className="go" disabled={!text.trim()} onClick={copy}>{copied ? "Copied" : "Copy message"}</button>
            <button type="button" className="sec" disabled={busy} onClick={() => run("skip", p.why)}>Not now</button>
          </>}
        </div>
      )}
      <div className="bx">
        <Row icon="mail" label={p.email ?? "No email"} value={p.paid ? "Customer" : "Free"} />
        {p.ai && <Row icon="link" label="AI connected" />}
        {p.errors > 0 && <Row icon="alert" label={`${p.errors} ${p.errors === 1 ? "error" : "errors"} in 30 days`} rust />}
        {p.guestOn && <Row icon="people" label={`Guest on ${p.guestOn}`} />}
      </div>
      {p.trips.length > 0 && <div className="bx">{p.trips.map((t) => (
        <button key={t.id} type="button" className="rw" onClick={() => openTrip(t)}><Cover src={t.cover} /><span>{t.name}<em>{t.start ? `${rangeLabel(t.start, t.end ?? t.start)} · ${t.filled} of ${t.days} days` : "No dates"}</em></span><i aria-hidden="true">›</i></button>
      ))}</div>}
      {noting ? <><textarea rows={3} placeholder="Note" aria-label="Note" value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} />{note.trim() !== (p.note ?? "") && <button type="button" className="sec" disabled={busy} onClick={() => run("note", note)}>Save note</button>}</>
        : <button type="button" className="sec" onClick={() => setNoting(true)}>Add a note</button>}
      {p.why !== "Suspicious" && <button type="button" className="sec" disabled={busy} onClick={() => run("flag")}>Flag as suspicious</button>}
    </>
  );
}
