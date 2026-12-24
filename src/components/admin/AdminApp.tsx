"use client";

import "./admin.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { STOPS, TRIP_LISTS, WHO, buildModel, inList, tripInList, type Person, type Snapshot, type Trip, type Who } from "@/lib/admin/model";
import { ATTRS, attrChoices, attrsMatch, livesLine, type Picks } from "@/lib/admin/lives";
import { OWN_WORDS, forApp } from "@/lib/admin/note";
import { periodName, presets, span } from "@/lib/admin/period";
import { Over, Shut, useWide } from "./bits";
import Dashboard from "./Dashboard";
import Money from "./Money";
import { ApproveAll, PeopleList, PersonCard, type Act, type Send } from "./People";
import { SORTS, TripCard, TripList, type Sort } from "./Trips";

const TABS = ["Dashboard", "People", "Trips", "Money"] as const;
type Tab = (typeof TABS)[number];
const KEEP = "roam-admin-place";

async function post(url: string, body: unknown): Promise<string | null> {
  try {
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (r.ok) return null;
    return ((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? "Couldn't save that. Try again.";
  } catch { return "Couldn't save that. Try again."; }
}

/** Brennan's dashboard for Roam (24 Dec 2026): Dashboard, People, Trips, Money. Admin only; the page checks. */
export default function AdminApp({ snapshot, today, leaveOut, waiting }: { snapshot: Snapshot; today: string; leaveOut: readonly string[]; waiting: number }) {
  const [snap, setSnap] = useState(snapshot), m = useMemo(() => buildModel(snap, today, leaveOut), [snap, today, leaveOut]);
  const wide = useWide();
  const [tab, setTab] = useState<Tab>("Dashboard"), [per, setPerRaw] = useState(today.slice(0, 7)), [custom, setCustom] = useState(false), [who, setWho] = useState<Who>("Everyone"), [q, setQ] = useState("");
  const [list, setList] = useState("Everyone"), [some, setSome] = useState<{ name: string; ids: Set<string> } | null>(null), [pid, setPid] = useState<string | null>(null);
  const [trips, setTrips] = useState("Upcoming"), [tid, setTid] = useState<string | null>(null), [sort, setSort] = useState<Sort>("Last planned"), [countries, setCountries] = useState<string[]>([]), [level, setLevel] = useState<string | null>(null), [filtering, setFiltering] = useState(false);
  const [picks4, setPicks4] = useState<Picks>({}), [away, setAway] = useState(false);
  const [shut, setShut] = useState(false), [over, setOver] = useState<{ p?: string; t?: string } | null>(null), top = useRef<HTMLDivElement>(null);
  const setPer = (k: string) => { setPerRaw(k); setCustom(false); };

  // Opening a trip leaves this page; coming back lands on the same list.
  useEffect(() => {
    try {
      const k = JSON.parse(sessionStorage.getItem(KEEP) ?? "null") as { tab?: Tab; list?: string; trips?: string; pid?: string; tid?: string } | null;
      if (!k) return;
      if (k.tab && TABS.includes(k.tab)) setTab(k.tab);
      if (k.list && k.list !== "Reached") setList(k.list);
      if (k.trips && (TRIP_LISTS as readonly string[]).includes(k.trips)) setTrips(k.trips);
      setPid(k.pid ?? null); setTid(k.tid ?? null);
    } catch { /* starts on the dashboard */ }
  }, []);
  useEffect(() => { try { sessionStorage.setItem(KEEP, JSON.stringify({ tab, list, trips, pid, tid })); } catch { /* private window */ } }, [tab, list, trips, pid, tid]);

  const go = (t: Tab) => { setTab(t); setQ(""); setShut(false); setSome(null); if (list === "Reached") setList("Everyone"); setOver(null); };
  const lower = q.trim().toLowerCase();

  const people = useMemo(() => m.people.filter((p) => (!away || p.now) && attrsMatch(p.lives, picks4) && (!lower || `${p.label} ${p.email ?? ""} ${p.lives?.address ?? ""} ${livesLine(p.lives)} ${p.trips.map((t) => t.name).join(" ")}`.toLowerCase().includes(lower))), [m, lower, away, picks4]);
  // Only what someone has filled in can be picked.
  const attrs = useMemo(() => ATTRS.map((a) => ({ a, of: attrChoices(m.people.map((p) => p.lives), a) })).filter((x) => x.of.length), [m]), anyAway = useMemo(() => m.people.some((p) => p.now), [m]);
  const inPeople = useCallback((p: Person, l: string) => (l === "Reached" ? !!some?.ids.has(p.id) : inList(p, l, today)), [some, today]);
  const peopleRows = useMemo(() => people.filter((p) => inPeople(p, list)).sort((a, b) => (list === "Plan" ? (a.main?.start ?? "9999").localeCompare(b.main?.start ?? "9999") : list === "Everyone" ? b.joined.localeCompare(a.joined) : (b.last ?? "").localeCompare(a.last ?? "")) || a.label.localeCompare(b.label)), [people, inPeople, list]);
  const peopleLists = [...STOPS.filter((k) => k === list || m.people.some((p) => p.why === k)), ...(list === "Suspicious" || m.people.some((p) => p.why === "Suspicious") ? ["Suspicious"] : []), ...(some ? ["Reached"] : []), "Everyone"];

  const base = useMemo(() => m.trips.filter((t) => (!lower || `${t.name} ${t.who.label} ${t.place ?? ""}`.toLowerCase().includes(lower)) && (!countries.length || countries.includes(t.country)) && (!level || level === (!t.filled ? "None" : t.empty ? "Some" : "All"))), [m, lower, countries, level]);
  const tripRows = useMemo(() => base.filter((t) => tripInList(t, trips, today)).sort((a, b) => SORTS[sort](a, b) || a.id.localeCompare(b.id)), [base, trips, today, sort]);
  const tripLists = TRIP_LISTS.filter((k) => k === trips || k === "All" || base.some((t) => tripInList(t, k, today)));

  const person = tab === "People" ? peopleRows.find((p) => p.id === pid) ?? (wide ? peopleRows[0] : null) ?? null : null;
  const trip = tab === "Trips" ? tripRows.find((t) => t.id === tid) ?? (wide ? tripRows[0] : null) ?? null : null;

  const act: Act = async (p, action, value) => {
    const err = await post("/api/admin/person", { id: p.id, action, value });
    if (err) return err;
    const now = new Date().toISOString();
    const set = { note: { note: value?.trim() || null }, flag: { flag: "flagged" as const }, clear: { flag: "cleared" as const }, skip: { skipped: value ?? null, skippedAt: now }, unskip: { skipped: null, skippedAt: null }, block: { blocked: now, ai: false }, unblock: { blocked: null } }[action];
    setSnap((s) => ({ ...s, people: s.people.map((x) => (x.id === p.id ? { ...x, ...set } : x)) }));
    return null;
  };
  const send: Send = async (list) => {
    const messages = list.map((x) => ({ id: crypto.randomUUID(), userId: x.p.id, tripId: x.step === OWN_WORDS ? null : x.p.main?.id ?? null, step: x.step, body: x.body }));
    const subject = list[0]?.subject;
    const err = subject != null ? await post("/api/admin/email", { ...messages[0], subject }) : await post("/api/admin/message", { messages });
    if (!err) setSnap((s) => ({ ...s, messages: [...messages.map((x) => ({ id: x.id, user: x.userId, trip: x.tripId, step: x.step, channel: subject != null ? "email" : "app", body: subject != null ? x.body.trim() : forApp(x.body).body, status: "sent", on: today, read: false })), ...s.messages] }));
    return err;
  };
  const saveCost = async (month: string, what: string, amount: number) => {
    const err = await post("/api/admin/cost", { month, what, amount });
    if (!err) setSnap((s) => ({ ...s, costs: [...s.costs.filter((c) => c.month.slice(0, 7) !== month || c.what !== what), ...(amount ? [{ month: `${month}-01`, what, amount, currency: "cad" }] : [])] }));
    return err;
  };

  // From a trip to its person and back, or from a graph to a person: a box over whatever is open.
  const openPerson = (p: Person) => setOver({ p: p.id });
  const openTrip = (t: Trip) => setOver({ t: t.id });
  const openList = (name: string, ps: Person[]) => {
    setQ(""); setPid(null); setShut(false); setPicks4({}); setAway(false); setTab("People");
    if ((STOPS as readonly string[]).includes(name)) { setSome(null); setList(name); } else { setSome({ name, ids: new Set(ps.map((p) => p.id)) }); setList("Reached"); }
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
    ? peopleLists.map((k) => ({ k, label: k === "Reached" ? some!.name : k, n: people.filter((p) => inPeople(p, k)).length, on: k === list, go: () => setPeopleList(k), stop: (STOPS as readonly string[]).includes(k) }))
    : tripLists.map((k) => ({ k, label: k, n: base.filter((t) => tripInList(t, k, today)).length, on: k === trips, go: () => { setTrips(k); setTid(null); setShut(false); }, stop: false }));
  const button = (l: (typeof lists)[number]) => <button key={l.k} type="button" aria-pressed={l.on} onClick={l.go}>{l.label}<small>{l.n.toLocaleString("en-CA")}</small></button>;
  const picked = tab === "People" ? Object.values(picks4).filter(Boolean).length + (away ? 1 : 0) : countries.length + (level ? 1 : 0), canFilter = tab === "Trips" || attrs.length > 0 || anyAway, allCountries = Array.from(new Set(m.trips.map((t) => t.country).filter(Boolean))).sort();
  const overP = over?.p ? m.byId.get(over.p) : null, overT = over?.t ? m.trips.find((t) => t.id === over.t) : null;
  const closeOver = useCallback(() => setOver(null), []);

  return (
    <div className="adm">
      <header><a href="/trips" className="lo">Roam</a><nav aria-label="Admin">{TABS.map((t) => <button key={t} type="button" aria-pressed={tab === t} onClick={() => go(t)}>{t}</button>)}</nav><a className={`fb${waiting ? " on" : ""}`} href="/admin/feedback">Feedback{waiting ? ` · ${waiting}` : ""}</a></header>
      {tab === "Dashboard" ? <Dashboard m={m} per={per} who={who} setPer={setPer} picks={picks} openList={openList} openPerson={openPerson} />
        : tab === "Money" ? <Money m={m} per={per} who={who} setPer={setPer} picks={picks} openPerson={openPerson} saveCost={saveCost} />
        : (
          <main className={shut || !(person || trip) ? "shut" : ""}>
            <nav className="rail" aria-label={tab}>{lists.some((l) => l.stop) && <h3>Stuck at</h3>}{lists.filter((l) => l.stop).map(button)}{lists.some((l) => l.stop) && <h3 />}{lists.filter((l) => !l.stop).map(button)}</nav>
            <div className="mid">
              <div className="top"><label><input type="search" value={q} onChange={(e) => search(e.target.value)} placeholder={tab === "People" ? "Search people" : "Search people or trips"} aria-label={tab === "People" ? "Search people" : "Search people or trips"} /></label>{canFilter && <button type="button" className={`fbtn${picked ? " on" : ""}`} onClick={() => setFiltering(true)}>Filter{picked ? ` · ${picked}` : ""}</button>}</div>
              <div className="tabs" ref={top}>{lists.map(button)}</div>
              {tab === "People" && <ApproveAll key={`approve ${list}`} rows={peopleRows} list={list} today={today} send={send} />}
              {wide !== null && (tab === "People"
                ? <PeopleList key={list + lower} m={m} rows={peopleRows} sel={shut ? null : person} wide={wide} pick={(p) => { if (wide) { setPid(p.id); setShut(false); } else openPerson(p); }} />
                : <TripList key={trips + lower} m={m} rows={tripRows} sel={shut ? null : trip} wide={wide} pick={(t) => { if (wide) { setTid(t.id); setShut(false); } else openTrip(t); }} sort={sort} setSort={setSort} />)}
            </div>
            {wide && !shut && (person || trip) && <aside className="pane" key={person?.id ?? trip?.id}><Shut onClick={() => setShut(true)} />{person ? <PersonCard key={person.why} m={m} p={person} act={act} send={send} openTrip={openTrip} /> : trip && <TripCard m={m} t={trip} openPerson={openPerson} />}</aside>}
          </main>
        )}
      {filtering && tab === "People" && <Over label="Filter" onClose={() => setFiltering(false)}>
        <h2>Filter</h2>
        {attrs.map(({ a, of }) => <label key={a} className="fl">{a}<select className="pick" value={picks4[a] ?? ""} onChange={(e) => setPicks4((x) => ({ ...x, [a]: e.target.value }))}><option value="">Any</option>{of.map((v) => <option key={v}>{v}</option>)}</select></label>)}
        {anyAway && <div className="pills"><button type="button" aria-pressed={away} onClick={() => setAway(!away)}>On a trip now</button></div>}
        <button type="button" className="go" onClick={() => setFiltering(false)}>Show {peopleRows.length.toLocaleString("en-CA")} {peopleRows.length === 1 ? "person" : "people"}</button>
        {picked > 0 && <button type="button" className="sec" onClick={() => { setPicks4({}); setAway(false); }}>Clear</button>}
      </Over>}
      {filtering && tab === "Trips" && <Over label="Filter" onClose={() => setFiltering(false)}>
        <h2>Filter</h2>
        <h3>Country</h3><div className="pills">{allCountries.map((c) => <button key={c} type="button" aria-pressed={countries.includes(c)} onClick={() => setCountries((x) => (x.includes(c) ? x.filter((y) => y !== c) : [...x, c]))}>{c}</button>)}</div>
        <h3>Days planned</h3><div className="pills">{["None", "Some", "All"].map((l) => <button key={l} type="button" aria-pressed={level === l} onClick={() => setLevel(level === l ? null : l)}>{l}</button>)}</div>
        <h3>Sort by</h3><div className="pills">{(Object.keys(SORTS) as Sort[]).map((s) => <button key={s} type="button" aria-pressed={sort === s} onClick={() => setSort(s)}>{s}</button>)}</div>
        <button type="button" className="go" onClick={() => setFiltering(false)}>Show {tripRows.length} {tripRows.length === 1 ? "trip" : "trips"}</button>
        {picked > 0 && <button type="button" className="sec" onClick={() => { setCountries([]); setLevel(null); }}>Clear</button>}
      </Over>}
      {overP && <Over label={overP.label} onClose={closeOver}><PersonCard key={overP.id + overP.why} m={m} p={overP} act={act} send={send} openTrip={openTrip} /></Over>}
      {overT && <Over label={overT.name} onClose={closeOver}><TripCard m={m} t={overT} openPerson={openPerson} /></Over>}
    </div>
  );
}
