"use client";

import type { Stopped } from "@/lib/admin/autopilot";
import type { LastRun } from "@/lib/admin/kinds";
import "./admin.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { IGNORED, STAGES, STOPS, TRIP_LISTS, WHO, buildModel, inList, stageOf, tripInList, type Person, type PersonAlert, type Snapshot, type Trip, type Who } from "@/lib/admin/model";
import { choicesFor, pickedOn, tripShows, type TripPicks } from "@/lib/admin/tripFilter";
import { ATTRS, attrChoices, attrsMatch, livesLine, type Picks } from "@/lib/admin/lives";
import { OWN_WORDS, forApp } from "@/lib/admin/note";
import { peopleOrder, swiped } from "@/lib/admin/shown";
import { WARNING } from "@/lib/admin/alerts";
import { periodName, presets, span } from "@/lib/admin/period";
import { Over, Shut, useWide } from "./bits";
import Dashboard from "./Dashboard";
import Money from "./Money";
import { sourceName } from "@/lib/signin/source";
import { AfterMessage, ApproveAll, PeopleList, PersonCard, type Act, type Send } from "./People";
import { SORTS, TripCard, TripList, type Sort } from "./Trips";
import { sharedWith } from "@/lib/admin/shared";
import { ownsSwipe, swipeTo } from "@/lib/admin/swipeNav";
import type { RawActivity } from "@/lib/admin/activity";
import type { ActivityDoor } from "./Activity";
import MessagesPage, { type Answer } from "./Messages";
import { allMessages, countOf } from "@/lib/admin/messages";

import { TABS, readPlace, tabMove, withPlace, type Place, type Tab } from "@/lib/admin/place";
import { atTop, isStale, pulled, stampText } from "@/lib/admin/refresh";

const isStage = (l: string) => (STAGES as readonly string[]).includes(l);
const KEEP = "roam-admin-place";
type Fresh = { snapshot: Snapshot; today: string; waiting: number };

async function post(url: string, body: unknown): Promise<string | null> {
  try {
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (r.ok) return null;
    return ((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? "Couldn't save that. Try again.";
  } catch { return "Couldn't save that. Try again."; }
}

/** Brennan's dashboard for Roam (24 Dec 2026): Dashboard, People, Trips, Messages, Money. Admin only; the page checks. */
export default function AdminApp({ snapshot, today: openedOn, leaveOut, waiting: waitingAtOpen, autopilot = false, stopped = null, last = null, next, demoActivity }: { snapshot: Snapshot; today: string; leaveOut: readonly string[]; waiting: number; autopilot?: boolean; stopped?: Stopped | null; last?: LastRun | null; next?: string; /** The made-up admin's stand-in for what a person did. */ demoActivity?: RawActivity }) {
  // One switch (25 Dec 2026). Shown as he set it at once, and put back if it couldn't be saved.
  const [auto, setAuto] = useState(autopilot), [why, setWhy] = useState(stopped);
  const flip = async () => { const on = !auto; setAuto(on); setWhy(null); if (await post("/api/admin/autopilot", { on })) setAuto(!on); };
  const [snap, setSnapRaw] = useState(snapshot), [today, setToday] = useState(openedOn), [waiting, setWaiting] = useState(waitingAtOpen);
  // Something he changed here: a read that began before it must not put the old answer back.
  const writes = useRef(0), setSnap: typeof setSnapRaw = (v) => { writes.current++; setSnapRaw(v); };
  const m = useMemo(() => buildModel(snap, today, leaveOut), [snap, today, leaveOut]);
  const wide = useWide();
  // Every message, for the Messages page and the number beside its tab: what waits for an answer.
  const msgs = useMemo(() => allMessages(m, snap), [m, snap]), unread = countOf(msgs, "Inbox");
  const [tab, setTab] = useState<Tab>("Dashboard"), [per, setPerRaw] = useState(today.slice(0, 7)), [custom, setCustom] = useState(false), [who, setWho] = useState<Who>("Everyone"), [q, setQ] = useState("");
  const [list, setList] = useState("Everyone"), [some, setSome] = useState<{ name: string; ids: Set<string>; step?: string } | null>(null), [pid, setPid] = useState<string | null>(null);
  const [trips, setTrips] = useState("Upcoming"), [tid, setTid] = useState<string | null>(null), [sort, setSort] = useState<Sort>("Last planned"), [tripPicks, setTripPicks] = useState<TripPicks>({}), [filtering, setFiltering] = useState(false);
  const [picks4, setPicks4] = useState<Picks>({}), [away, setAway] = useState(false), [from, setFrom] = useState("");
  const [shut, setShut] = useState(false), [over, setOver] = useState<{ p?: string; t?: string } | null>(null), top = useRef<HTMLDivElement>(null), root = useRef<HTMLDivElement>(null), touch = useRef<[number, number] | null>(null);
  const setPer = (k: string) => { setPerRaw(k); setCustom(false); };

  // Read again (1 Jan 2027): on coming back to the admin, on a pull down, on a tap on the time. lib/admin/refresh.
  const [readAt, setReadAt] = useState<number | null>(null), [reading, setReading] = useState(false), [said, setSaid] = useState(""), [pull, setPull] = useState<0 | 1 | 2>(0), canPull = useRef(false);
  const readRef = useRef<number | null>(null), busy = useRef(false), demo = !!demoActivity;
  useEffect(() => { readRef.current = Date.now(); setReadAt(readRef.current); }, []);
  useEffect(() => { if (!said) return; const t = setTimeout(() => setSaid(""), 2500); return () => clearTimeout(t); }, [said]);
  const refresh = useCallback(async (asked: boolean) => {
    if (busy.current) return;
    busy.current = true; setReading(true);
    const before = writes.current;
    const got = demo ? await new Promise<"same">((r) => setTimeout(() => r("same"), 500)) : await fetch("/api/admin/snapshot", { cache: "no-store" }).then((r) => (r.ok ? (r.json() as Promise<Fresh>) : null)).catch(() => null);
    busy.current = false; setReading(false);
    if (!got || (got !== "same" && !got.snapshot?.people)) { if (asked) setSaid("Couldn't refresh. Try again."); return; }
    if (before !== writes.current) return;
    if (got !== "same") { setSnapRaw(got.snapshot); setToday(got.today); setWaiting(got.waiting); }
    readRef.current = Date.now(); setReadAt(readRef.current); setSaid(stampText(readRef.current));
  }, [demo]);
  useEffect(() => {
    // Not while he is typing: the page under a half-written message stays as it is.
    const here = () => { if (document.visibilityState === "visible" && isStale(readRef.current, Date.now()) && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName ?? "")) void refresh(false); };
    document.addEventListener("visibilitychange", here); window.addEventListener("focus", here); window.addEventListener("pageshow", here);
    return () => { document.removeEventListener("visibilitychange", here); window.removeEventListener("focus", here); window.removeEventListener("pageshow", here); };
  }, [refresh]);

  // Where he is goes in the browser's history, so Back returns to the last admin screen (lib/admin/place).
  const [back, setBack] = useState(false);
  const how = useRef<"push" | "replace" | "skip">("replace"), under = useRef<Tab | null>(null), depth = useRef(0), kept = useRef("");
  useEffect(() => {
    const mode = how.current; how.current = "replace";
    if (mode === "skip") return;
    const place: Place = { tab, list, trips, some: some ? { name: some.name, ids: Array.from(some.ids), ...(some.step ? { step: some.step } : {}) } : null, over, back, from: under.current, depth: depth.current };
    // What Back just put on screen is in the history already.
    const key = JSON.stringify(place);
    if (mode !== "push" && key === kept.current) return;
    kept.current = key;
    try { const st = withPlace(window.history.state, place); if (mode === "push") window.history.pushState(st, ""); else window.history.replaceState(st, ""); } catch { /* no history: the screen still works */ }
  }, [tab, list, trips, some, over, back]);
  useEffect(() => {
    const pop = (e: PopStateEvent) => {
      const p = readPlace(e.state);
      if (!p) return;
      kept.current = JSON.stringify(p); under.current = p.from; depth.current = p.depth;
      setTab((was) => { if (was !== p.tab) window.scrollTo(0, 0); return p.tab; });
      setList(p.list); setTrips(p.trips); setSome(p.some ? { ...p.some, ids: new Set(p.some.ids) } : null); setOver(p.over); setBack(p.back);
    };
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, []);

  // Opening a trip leaves this page; coming back lands on the same list.
  useEffect(() => {
    try {
      const k = JSON.parse(sessionStorage.getItem(KEEP) ?? "null") as { tab?: Tab; list?: string; trips?: string; pid?: string; tid?: string } | null;
      if (!k) return;
      // The Dashboard stays underneath, so Back from here goes there before it leaves the admin.
      if (k.tab && TABS.includes(k.tab) && k.tab !== "Dashboard" && !readPlace(window.history.state)?.from) { how.current = "push"; under.current = "Dashboard"; }
      if (k.tab && TABS.includes(k.tab)) setTab(k.tab);
      if (k.list && k.list !== "Reached") setList(k.list);
      if (k.trips && (TRIP_LISTS as readonly string[]).includes(k.trips)) setTrips(k.trips);
      setPid(k.pid ?? null); setTid(k.tid ?? null);
    } catch { /* starts on the dashboard */ }
  }, []);
  useEffect(() => { try { sessionStorage.setItem(KEEP, JSON.stringify({ tab, list, trips, pid, tid })); } catch { /* private window */ } }, [tab, list, trips, pid, tid]);

  const go = (t: Tab) => {
    const move = tabMove(tab, under.current, t);
    // The tab underneath: the screen changes now, and the history steps back to match.
    if (move === "back") { how.current = "skip"; under.current = null; depth.current = 0; try { window.history.back(); } catch { /* no history */ } }
    else if (move === "push") { how.current = "push"; under.current = tab; depth.current = 0; }
    setBack(false); setTab(t); setQ(""); setShut(false); setSome(null); if (list === "Reached") setList("Everyone"); setOver(null);
  };
  const lower = q.trim().toLowerCase();

  const people = useMemo(() => m.people.filter((p) => (!away || p.now) && (!from || p.source === from) && attrsMatch(p.lives, picks4) && (!lower || `${p.label} ${p.email ?? ""} ${p.lives?.address ?? ""} ${livesLine(p.lives)} ${p.trips.map((t) => t.name).join(" ")}`.toLowerCase().includes(lower))), [m, lower, away, from, picks4]);
  // Only what someone has filled in can be picked.
  const attrs = useMemo(() => ATTRS.map((a) => ({ a, of: attrChoices(m.people.map((p) => p.lives), a) })).filter((x) => x.of.length), [m]), anyAway = useMemo(() => m.people.some((p) => p.now), [m]);
  const sources = useMemo(() => Array.from(new Set(m.people.map((p) => p.source).filter((v): v is string => !!v))).sort((a, b) => sourceName(a).localeCompare(sourceName(b))), [m]);
  const inPeople = useCallback((p: Person, l: string) => (l === "Reached" ? !!some?.ids.has(p.id) : l === "Everyone" && lower ? true : isStage(l) ? !p.ignored && stageOf(p) === l : inList(p, l, today)), [some, today, lower]);
  /** The step a list is about: a Dashboard row's list is still that step's order, messages and results. */
  const step = list === "Reached" ? some?.step ?? list : list;
  const peopleRows = useMemo(() => people.filter((p) => inPeople(p, list)).sort(peopleOrder(step)), [people, inPeople, list, step]);
  // The buttons are the stages, everyone counted once: the same word each person's row says (28 Dec 2026).
  const peopleLists = [...STAGES.filter((k) => k === list || m.people.some((p) => !p.ignored && stageOf(p) === k)), ...(list === "Suspicious" || m.people.some((p) => p.why === "Suspicious") ? ["Suspicious"] : []), ...(list === WARNING || m.people.some((p) => p.alerts.length) ? [WARNING] : []), ...(some ? ["Reached"] : []), ...(list === IGNORED || m.people.some((p) => p.ignored) ? [IGNORED] : []), "Everyone"];

  const base = useMemo(() => m.trips.filter((t) => (!lower || `${t.name} ${t.who.label} ${t.place ?? ""}`.toLowerCase().includes(lower))), [m, lower]);
  const tripRows = useMemo(() => base.filter((t) => tripShows(t, trips, tripPicks, today)).sort((a, b) => SORTS[sort](a, b) || a.id.localeCompare(b.id)), [base, trips, tripPicks, today, sort]);
  const tripLists = TRIP_LISTS.filter((k) => k === trips || k === "All" || base.some((t) => tripInList(t, k, today)));

  const person = tab === "People" ? peopleRows.find((p) => p.id === pid) ?? (wide ? peopleRows[0] : null) ?? null : null;
  const trip = tab === "Trips" ? tripRows.find((t) => t.id === tid) ?? (wide ? tripRows[0] : null) ?? null : null;

  const act: Act = async (p, action, value) => {
    const err = await post("/api/admin/person", { id: p.id, action, value });
    if (err) return err;
    const now = new Date().toISOString();
    const set = { note: { note: value?.trim() || null }, flag: { flag: "flagged" as const }, clear: { flag: "cleared" as const }, skip: { skipped: value ?? null, skippedAt: now }, unskip: { skipped: null, skippedAt: null }, block: { blocked: now, ai: false }, unblock: { blocked: null }, ignore: { ignored: now, ignoreReason: value?.trim() || null }, unignore: { ignored: null, ignoreReason: null } }[action];
    setSnap((s) => ({ ...s, people: s.people.map((x) => (x.id === p.id ? { ...x, ...set } : x)) }));
    return null;
  };
  const send: Send = async (list) => {
    const messages = list.map((x) => ({ id: crypto.randomUUID(), userId: x.p.id, tripId: x.alert ? x.alert.trip : x.step === OWN_WORDS ? null : x.p.main?.id ?? null, step: x.step, body: x.body, wording: x.wording, ...(x.alert ? { alertId: x.alert.id } : {}) }));
    const by = list[0]?.by ?? "app";
    const err = by === "email" ? await post("/api/admin/email", { ...messages[0], subject: list[0].subject }) : await post("/api/admin/message", { messages, by });
    if (!err) setSnap((s) => ({ ...s, alerts: s.alerts?.filter((a) => !list.some((x) => x.alert?.id === a.id)), messages: [...messages.map((x) => ({ id: x.id, user: x.userId, trip: x.tripId, step: x.step, channel: by, subject: by === "email" ? list[0].subject ?? null : null, at: new Date().toISOString(), body: by === "app" ? forApp(x.body).body : x.body.trim(), status: "sent", on: today, read: false, wording: x.wording })), ...s.messages] }));
    return err;
  };
  const answer: Answer = async (userId, tripId, body) => {
    const id = crypto.randomUUID(), err = await post("/api/help/reply", { id, userId, tripId, body });
    if (!err) setSnap((s) => ({ ...s, help: [...(s.help ?? []), { id, user: userId, trip: tripId, admin: true, body: body.trim(), at: new Date().toISOString(), read: false }] }));
    return err;
  };
  // A reply to an email in the admin@ mailbox goes out from the mailbox itself; here it just reads as answered.
  const answerMail = async (id: string, body: string) => {
    const err = await post("/api/admin/mail-reply", { id, body });
    if (!err) setSnap((s) => ({ ...s, mail: s.mail?.map((x) => (x.id === id ? { ...x, answered: new Date().toISOString() } : x)) }));
    return err;
  };
  // What a person did lately is read when their window opens, never with the whole admin.
  const activity = useMemo<ActivityDoor>(() => {
    const read = <T,>(q: string): Promise<T | null> => fetch(`/api/admin/activity?${q}`).then((r) => (r.ok ? (r.json() as Promise<T>) : null)).catch(() => null);
    if (demoActivity) return {
      days: async () => demoActivity,
      items: async () => [{ what: "Added", name: "Colosseum", note: "" }, { what: "Added", name: "Trattoria Da Enzo", note: "" }, { what: "Moved", name: "Vatican Museums", note: "9:00 am → 1:00 pm" }, { what: "Removed", name: "Hard Rock Cafe", note: "" }],
      tripDays: async () => ({ ...demoActivity, changes: demoActivity.changes.filter((c) => c.trip === "it").map((c, i) => ({ ...c, who: c.source === "mcp" || i % 5 ? "a" : "b" })), people: { a: "Ana", b: "Noah" }, made: demoActivity.made, uploads: demoActivity.uploads.filter((u) => u.trip === "it"), shares: [{ trip: "it", at: demoActivity.shares[0]?.at ?? "" }, { trip: "it", at: demoActivity.shares[0]?.at ?? "" }].filter((x) => x.at), buys: [], opens: [], joined: null, visits: [] }),
      errors: async () => [{ at: "2026-12-23T21:14:00Z", message: "ChunkLoadError: Loading chunk 4821 failed.", screen: "/trips/…/map" }, { at: "2026-12-20T15:02:00Z", message: "TypeError: Cannot read properties of undefined (reading 'lat')", screen: "/trips/…/days/…" }],
    };
    return {
      days: (id) => read<RawActivity>(`user=${id}`),
      items: (id, o) => read<{ items: { what: string; name: string; note: string }[] }>(`user=${id}&trip=${o.trip}&from=${encodeURIComponent(o.from)}&to=${encodeURIComponent(o.to)}${o.ai ? "&ai=1" : ""}`).then((x) => x?.items ?? null),
      tripDays: (id) => read<RawActivity>(`about=${id}`),
      errors: (id) => read<{ errors: { at: string; message: string; screen: string }[] }>(`user=${id}&errors=1`).then((x) => x?.errors ?? null),
    };
  }, [demoActivity]);
  const skipAlert = async (a: PersonAlert) => {
    const err = await post("/api/admin/alert", { id: a.id });
    if (!err) setSnap((s) => ({ ...s, alerts: s.alerts?.filter((x) => x.id !== a.id) }));
    return err;
  };
  const saveCost = async (month: string, what: string, amount: number) => {
    const err = await post("/api/admin/cost", { month, what, amount });
    if (!err) setSnap((s) => ({ ...s, costs: [...s.costs.filter((c) => c.month.slice(0, 7) !== month || c.what !== what), ...(amount ? [{ month: `${month}-01`, what, amount, currency: "cad" }] : [])] }));
    return err;
  };

  // From a trip to its person and back, or from a graph to a person: a box over whatever is open.
  const openPerson = (p: Person) => { how.current = "push"; depth.current++; setOver({ p: p.id }); };
  const openTrip = (t: Trip) => { how.current = "push"; depth.current++; setOver({ t: t.id }); };
  const openList = (name: string, ps: Person[]) => {
    setQ(""); setPid(null); setShut(false); setPicks4({}); setAway(false); setFrom(""); setTab("People");
    if (!back) { how.current = "push"; under.current = tab; depth.current = 0; setBack(true); }
    // A Dashboard row is the stuck people at a step, fewer than everyone at that stage: its own list, still that step's messages.
    const stop = (STOPS as readonly string[]).includes(name);
    setSome({ name: stop ? `Stuck at ${name}` : name, ids: new Set(ps.map((p) => p.id)), step: stop ? name : undefined }); setList("Reached");
    window.scrollTo(0, 0);
  };
  const setPeopleList = (k: string) => { setList(k); setPid(null); setShut(false); if (k !== "Reached") setSome(null); };
  const search = (v: string) => { setQ(v); if (v) { if (tab === "People") { setList("Everyone"); setSome(null); } if (tab === "Trips") setTrips("All"); } };

  // The arrow keys walk the list beside the open panel.
  useEffect(() => {
    if (!wide || over || filtering || (tab !== "People" && tab !== "Trips")) return;
    const k = (e: KeyboardEvent) => {
      if (/TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName)) return;
      if (e.key === "Escape") { setShut(true); return; }
      const d = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
      if (!d) return;
      e.preventDefault();
      const rows: { id: string }[] = tab === "People" ? peopleRows : tripRows, at = rows.findIndex((r) => r.id === (tab === "People" ? person?.id : trip?.id)), n = rows[at + d];
      if (!n) return;
      if (tab === "People") setPid(n.id); else setTid(n.id);
      setShut(false);
      requestAnimationFrame(() => document.querySelector(".adm tr.sel")?.scrollIntoView({ block: "nearest" }));
    };
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [wide, over, filtering, tab, peopleRows, tripRows, person, trip]);
  useEffect(() => { const b = top.current?.querySelector<HTMLElement>("[aria-pressed=true]"), t = top.current; if (b && t) t.scrollLeft = b.offsetLeft - (t.clientWidth - b.offsetWidth) / 2; }, [tab, list, trips]);

  const pre = presets(today, m.first), named = Object.keys(pre).find((k) => pre[k] === per), shownPer = custom ? "Choose dates" : named ?? periodName(per);
  const picks = (
    <div className="pk2">
      <select className="pick" aria-label="Dates" value={shownPer} onChange={(e) => {
        const v = e.target.value;
        if (v === "Choose dates") { const [a, b] = span(per); setPerRaw(`${a}..${b > today ? today : b}`); setCustom(true); } else if (pre[v]) setPer(pre[v]);
      }}>{Array.from(new Set([...Object.keys(pre), shownPer, "Choose dates"])).map((k) => <option key={k}>{k}</option>)}</select>
      <select className="pick" aria-label="People" value={who} onChange={(e) => setWho(e.target.value as Who)}>{WHO.map((k) => <option key={k}>{k}</option>)}</select>
      {custom && <div className="dts">{([0, 1] as const).map((i) => <span key={i}>{i === 1 && <span>to</span>}<input className="pick" type="date" aria-label={i ? "To" : "From"} value={span(per)[i]} max={today} onChange={(e) => {
        const v = e.target.value > today ? today : e.target.value;
        if (!/^20\d\d-/.test(v)) return;
        const pair = span(per).slice(); pair[i] = v; pair.sort(); setPerRaw(pair.join(".."));
      }} /></span>)}</div>}
    </div>
  );

  const lists = tab === "People"
    ? peopleLists.map((k) => ({ k, label: k === "Reached" ? some!.name : k, n: people.filter((p) => inPeople(p, k)).length, on: k === list, go: () => setPeopleList(k), stop: isStage(k) }))
    : tripLists.map((k) => ({ k, label: k, n: base.filter((t) => tripShows(t, k, tripPicks, today)).length, on: k === trips, go: () => { setTrips(k); setTid(null); setShut(false); }, stop: false }));
  // A swipe on a phone: along the row of lists, then on to the next tab (lib/admin/swipeNav).
  const swipe = (by: 1 | -1) => {
    if (over) return;
    const to = swipeTo(by, tab, TABS, tab === "People" || tab === "Trips" ? lists : []);
    if (!to) return;
    if ("tab" in to) go(to.tab as Tab); else lists.find((l) => l.k === to.list)?.go();
    window.scrollTo(0, 0);
  };
  const button = (l: (typeof lists)[number]) => <button key={l.k} type="button" aria-pressed={l.on} onClick={l.go}>{l.label}<small>{l.n.toLocaleString("en-CA")}</small></button>;
  const picked = tab === "People" ? Object.values(picks4).filter(Boolean).length + (away ? 1 : 0) + (from ? 1 : 0) : pickedOn(trips, tripPicks), canFilter = tab === "Trips" || attrs.length > 0 || anyAway || sources.length > 0;
  const overP = over?.p ? m.byId.get(over.p) : null, overT = over?.t ? m.trips.find((t) => t.id === over.t) : null;
  // Closing the window closes every window opened over it, and steps the history back past them all.
  const closeOver = useCallback(() => { const n = depth.current; how.current = "skip"; depth.current = 0; setOver(null); if (n > 0) { try { window.history.go(-n); } catch { /* no history */ } } }, []);
  const stamp = reading ? "Refreshing…" : readAt !== null ? stampText(readAt) : "";

  return (
    <div className="adm" ref={root}
      onTouchStart={wide ? undefined : (e) => { touch.current = ownsSwipe(e.target as Element, root.current) ? null : [e.touches[0].clientX, e.touches[0].clientY]; canPull.current = !!touch.current && atTop(e.target as Element, root.current, window.scrollY); }}
      onTouchMove={wide ? undefined : (e) => { const a = touch.current; if (!a || !canPull.current) return; const dx = e.touches[0].clientX - a[0], dy = e.touches[0].clientY - a[1]; setPull(pulled(dx, dy) ? 2 : dy > 24 && Math.abs(dx) < dy / 2 ? 1 : 0); }}
      onTouchEnd={wide ? undefined : (e) => { const a = touch.current, t = e.changedTouches[0]; touch.current = null; setPull(0); if (a && canPull.current && pulled(t.clientX - a[0], t.clientY - a[1])) { void refresh(true); return; } const by = a ? swiped(t.clientX - a[0], t.clientY - a[1]) : 0; if (by) swipe(by); }}>
      <header><a href="/trips" className="lo">Roam</a><nav aria-label="Admin">{TABS.map((t) => <button key={t} type="button" aria-pressed={tab === t} onClick={() => go(t)}>{t}{t === "Messages" && unread > 0 && <b className="g-ct">{unread}</b>}</button>)}</nav>{stamp && <button type="button" className="up" title="Refresh" onClick={() => void refresh(true)}>{stamp}<span aria-hidden="true"> ↻</span></button>}<a className={`fb${waiting ? " on" : ""}`} href="/admin/feedback">Feedback{waiting ? ` · ${waiting}` : ""}</a></header>
      {(pull > 0 || reading || said) && <div className={`rf${!pull && !reading && said.startsWith("Couldn") ? " err" : ""}`} role="status">{reading ? "Refreshing…" : pull === 2 ? "Let go to refresh" : pull === 1 ? "Pull down to refresh" : said}</div>}
      {tab === "Dashboard" ? <Dashboard m={m} per={per} who={who} setPer={setPer} picks={picks} openList={openList} openPerson={openPerson} autopilot={auto} flip={flip} stopped={why} ran={last} next={next} />
        : tab === "Messages" ? <MessagesPage m={m} all={msgs} busy={!!over} openPerson={openPerson} openTrip={openTrip} send={send} act={act} answer={answer} answerMail={answerMail} />
        : tab === "Money" ? <Money m={m} per={per} who={who} setPer={setPer} picks={picks} openPerson={openPerson} saveCost={saveCost} />
        : (
          <main className={shut || !(person || trip) ? "shut" : ""}>
            <nav className="rail" aria-label={tab}>{lists.some((l) => l.stop) && <h3>Stage</h3>}{lists.filter((l) => l.stop).map(button)}{lists.some((l) => l.stop) && <h3 />}{lists.filter((l) => !l.stop).map(button)}</nav>
            <div className="mid">
              <div className="top">{back && tab === "People" && <button type="button" className="bk" aria-label="Back to Dashboard" onClick={() => window.history.back()}>‹</button>}<label><input type="search" value={q} onChange={(e) => search(e.target.value)} placeholder={tab === "People" ? "Search people" : "Search people or trips"} aria-label={tab === "People" ? "Search people" : "Search people or trips"} /></label>{canFilter && <button type="button" className={`fbtn${picked ? " on" : ""}`} onClick={() => setFiltering(true)}>Filter{picked ? ` · ${picked}` : ""}</button>}</div>
              <div className="tabs" ref={top}>{lists.map(button)}</div>
              {tab === "People" && <ApproveAll key={`approve ${step}`} rows={peopleRows} list={step} today={today} send={send} pick={(p) => { if (wide) { setPid(p.id); setShut(false); } else openPerson(p); }} />}
              {tab === "People" && <AfterMessage key={`after ${step}`} m={m} step={step} />}
              {wide !== null && (tab === "People"
                ? <PeopleList key={list + lower} hideStage={isStage(list)} m={m} rows={peopleRows} sel={shut ? null : person} wide={wide} pick={(p) => { if (wide) { setPid(p.id); setShut(false); } else openPerson(p); }} />
                : <TripList key={trips + lower} m={m} rows={tripRows} sel={shut ? null : trip} wide={wide} pick={(t) => { if (wide) { setTid(t.id); setShut(false); } else openTrip(t); }} sort={sort} setSort={setSort} />)}
            </div>
            {wide && !shut && (person || trip) && <aside className="pane" key={person?.id ?? trip?.id}><Shut onClick={() => setShut(true)} />{person ? <PersonCard key={person.why} m={m} p={person} act={act} send={send} skipAlert={skipAlert} openTrip={openTrip} activity={activity} /> : trip && <TripCard m={m} t={trip} openPerson={openPerson} shared={sharedWith(trip.id, m, snap)} activity={activity} />}</aside>}
          </main>
        )}
      {filtering && tab === "People" && <Over label="Filter" onClose={() => setFiltering(false)}>
        <h2>Filter</h2>
        {attrs.map(({ a, of }) => <label key={a} className="fl">{a}<select className="pick" value={picks4[a] ?? ""} onChange={(e) => setPicks4((x) => ({ ...x, [a]: e.target.value }))}><option value="">Any</option>{of.map((v) => <option key={v}>{v}</option>)}</select></label>)}
        {sources.length > 0 && <label className="fl">Source<select className="pick" value={from} onChange={(e) => setFrom(e.target.value)}><option value="">Any</option>{sources.map((v) => <option key={v} value={v}>{sourceName(v)}</option>)}</select></label>}
        {anyAway && <div className="pills"><button type="button" aria-pressed={away} onClick={() => setAway(!away)}>On a trip now</button></div>}
        <button type="button" className="go" onClick={() => setFiltering(false)}>Show {peopleRows.length.toLocaleString("en-CA")} {peopleRows.length === 1 ? "person" : "people"}</button>
        {picked > 0 && <button type="button" className="sec" onClick={() => { setPicks4({}); setAway(false); setFrom(""); }}>Clear</button>}
      </Over>}
      {filtering && tab === "Trips" && <Over label="Filter" onClose={() => setFiltering(false)}>
        <h2>Filter</h2>
        {choicesFor(m.trips, trips, tripPicks, today).map(({ a, of }) => <label key={a} className="fl">{a}<select className="pick" value={tripPicks[a] ?? ""} onChange={(e) => setTripPicks((x) => ({ ...x, [a]: e.target.value }))}><option value="">Any</option>{of.map((v) => <option key={v}>{v}</option>)}</select></label>)}
        <label className="fl">Sort by<select className="pick" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>{Object.keys(SORTS).map((k) => <option key={k}>{k}</option>)}</select></label>
        <button type="button" className="go" onClick={() => setFiltering(false)}>Show {tripRows.length.toLocaleString("en-CA")} {tripRows.length === 1 ? "trip" : "trips"}</button>
        {picked > 0 && <button type="button" className="sec" onClick={() => setTripPicks({})}>Clear</button>}
      </Over>}
      {overP && <Over label={overP.label} onClose={closeOver}><PersonCard key={overP.id + overP.why} m={m} p={overP} act={act} send={send} skipAlert={skipAlert} openTrip={openTrip} activity={activity} /></Over>}
      {overT && <Over label={overT.name} onClose={closeOver}><TripCard m={m} t={overT} openPerson={openPerson} shared={sharedWith(overT.id, m, snap)} activity={activity} /></Over>}
    </div>
  );
}
