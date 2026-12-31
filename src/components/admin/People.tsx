"use client";

import { useState } from "react";
import { STOPS, neverIn, nextStep, stageOf, type Model, type Person, type PersonAlert, type Trip } from "@/lib/admin/model";
import { addressOf, livesLine } from "@/lib/admin/lives";
import { useCols } from "./cols";
import { PEOPLE_SORT, ariaSort, arrow, nextSort, sortBy, type ColSort } from "@/lib/admin/sortRows";
import { Activity, Faults, type ActivityDoor } from "./Activity";
import { needsAttention } from "@/lib/admin/kinds";
import { OWN_WORDS, forApp } from "@/lib/admin/note";
import { subjectOf } from "@/lib/admin/email";
import { approvable, onText, waysTo, type By } from "@/lib/admin/shown";
import { BY_NAME, DONE, UNKNOWN, WITHIN_DAYS, cameBack, didIt, resultsFor } from "@/lib/admin/results";
import { OWN } from "@/lib/admin/wording";
import { sourceName } from "@/lib/signin/source";
import NoteCard from "@/components/notes/NoteCard";
import { dm, rangeLabel } from "@/lib/admin/period";
import { Cover, Face, Over, Row } from "./bits";
import AlertBox from "./Alerts";

export type Act = (p: Person, action: "note" | "flag" | "clear" | "skip" | "unskip" | "block" | "unblock" | "ignore" | "unignore", value?: string) => Promise<string | null>;
const BY: { by: By; label: string; send: string }[] = [{ by: "app", label: "In Roam", send: "Send in Roam" }, { by: "email", label: "Email", send: "Send email" }, { by: "ai", label: "AI", send: "Send to their AI" }];
export interface Outgoing { p: Person; step: string; body: string; by: By; subject?: string; wording?: string; alert?: PersonAlert }
export type Send = (list: Outgoing[]) => Promise<string | null>;
const dayOf = (at: string) => new Date(at).toLocaleDateString("en-CA", { timeZone: "America/Toronto" });

const PEOPLE_COLS = ["Person", "Email", "Stage", "Needs attention", "Last active", "City", "Province", "Country"];

/** hideStage: a stage's own list, where every row would say the same word. */
export function PeopleList({ m, rows, sel, wide, pick, hideStage }: { m: Model; rows: Person[]; sel: Person | null; wide: boolean; pick: (p: Person) => void; hideStage?: boolean }) {
  const [n, setN] = useState(60);
  const c = useCols("people");
  // A click on a heading sorts by it; again flips it. Until then the list keeps its own order.
  const [by, setBy] = useState<ColSort | null>(null);
  if (!rows.length) return <p className="none">Nobody here.</p>;
  const sorted = wide ? sortBy(rows, PEOPLE_SORT, by, m.today) : rows;
  const shown = sorted.slice(0, n);
  if (sel && !shown.includes(sel) && rows.includes(sel)) shown.unshift(sel);
  const more = rows.length > n && <button type="button" className="more" onClick={() => setN(n + 200)}>Show more</button>;
  if (!wide) {
    return <><div className="bx flat">{shown.map((p) => { const need = needsAttention(p, m.today); return (
      <button key={p.id} type="button" className="row" onClick={() => pick(p)}><Face name={p.label} /><div className="in"><div className="l"><strong>{p.label}{p.ignored && <em className="ig">Ignored</em>}</strong><span>{p.last ? `Active ${onText(p, m.today).replace("Today", "today")}` : ""}</span></div>{(p.email || (hideStage && need)) && <div className="l"><span>{p.email}</span>{hideStage && need && <em className="warn">Needs attention</em>}</div>}{!hideStage && <div className="l"><span>{stageOf(p)}</span>{need && <em className="warn">Needs attention</em>}</div>}{livesLine(p.lives) && <div className="l"><span>{livesLine(p.lives)}</span></div>}</div></button>
    ); })}</div>{more}</>;
  }
  return <><table className="pt"><thead><tr>{PEOPLE_COLS.map((h, i) => <th key={h} style={c.w(i)} aria-sort={ariaSort(by, i)}><button type="button" title={`Sort by ${h}`} onClick={() => setBy(nextSort(by, i, PEOPLE_SORT))}>{h}{arrow(by, i)}</button>{i < PEOPLE_COLS.length - 1 && c.grip(i)}</th>)}</tr></thead><tbody>
    {shown.map((p) => { const need = needsAttention(p, m.today); return (
      <tr key={p.id} className={p === sel ? "sel" : ""} onClick={() => pick(p)}>
        <td><button type="button" className="t"><Face name={p.label} /><span>{p.label}</span>{p.ignored && <em className="ig">Ignored</em>}</button></td><td className="em" title={p.email ?? undefined}>{p.email}</td><td>{stageOf(p)}</td><td className={need ? "warn" : "s"}>{need ? "Yes" : "No"}</td><td className="s">{onText(p, m.today)}</td><td>{p.lives?.city}</td><td>{p.lives?.region}</td><td>{p.lives?.country}</td>
      </tr>); })}
  </tbody></table>{more}</>;
}

/** Every message on this list, approved together. Asks once more before it sends. */
export function ApproveAll({ rows, list, today, send, pick }: { rows: Person[]; list: string; today: string; send: Send; pick?: (p: Person) => void }) {
  const [sure, setSure] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState(""), [see, setSee] = useState(false);
  const go = approvable(rows, list, today);
  if (go.length < 2 && !err) return null;
  return (<>
    <div className="bt"><span>{err ? <b className="dn" role="alert">{err}</b> : sure ? `Send ${go.length} now?` : <button type="button" className="see" onClick={() => setSee(true)}>{`${go.length} messages ready`}</button>}</span>
      {sure && <button type="button" className="sec" onClick={() => setSure(false)}>Cancel</button>}
      <button type="button" className="go" disabled={busy || !go.length} onClick={() => {
        if (!sure) { setErr(""); setSure(true); return; }
        setBusy(true);
        void send(go.map((p) => { const s = nextStep(p, today)!; return { p, step: p.why, body: s.message, by: "app" as const, wording: s.wording }; })).then((e) => { setBusy(false); setSure(false); setErr(e ?? ""); });
      }}>{sure ? "Yes, send" : "Approve all"}</button>
    </div>
      {/* Who gets one, and what it says (24 Dec 2026: he couldn't tell from the count). */}
      {see && <Over label="Messages ready" onClose={() => setSee(false)}><h2>{go.length} messages ready</h2><div className="bx">{go.map((p) => <button key={p.id} type="button" className="rw msg" onClick={() => { setSee(false); pick?.(p); }}><Face name={p.label} /><span>{p.label}<em>{nextStep(p, today)!.message}</em></span><i aria-hidden="true">›</i></button>)}</div></Over>}
  </>);
}

/** What people at this step did after each message, by wording and by how it was sent. A line opens the words. */
export function AfterMessage({ m, step }: { m: Model; step: string }) {
  const [open, setOpen] = useState<string | null>(null), rows = m.tracked && (STOPS as readonly string[]).includes(step) ? resultsFor(m, step) : [];
  if (!rows.length) return null;
  return (
    <><h3>After a message, {WITHIN_DAYS} days</h3><div className="bx">{rows.map((r) => { const k = `${r.wording} ${r.channel}`; return (
      <button key={k} type="button" className="rw" aria-expanded={open === k} onClick={() => setOpen(open === k ? null : k)}>
        <span>{r.wording === OWN ? "Own words" : r.wording === UNKNOWN ? "Unknown wording" : `Wording ${r.wording}`} · {BY_NAME[r.channel] ?? r.channel}<em>{r.sent} sent{r.seen === null ? "" : ` · ${r.seen} seen`} · {r.back} came back · {r.did} {DONE[step]}</em>{open === k && <em>{r.body}</em>}</span>
      </button>
    ); })}</div></>
  );
}

/** One person: who they are, where they are stuck, what to say, and what Brennan has decided. */
export function PersonCard({ m, p, act, send, skipAlert, openTrip, activity }: { m: Model; p: Person; act: Act; send: Send; skipAlert: (a: PersonAlert) => Promise<string | null>; openTrip: (t: Trip) => void; /** Reads what they did lately and what went wrong; without it neither is drawn. */ activity?: ActivityDoor }) {
  const step = nextStep(p, m.today), [look, setLook] = useState(false), [writing, setWriting] = useState(false);
  const [text, setText] = useState(step?.message ?? ""), [sure, setSure] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  // Someone who never signed in can't see a message inside Roam: theirs is an email.
  const ways = BY.filter((w) => waysTo(p).includes(w.by));
  const [by, setBy] = useState<By>(p.in ? "app" : "email"), mail = by === "email", [subject, setSubject] = useState(() => subjectOf(p, step ? p.why : OWN_WORDS));
  const [note, setNote] = useState(p.note ?? ""), [noting, setNoting] = useState(!!p.note), [faults, setFaults] = useState(false), [ignoring, setIgnoring] = useState(false), [reason, setReason] = useState("");
  const run = (a: Parameters<Act>[1], v?: string) => { setBusy(true); setErr(""); void act(p, a, v).then((e) => { setBusy(false); setSure(false); setErr(e ?? ""); }); };
  // Changed words count for neither wording.
  const asWritten = !!step && text.trim() === step.message.trim() && (!mail || subject.trim() === subjectOf(p, p.why));
  const deliver = (kind: string) => { setBusy(true); setErr(""); void send([{ p, step: kind, body: text, by, wording: kind !== OWN_WORDS && asWritten ? step.wording : OWN, ...(mail ? { subject } : {}) }]).then((e) => { setBusy(false); setErr(e ?? ""); if (!e) { setLook(false); setWriting(false); if (kind === OWN_WORDS) setText(""); } }); };
  const how = ways.length > 1 && <div className="way" role="group" aria-label="Send by">{ways.map((w) => <button key={w.by} type="button" aria-pressed={by === w.by} disabled={busy} onClick={() => { setLook(false); setBy(w.by); }}>{w.label}</button>)}</div>;
  const box = <>{how}{look && by === "app" ? <div className="look"><NoteCard note={forApp(text)} onClose={() => setLook(false)} /></div> : <>{mail && <input aria-label="Subject" value={subject} maxLength={200} onChange={(e) => setSubject(e.target.value)} />}<textarea rows={6} aria-label="Message" value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} /></>}</>;
  const go = (kind: string) => <button type="button" className="go" disabled={busy || !text.trim() || (mail && (!subject.trim() || !p.email))} onClick={() => deliver(kind)}>{BY.find((w) => w.by === by)!.send}</button>;
  const see = by === "app" && <button type="button" disabled={!text.trim()} onClick={() => setLook(!look)}>{look ? "Edit" : "Preview"}</button>;
  return (
    <>
      <div className="hd"><Face name={p.label} big /><div><h2>{p.label}</h2><p>Joined {dm(p.joined)} · {p.last ? `last active ${onText(p, m.today).replace("Today", "today")}` : neverIn(p).toLowerCase()}</p></div></div>
      {err && <p className="dn" role="alert">{err}</p>}
      {p.ignored && (
        <div className="igr"><span>Ignored {dm(p.ignored.slice(0, 10))}</span>{p.ignoreReason && <em>{p.ignoreReason}</em>}<button type="button" disabled={busy} onClick={() => run("unignore")}>Stop ignoring</button></div>
      )}
      {p.why === "Suspicious" && (
        <div className="bx actn"><h4>Suspicious</h4><p>{p.suspicion}{p.blocked && p.blockReason ? `: ${p.blockReason}` : ""}</p>
          {p.blocked ? <button type="button" className="sec" disabled={busy} onClick={() => run("unblock")}>Unblock</button>
            : sure ? <><small>They can&apos;t sign in again, and any AI they connected is cut off. A screen they already have open can last up to an hour. You can undo this.</small><button type="button" className="go" disabled={busy} onClick={() => run("block")}>Yes, block {p.label}</button><button type="button" className="sec" onClick={() => setSure(false)}>Cancel</button></>
            : <><button type="button" className="go" onClick={() => setSure(true)}>Block</button><button type="button" className="sec" disabled={busy} onClick={() => run("clear")}>Not suspicious</button></>}
        </div>
      )}
      {p.alerts.map((a) => <AlertBox key={a.id} p={p} a={a} ways={ways} send={send} skip={skipAlert} />)}
      {step && (
        <div className="bx actn"><h4>Stuck at: {p.why}</h4><p>{step.because}</p>
          {p.skip ? <button type="button" className="sec" disabled={busy} onClick={() => run("unskip")}>Bring this back</button> : p.messaged ? <p className="up">✓ Sent {dm(p.messaged.on)}</p> : <>
            {box}
            {go(p.why)}
            <div className="also">{see}<button type="button" disabled={busy} onClick={() => run("skip", p.why)}>Not now</button></div>
          </>}
        </div>
      )}
      <div className="bx">
        <Row icon="mail" label={p.email ?? "No email"} value={p.paid ? "Customer" : "Free"} />
        {p.now && <Row icon="flight" label={`On ${p.now.title || p.now.place || "a trip"}`} value={p.now.end ? `until ${dm(p.now.end)}` : ""} />}
        {addressOf(p.lives) && <Row icon="home" label={addressOf(p.lives)} />}
        {p.lives?.passport && <Row icon="badge" label={p.lives.passport} value="Passport" />}
        {p.source && <Row icon="pin" label={sourceName(p.source)} value="Source" />}
        {p.ai && <Row icon="link" label="AI connected" />}
        {p.errors > 0 && <Row icon="alert" label={`${p.errors} ${p.errors === 1 ? "error" : "errors"} in 30 days`} rust onClick={activity ? () => setFaults(!faults) : undefined} />}
        {faults && activity && <Faults userId={p.id} door={activity} />}
        {p.guestOn && <Row icon="people" label={`Guest on ${p.guestOn}`} />}
      </div>
      {p.trips.length > 0 && <div className="bx">{p.trips.map((t) => (
        <button key={t.id} type="button" className="rw" onClick={() => openTrip(t)}><Cover src={t.cover} /><span>{t.name}<em>{t.start ? `${rangeLabel(t.start, t.end ?? t.start)} · ${t.filled} of ${t.days} days` : "No dates"}</em></span><i aria-hidden="true">›</i></button>
      ))}</div>}
      {activity && <Activity userId={p.id} door={activity} />}
      {p.messages.length > 0 && <div className="bx">{p.messages.map((x) => <div key={x.id} className="rw msg"><span>{x.body}<em>{dm(x.on)}{x.channel === "email" ? " · Email" : x.channel === "ai" ? " · AI" : ""}{x.read ? " · Seen" : ""}{cameBack(x) ? ` · Back ${dm(dayOf(x.back!))}` : ""}{didIt(x) && DONE[x.step] ? ` · ${DONE[x.step].replace(/^./, (c) => c.toUpperCase())}` : ""}</em></span></div>)}</div>}
      {!step && p.in && p.why !== "Suspicious" && !p.ignored && (writing
        ? <div className="bx actn">{box}{go(OWN_WORDS)}<div className="also">{see}<button type="button" onClick={() => { setWriting(false); setLook(false); }}>Cancel</button></div></div>
        : <button type="button" className="sec" onClick={() => setWriting(true)}>Write a message</button>)}
      {noting ? <><textarea rows={3} placeholder="Note" aria-label="Note" value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} />{note.trim() !== (p.note ?? "") && <button type="button" className="sec" disabled={busy} onClick={() => run("note", note)}>Save note</button>}</>
        : <button type="button" className="sec" onClick={() => setNoting(true)}>Add a note</button>}
      {!p.ignored && (ignoring
        ? <><input aria-label="Reason" placeholder="Reason" value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} /><button type="button" className="go" disabled={busy} onClick={() => { setIgnoring(false); run("ignore", reason); }}>Ignore {p.label}</button><button type="button" className="sec" onClick={() => setIgnoring(false)}>Cancel</button></>
        : <button type="button" className="sec" disabled={busy} onClick={() => setIgnoring(true)}>Ignore</button>)}
      {p.why !== "Suspicious" && !p.ignored && <button type="button" className="sec" disabled={busy} onClick={() => run("flag")}>Flag as suspicious</button>}
    </>
  );
}
