"use client";

import { useState } from "react";
import NoteCard from "@/components/notes/NoteCard";
import { warningSubject, warningText } from "@/lib/admin/alerts";
import { countryName } from "@/lib/alerts/countries";
import { firstName, type Person, type PersonAlert } from "@/lib/admin/model";
import { OWN_WORDS, forApp } from "@/lib/admin/note";
import type { By } from "@/lib/admin/shown";
import type { Send } from "./People";

/** One travel warning for one trip, with the message to approve. The same box as the other steps. */
export default function AlertBox({ p, a, ways, send, skip }: { p: Person; a: PersonAlert; ways: { by: By; label: string; send: string }[]; send: Send; skip: (a: PersonAlert) => Promise<string | null> }) {
  const [by, setBy] = useState<By>(ways[0]?.by ?? "email"), [text, setText] = useState(() => warningText(a, firstName(p))), [subject, setSubject] = useState(() => warningSubject(a));
  const [look, setLook] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const mail = by === "email", run = (f: () => Promise<string | null>) => { setBusy(true); setErr(""); void f().then((e) => { setBusy(false); setErr(e ?? ""); }); };
  return (
    <div className="bx actn"><h4>Travel warning</h4>
      <p>{a.name}, {countryName(a.country)}</p><p>{a.before} → {a.after}</p>
      <p><a href={a.link} target="_blank" rel="noreferrer" style={{ textDecoration: "underline" }}>{new URL(a.link).hostname}</a></p>
      {err && <p className="dn" role="alert">{err}</p>}
      {ways.length > 1 && <div className="way" role="group" aria-label="Send by">{ways.map((w) => <button key={w.by} type="button" aria-pressed={by === w.by} disabled={busy} onClick={() => { setLook(false); setBy(w.by); }}>{w.label}</button>)}</div>}
      {look && by === "app" ? <div className="look"><NoteCard note={forApp(text)} onClose={() => setLook(false)} /></div> : <>{mail && <input aria-label="Subject" value={subject} maxLength={200} onChange={(e) => setSubject(e.target.value)} />}<textarea rows={6} aria-label="Message" value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} /></>}
      <button type="button" className="go" disabled={busy || !text.trim() || (mail && (!subject.trim() || !p.email))} onClick={() => run(() => send([{ p, step: OWN_WORDS, body: text, by, alert: a, ...(mail ? { subject } : {}) }]))}>{ways.find((w) => w.by === by)?.send ?? "Send email"}</button>
      <div className="also">{by === "app" && <button type="button" disabled={!text.trim()} onClick={() => setLook(!look)}>{look ? "Edit" : "Preview"}</button>}<button type="button" disabled={busy} onClick={() => run(() => skip(a))}>Not now</button></div>
    </div>
  );
}
