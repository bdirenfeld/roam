"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Model, Person, Trip } from "@/lib/admin/model";
import { COLS_FROM, FILTERS, FILTER_BREAKS, MSG_LISTS, UNDER_SENT, bounced, canReply, countOf, fromOf, groupOf, isChat, isMailIn, listWidth, mailHtml, msgRows, noteOf, outcomeOf, preview, reasonOf, secondTab, sourceOf, subjectLine, threadOf, convKey, convOf, whenFull, whenShort, whoShort, type Filter, type Msg, type SortBy } from "@/lib/admin/messages";
import { OWN_WORDS, forApp } from "@/lib/admin/note";
import { OWN } from "@/lib/admin/wording";
import { subjectOf } from "@/lib/admin/email";
import { waysTo, type By } from "@/lib/admin/shown";
import NoteCard from "@/components/notes/NoteCard";
import { Over } from "./bits";
import type { Act, Send } from "./People";

/** His answer to what someone wrote in the Help chat. Null when it went. */
export type Answer = (userId: string, tripId: string | null, body: string) => Promise<string | null>;
const KEEP = "roam.msgs.listW";

const ICONS = {
  mail: "M5 5h14a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2zM3 7l9 6 9-6",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6",
  reply: "M10 6l-6 6 6 6M4 12h9a7 7 0 017 7",
  send: "M4 4l17 8-17 8 3-8zM7 12h8",
  search: "M11 4.5a6.5 6.5 0 110 13 6.5 6.5 0 010-13zM16 16l4.5 4.5",
  back: "M15 5l-7 7 7 7",
  down: "M6 9l6 6 6-6",
  pen: "M4 20l1-5L16 4l4 4L9 19zM14 6l4 4",
  info: "M12 3a9 9 0 110 18 9 9 0 010-18zM12 11v6M12 7.5v.5",
  x: "M6 6l12 12M18 6L6 18",
  expand: "M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7",
} as const;
const Ic = ({ n }: { n: keyof typeof ICONS }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[n]} /></svg>;

const FACES = ["#3A5F7D", "#5B7F3A", "#9A5577", "#8A6A3B", "#4F6D7A", "#7A4F3A", "#1A1A2E"];
function Face({ name, big }: { name: string; big?: boolean }) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % 997;
  const w = name.trim().split(/\s+/);
  return <span aria-hidden="true" className={`g-av${big ? " g-big" : ""}`} style={{ background: FACES[h % FACES.length] }}>{((w[0]?.[0] ?? "?") + (w[1]?.[0] ?? "")).toUpperCase()}</span>;
}
const Tag = ({ x }: { x: Msg }) => (bounced(x) && x.kind !== "in" ? <em className="g-tag g-bad">Bounced</em> : <em className="g-tag">{sourceOf(x)}</em>);

/** An email in its own frame, as tall as its words. */
function Mail({ html }: { html: string }) {
  const [h, setH] = useState(420);
  return <iframe className="g-mf" title="The email as it arrived" sandbox="allow-same-origin" scrolling="no" srcDoc={html} style={{ height: h }} onLoad={(e) => { const d = e.currentTarget.contentDocument; if (d) setH(Math.max(d.documentElement.scrollHeight, d.body.scrollHeight) + 2); }} />;
}
/** A message as the person saw it: the email, the note inside Roam, or plain words. */
function Body({ x }: { x: Msg }) {
  const html = useMemo(() => mailHtml(x), [x]);
  if (html) return <Mail html={html} />;
  if (x.kind !== "in" && x.channel === "app" && !x.reply) return <div className="g-look"><NoteCard note={forApp(x.body)} /></div>;
  return <p className="g-mb">{x.body.trim()}</p>;
}

type Compose = { kind: "new"; to: Person | null; channel: By } | { kind: "reply" | "edit"; id: string };

/** The whole page. On a computer: a button bar, folders, the list and the open message. On a phone: Outlook's phone layout. */
export default function MessagesPage({ m, all, busy, openPerson, openTrip, send, act, answer, answerMail }: { m: Model; all: Msg[]; /** A box is open over the page. */ busy: boolean; openPerson: (p: Person) => void; openTrip: (t: Trip) => void; send: Send; act: Act; answer: Answer; /** Answers an email in the admin@ mailbox, from the mailbox. Null when it went. */ answerMail: (id: string, body: string) => Promise<string | null> }) {
  // Nothing is drawn until the browser says how wide it is: the server can't know.
  const [vw, setVw] = useState<number | null>(null), [listW, setListW] = useState<number | null>(null), mid = useRef<HTMLDivElement>(null), drag = useRef(false), box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const on = () => setVw(window.innerWidth);
    on(); window.addEventListener("resize", on);
    try { const w = Number(localStorage.getItem(KEEP)); if (w) setListW(w); } catch { /* private window */ }
    return () => window.removeEventListener("resize", on);
  }, []);
  const [list, setList] = useState<string>("Inbox"), [second, setSecond] = useState(false), [filter, setFilter] = useState<Filter>("All messages"), [q, setQ] = useState(""), [sel, setSel] = useState<string | null>(null);
  const [by, setBy] = useState<SortBy>("date"), [oldest, setOldest] = useState(false), [menu, setMenu] = useState(false), [folders, setFolders] = useState(false), [finding, setFinding] = useState(false);
  const [shut, setShut] = useState<Record<string, boolean>>({}), [conv, setConv] = useState<Record<string, boolean>>({}), [open, setOpen] = useState<Record<string, boolean>>({}), [n, setN] = useState(200);
  const [compose, setCompose] = useState<Compose | null>(null), [draft, setDraft] = useState(""), [subject, setSubject] = useState(""), [find, setFind] = useState(""), [big, setBig] = useState(false), [going, setGoing] = useState(false), [err, setErr] = useState("");

  const phone = vw !== null && vw < 900, W = vw === null ? 0 : listWidth(listW, vw, vw >= 1250), cols = !phone && W >= COLS_FROM, lower = q.trim().toLowerCase();
  const rows = useMemo(() => msgRows(all, { list, filter, second, lower, by, oldest, cols, tracked: !!m.tracked }), [all, list, filter, second, lower, by, oldest, cols, m.tracked]);
  const fresh = compose?.kind === "new" ? compose : null;
  const msg = rows.find((x) => x.id === sel) ?? all.find((x) => x.id === sel) ?? (phone ? null : rows[0]) ?? null;
  const writing = compose && compose.kind !== "new" && msg && compose.id === msg.id ? compose.kind : null;

  const stop = () => { setCompose(null); setDraft(""); setErr(""); setBig(false); setFind(""); };
  // On a phone an open message is a step of its own: the phone's Back closes it and stays in Messages (1 Jan 2027).
  const sheet = phone && !!(msg || fresh), stepped = useRef(false);
  useEffect(() => {
    try {
      if (sheet && !stepped.current) { window.history.pushState({ ...(window.history.state as object | null), roamMsg: true }, ""); stepped.current = true; }
      else if (!sheet && stepped.current) { stepped.current = false; window.history.back(); }
    } catch { /* no history: its own arrow still closes it */ }
  }, [sheet]);
  useEffect(() => {
    // Back to a screen that still has the message open (a person's window was over it) leaves it open.
    const pop = (e: PopStateEvent) => { if (!stepped.current || (e.state as { roamMsg?: boolean } | null)?.roamMsg) return; stepped.current = false; setSel(null); setCompose(null); setDraft(""); setErr(""); setBig(false); setFind(""); };
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, []);
  const pick = (x: Msg) => { setSel(x.id); stop(); setOpen({}); setMenu(false); };
  const openFolder = (k: string) => { setList(k); setSel(null); setFolders(false); setSecond(false); setFilter("All messages"); setN(200); stop(); };
  const startNew = (to: Person | null) => { stop(); const ways = to ? waysTo(to).filter((w) => w !== "ai") : []; setCompose({ kind: "new", to, channel: ways[0] ?? "app" }); setSubject(to ? subjectOf(to, OWN_WORDS) : ""); if (to) requestAnimationFrame(() => box.current?.focus()); };
  const startReply = (x: Msg) => { setSel(x.id); stop(); setCompose({ kind: "reply", id: x.id }); };
  const startEdit = (x: Msg) => { setSel(x.id); stop(); setCompose({ kind: "edit", id: x.id }); setDraft(x.body); };
  const run = async (job: () => Promise<string | null>, after?: () => void) => { if (going) return; setGoing(true); setErr(""); const e = await job(); setGoing(false); if (e) setErr(e); else { stop(); after?.(); } };
  const outgoing = (x: Msg, body: string) => ({ p: x.who!, step: x.step, body, by: x.channel as By, wording: body.trim() === x.body.trim() ? x.wording ?? undefined : OWN, ...(x.channel === "email" ? { subject: x.subject ?? subjectOf(x.who!, x.step) } : {}) });
  const sendDraft = (x: Msg) => run(() => send([outgoing(x, x.body)]), () => setSel(null));
  const remove = (x: Msg) => run(() => act(x.who!, "skip", x.step), () => setSel(null));
  const go = () => {
    const text = draft.trim();
    if (!text || !compose) return;
    if (compose.kind === "new") { const c = compose; if (c.to) void run(() => send([{ p: c.to!, step: OWN_WORDS, body: text, by: c.channel, wording: OWN, ...(c.channel === "email" ? { subject: subject.trim() || subjectOf(c.to!, OWN_WORDS) } : {}) }])); }
    else if (msg && compose.kind === "reply" && isMailIn(msg)) void run(() => answerMail(msg.id, text));
    else if (msg && compose.kind === "reply") void run(() => answer(msg.user, msg.trip, text));
    else if (msg) void run(() => send([outgoing(msg, text)]), () => setSel(null));
  };

  // The arrow keys walk the list beside the open message; Escape backs out one step.
  useEffect(() => {
    if (busy || vw === null) return;
    const k = (e: KeyboardEvent) => {
      const typing = /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName);
      if (e.key === "Escape") { if (menu) setMenu(false); else if (folders) setFolders(false); else if (compose) stop(); else if (phone) setSel(null); return; }
      const d = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0, next = rows[rows.findIndex((r) => r.id === msg?.id) + d];
      if (!d || phone || typing || !next) return;
      e.preventDefault(); pick(next);
      requestAnimationFrame(() => document.querySelector(".adm .g-mi.g-sel")?.scrollIntoView({ block: "nearest" }));
    };
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  });
  // The line between the list and the open message drags; where it is left is remembered.
  useEffect(() => {
    const move = (e: PointerEvent) => { if (drag.current && mid.current) setListW(Math.round(e.clientX - mid.current.getBoundingClientRect().left)); };
    const up = () => { if (!drag.current) return; drag.current = false; document.body.style.userSelect = ""; setListW((w) => { const kept = listWidth(w, window.innerWidth, window.innerWidth >= 1250); try { localStorage.setItem(KEEP, String(kept)); } catch { /* private window */ } return kept; }); };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
    return () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
  }, []);
  useEffect(() => { if (!menu) return; const shutMenu = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest(".g-flt")) setMenu(false); }; document.addEventListener("click", shutMenu); return () => document.removeEventListener("click", shutMenu); }, [menu]);

  if (vw === null) return <div className="g-app" />;

  const folderBtn = (k: string) => { const c = countOf(all, k); return <button key={k} type="button" aria-pressed={k === list} className={`${UNDER_SENT.includes(k) ? "g-sub" : ""}${k === "Inbox" && c ? " g-hot" : ""}`} onClick={() => openFolder(k)}>{k}<small>{c ? c.toLocaleString("en-CA") : ""}</small></button>; };
  const search = <label className="g-find"><Ic n="search" /><input type="search" value={q} autoFocus={phone} onChange={(e) => { setQ(e.target.value); setSel(null); setN(200); }} placeholder="Search all messages" aria-label="Search messages" /></label>;
  const tabs = ["All", secondTab(list)].map((t, i) => <button key={t} type="button" aria-pressed={!!i === second} onClick={() => { setSecond(!!i); setSel(null); }}>{t}</button>);
  const fmenu = (
    <div className="g-flt">
      <button type="button" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(!menu)}>{filter === "All messages" ? "Filter" : filter}<Ic n="down" /></button>
      {menu && <div className="g-pop" role="menu">
        {FILTERS.map((v) => <span key={v}>{FILTER_BREAKS.includes(v) && <hr />}<button type="button" role="menuitemradio" aria-checked={v === filter} onClick={() => { setFilter(v); setSel(null); setMenu(false); }}>{v}<i /></button></span>)}
        <hr />
        {["Newest on top", "Oldest on top"].map((v, i) => <button key={v} type="button" role="menuitemradio" aria-checked={!!i === oldest} onClick={() => { setOldest(!!i); setMenu(false); }}>{v}<i /></button>)}
      </div>}
    </div>
  );
  const heads = (
    <div className="g-hd5">{([["person", list === "Inbox" ? "From" : "To"], ["subject", "Subject"], ["by", "Sent by"], ["what", "What happened"], ["date", "Date"]] as [SortBy, string][]).map(([k, l]) =>
      <button key={k} type="button" aria-pressed={by === k} onClick={() => { if (by === k) setOldest(!oldest); else { setBy(k); setOldest(false); } }}>{l}{by === k ? (oldest ? " ↑" : " ↓") : ""}</button>)}</div>
  );

  // Classic Outlook's conversations (1 Jan 2027): in date order, everything with one person is one row; its arrow opens the rest under it.
  const grouped = !phone && by === "date" && list !== "Drafts", told = new Set<string>();
  let last = "";
  const items = rows.slice(0, n).map((x) => {
    if (grouped) { if (told.has(convKey(x))) return null; told.add(convKey(x)); }
    const rest = grouped ? convOf(all, x) : [], wide = !!conv[convKey(x)];
    const g = !cols || by === "date" ? groupOf(x, m.today) : "", head = g && g !== last ? <button type="button" className={`g-grp${shut[g] ? " g-shut" : ""}`} aria-expanded={!shut[g]} onClick={() => setShut({ ...shut, [g]: !shut[g] })}><Ic n="down" />{g}</button> : null;
    last = g;
    if (shut[g]) return head && <div key={x.id}>{head}</div>;
    const chat = isChat(x), o = outcomeOf(x, !!m.tracked), cls = `g-mi${msg === x && !phone && !wide ? " g-sel" : ""}${x.unread ? " g-un" : ""}`, name = <span className="g-nm">{x.name}</span>, time = <time>{whenShort(x, m.today)}</time>, line = chat ? preview(x) : subjectLine(x);
    const sub = (y: Msg) => { const c2 = `g-mi g-kid${y.kind !== "in" ? " g-away" : ""}${msg === y ? " g-sel" : ""}${y.unread ? " g-un" : ""}`, away = y.kind !== "in", nm = <span className="g-nm">{away ? fromOf(y) : y.name}</span>, ln = isChat(y) ? preview(y) : subjectLine(y), tm = <time>{away ? "Sent Items" : whenShort(y, m.today)}</time>;
      return cols ? <button key={y.id} type="button" className={`${c2} g-row`} onClick={() => pick(y)}>{nm}<span className="g-sb">{ln}{!isChat(y) && <i className="g-pv"> {preview(y)}</i>}</span><Tag x={y} /><em className="g-st">{outcomeOf(y, !!m.tracked)}</em>{tm}</button>
        : <button key={y.id} type="button" className={c2} onClick={() => pick(y)}><div className="g-in"><div className="g-l">{nm}<Tag x={y} /></div><div className="g-l"><span className="g-sb">{ln}</span>{tm}</div></div></button>; };
    return (
      <div key={x.id} className="g-cv">{head}
        <div className="g-cvr">{rest.length > 0 && <button type="button" className="g-car" aria-expanded={wide} aria-label={`${wide ? "Hide" : "Show"} the conversation with ${x.name}`} onClick={() => setConv({ ...conv, [convKey(x)]: !wide })}><Ic n="down" /></button>}
        {phone ? <button type="button" className={cls} onClick={() => pick(x)}><Face name={x.name} /><div className="g-in"><div className="g-l">{name}{time}</div><div className="g-l"><span className="g-sb">{line}</span></div><div className="g-l"><span className="g-pv">{x.kind === "in" ? (x.answered ? "Replied" : "Not replied yet") : chat ? "" : preview(x)}</span>{o && x.kind !== "in" && <em className="g-st">{o}</em>}<Tag x={x} /></div></div></button>
          : cols ? <button type="button" className={`${cls} g-row`} onClick={() => pick(x)}>{name}<span className="g-sb">{line}{!chat && <i className="g-pv"> {preview(x)}</i>}</span><Tag x={x} /><em className="g-st">{o}</em>{time}</button>
          : <button type="button" className={cls} onClick={() => pick(x)}><div className="g-in"><div className="g-l">{name}<Tag x={x} /></div><div className="g-l"><span className="g-sb">{line}</span>{time}</div>{(!chat || o) && <div className="g-l"><span className="g-pv">{chat ? "" : preview(x)}</span>{o && <em className="g-st">{o}</em>}</div>}</div></button>}
        </div>{wide && [x, ...rest].map(sub)}
      </div>
    );
  });

  /** The writing box at the top of the reading pane: a reply, a draft being changed, or a new message. */
  const writer = () => {
    const c = compose!, to = c.kind === "new" ? c.to : msg?.who ?? null, email = c.kind === "new" ? c.channel === "email" : c.kind === "edit" && msg?.channel === "email";
    /* A reply goes to whoever wrote, account or not. */ const toName = to?.label ?? (c.kind === "reply" && msg ? msg.name : null);
    const ways = c.kind === "new" && to ? waysTo(to).filter((w) => w !== "ai") : [], found = c.kind === "new" && !to && find.trim().length > 1 ? m.people.filter((p) => `${p.label} ${p.email ?? ""}`.toLowerCase().includes(find.trim().toLowerCase())).slice(0, 6) : [];
    return (
      <div className="g-cmp">
        <div className="g-cb">
          <button type="button" className="g-send" disabled={going || !draft.trim() || !toName || (c.kind === "new" && !ways.length)} onClick={go}><Ic n="send" />Send</button>
          <span className="g-to">To {toName ? <b className="g-chip">{toName}</b> : <input className="g-who" value={find} autoFocus onChange={(e) => setFind(e.target.value)} placeholder="Type a name or an email" aria-label="To" />}</span>
          {c.kind === "new" ? ways.length > 0 && <span className="g-seg">{ways.map((w) => <button key={w} type="button" aria-pressed={c.channel === w} onClick={() => setCompose({ ...c, channel: w })}>{w === "app" ? "In Roam" : "Email"}</button>)}</span> : msg && <Tag x={msg} />}
          <button type="button" className="g-dis" onClick={stop}>Discard</button>
        </div>
        {found.length > 0 && <div className="g-whos">{found.map((p) => <button key={p.id} type="button" onClick={() => startNew(p)}><b>{p.label}</b><small>{p.email}</small></button>)}</div>}
        {c.kind === "new" && to && !ways.length && <p className="g-err">Nothing can reach {to.label} right now.</p>}
        {email && (c.kind === "new" ? <label className="g-sj">Subject<input value={subject} maxLength={200} onChange={(e) => setSubject(e.target.value)} aria-label="Subject" /></label> : <p className="g-sj">Subject <b>{msg ? subjectLine(msg) : ""}</b></p>)}
        <textarea ref={box} value={draft} autoFocus={!!toName} onChange={(e) => setDraft(e.target.value)} aria-label="Message" placeholder={c.kind === "reply" && msg ? `Reply to ${whoShort(msg)}` : "Write your message"} />
        {err && <p className="g-err" role="alert">{err}</p>}
      </div>
    );
  };
  const acts = (x: Msg) => x.kind === "in" ? (canReply(x) ? <button type="button" onClick={() => startReply(x)}><Ic n="reply" />Reply</button> : null)
    : x.kind === "waiting" ? <><button type="button" disabled={going} onClick={() => sendDraft(x)}><Ic n="send" />Send</button><button type="button" onClick={() => startEdit(x)}><Ic n="pen" />Edit</button><button type="button" disabled={going} onClick={() => remove(x)}><Ic n="trash" />Delete</button></>
    : x.who ? <button type="button" onClick={() => startNew(x.who)}><Ic n="mail" />New message</button> : null;
  const card = (x: Msg) => {
    // Grouped (a computer, by date): the rest of THIS conversation, each message open in full, as an Outlook email carries the earlier ones under it. Otherwise everything with the person, folded.
    const note = noteOf(x, !!m.tracked), t = grouped ? convOf(all, x) : threadOf(all, x), who = x.who, about = x.about;
    return (
      <>
        {writing && !(phone && writing === "reply") && writer()}
        <h2>{subjectLine(x)}</h2>
        <div className="g-mh"><Face name={fromOf(x)} big /><div><b>{fromOf(x)}</b><em>To: {x.kind === "in" ? "Roam" : `${x.name}${x.email && x.email !== x.name ? ` <${x.email}>` : ""}`}</em></div><div className="g-rt"><div className="g-bt">{acts(x)}</div><small>{whenFull(x)}</small></div></div>
        {note && <p className={`g-info${note.bad ? " g-bad" : ""}`}><Ic n="info" />{note.text}</p>}
        {err && !compose && <p className="g-err" role="alert">{err}</p>}
        <div className="g-lk"><Tag x={x} />{x.kind !== "in" && <span>{reasonOf(x)}</span>}{who && <button type="button" onClick={() => openPerson(who)}>Open {who.label}</button>}{about && <button type="button" onClick={() => openTrip(about)}>{about.name}</button>}</div>
        <Body x={x} />
        {t.length > 0 && (grouped
          /* As classic Outlook shows an email: the earlier ones sit under it, each behind a rule and its From / Sent / To / Subject lines. */
          ? <div className="g-quote">{t.map((y) => <div key={y.id} className="g-q"><p className="g-qh"><b>From:</b> {fromOf(y)}<br /><b>Sent:</b> {whenFull(y)}<br /><b>To:</b> {y.kind === "in" ? "Roam" : y.name}<br /><b>Subject:</b> {subjectLine(y)}</p><Body x={y} /></div>)}</div>
          : <div className="g-th"><h5>Conversation with {who ? whoShort({ ...x, kind: "in" }) : x.name} · {t.length + 1} messages</h5>
          {t.map((y) => <div key={y.id}><button type="button" className="g-tr" aria-expanded={!!open[y.id]} onClick={() => setOpen({ ...open, [y.id]: !open[y.id] })}><Face name={whoShort(y) === "You" ? "Brennan" : whoShort(y)} /><b>{whoShort(y)}</b><span>{isChat(y) ? preview(y) : `${subjectLine(y)} · ${preview(y)}`}</span><time>{whenShort(y, m.today)}</time></button>{open[y.id] && <div className="g-tb"><Body x={y} /></div>}</div>)}</div>)}
      </>
    );
  };
  const pane = fresh ? <><h2>New message</h2>{writer()}</> : msg ? card(msg) : null;
  const can = (k: Msg["kind"]) => !!msg && !fresh && msg.kind === k;

  return (
    <div className={`g-app${phone ? " g-ph" : ""}`}>
      {!phone && <div className="g-rb">
        <button type="button" className="g-new" onClick={() => startNew(null)}><Ic n="mail" />New message</button><hr />
        <button type="button" disabled={!can("waiting") || going} onClick={() => remove(msg!)}><Ic n="trash" />Delete</button><hr />
        <button type="button" disabled={!can("in") || !canReply(msg!)} onClick={() => startReply(msg!)}><Ic n="reply" />Reply</button>
        <button type="button" disabled={!can("waiting") || going} onClick={() => sendDraft(msg!)}><Ic n="send" />Send</button>
        <button type="button" disabled={!can("waiting")} onClick={() => startEdit(msg!)}><Ic n="pen" />Edit</button>
      </div>}
      {phone && <div className="g-pb">
        <div className="g-r1">{finding ? <>{search}<button type="button" className="g-ic" aria-label="Close search" onClick={() => { setFinding(false); setQ(""); }}><Ic n="x" /></button></>
          : <><button type="button" className="g-fold" aria-haspopup="dialog" onClick={() => setFolders(true)}>{list}<Ic n="down" /></button><button type="button" className="g-ic" aria-label="Search" onClick={() => setFinding(true)}><Ic n="search" /></button></>}</div>
        <div className="g-r2"><div className="g-pill">{tabs}</div>{fmenu}</div>
      </div>}
      <div className="g-main" style={phone ? undefined : { gridTemplateColumns: `200px ${W}px minmax(0,1fr)` }}>
        {!phone && <nav className="g-fp" aria-label="Folders"><h3>admin@planwithroam.com</h3>{MSG_LISTS.map(folderBtn)}</nav>}
        <div className="g-mid" ref={mid}>
          {!phone && <>{search}<div className="g-mbar"><div className="g-tabs">{tabs}</div><div className="g-mr">{fmenu}{!cols && <button type="button" className="g-srt" onClick={() => setOldest(!oldest)}>By date {oldest ? "↑" : "↓"}</button>}</div></div>{cols && heads}</>}
          <div className="g-ml">{rows.length ? items : <p className="g-none">Nothing here.</p>}{rows.length > n && <button type="button" className="g-more" onClick={() => setN(n + 400)}>Show more</button>}</div>
          {!phone && <div className="g-grip" role="separator" aria-orientation="vertical" title="Drag to make the list wider or narrower" onPointerDown={(e) => { drag.current = true; e.preventDefault(); document.body.style.userSelect = "none"; }} />}
        </div>
        {!phone && <div className="g-rp" role="region" aria-label="Message">{pane}</div>}
      </div>
      {phone && !msg && !fresh && <button type="button" className="g-fab" aria-label="New message" onClick={() => startNew(null)}><Ic n="pen" /></button>}
      {phone && (msg || fresh) && <div className={`g-sheet${big && writing === "reply" ? " g-big" : ""}`}>
        <div className="g-sh"><button type="button" aria-label="Back" onClick={() => { setSel(null); stop(); }}><Ic n="back" /></button>
          <div>{msg && !fresh && msg.kind === "waiting" && <><button type="button" aria-label="Edit" onClick={() => startEdit(msg)}><Ic n="pen" /></button><button type="button" aria-label="Delete" disabled={going} onClick={() => remove(msg)}><Ic n="trash" /></button></>}</div></div>
        <div className="g-rp" role="region" aria-label="Message">{pane}</div>
        {msg && writing === "reply" && <div className="g-qbar"><div className="g-qr">
          <div className="g-q1"><Ic n="reply" /><span>To {msg.name}</span><button type="button" className="g-ib" aria-label={big ? "Make smaller" : "Make bigger"} onClick={() => setBig(!big)}><Ic n="expand" /></button><button type="button" className="g-ib g-go" aria-label="Send" disabled={going || !draft.trim()} onClick={go}><Ic n="send" /></button></div>
          <textarea value={draft} autoFocus onChange={(e) => setDraft(e.target.value)} aria-label="Message" placeholder={`Reply to ${whoShort(msg)}`} />
          {err && <p className="g-err" role="alert">{err}</p>}
          <div className="g-q3"><Tag x={msg} /><button type="button" className="g-ib" aria-label="Discard" onClick={stop}><Ic n="trash" /></button></div>
        </div></div>}
        {msg && !compose && <div className="g-rbar">{msg.kind === "in" ? (canReply(msg) ? <button type="button" onClick={() => startReply(msg)}><Ic n="reply" />Reply to {whoShort(msg)}</button> : null)
          : msg.kind === "waiting" ? <button type="button" className="g-send" disabled={going} onClick={() => sendDraft(msg)}><Ic n="send" />Send</button>
          : msg.who ? <button type="button" onClick={() => startNew(msg.who)}><Ic n="pen" />New message to {whoShort({ ...msg, kind: "in" })}</button> : null}</div>}
      </div>}
      {folders && <Over label="Folders" onClose={() => setFolders(false)}><div className="g-fd"><h3>admin@planwithroam.com</h3>{MSG_LISTS.map(folderBtn)}</div></Over>}
    </div>
  );
}
