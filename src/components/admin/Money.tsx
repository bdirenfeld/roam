"use client";

import { useState } from "react";
import { change, numbers, stripeCut, type Model, type Person, type Who } from "@/lib/admin/model";
import { PLANS } from "@/lib/paywall/allowance";
import { MONTHS, before, dm, monthsIn, periodName, span, step } from "@/lib/admin/period";
import { dollars, exact } from "./bits";

export function Change({ now, was, prev, bad }: { now: number; was: number; prev: string | null; bad?: boolean }) {
  const c = prev ? change(now, was, bad) : null;
  return <em className={c?.good == null ? "" : c.good ? "up" : "dn"}>{c ? `${c.text} ${periodName(prev!)}` : ""}</em>;
}

/** Revenue, costs and profit, and the months behind them. The same box on Dashboard and Money. */
export function MoneyBox({ m, per, who, setPer }: { m: Model; per: string; who: Who; setPer: (k: string) => void }) {
  const prev = before(per, m.today, m.first), now = numbers(m, per, who), was = prev ? numbers(m, prev, who, per) : null;
  const all = who === "Everyone", profit = now.revenue - now.costs, cur = m.today.slice(0, 7);
  const inside = monthsIn(per), last = span(per)[1].slice(0, 7), end = last < step(cur, -11) ? last : cur;
  const months = inside.length > 12 ? inside.filter((x) => x <= cur).slice(-24) : Array.from({ length: 12 }, (_, i) => step(end, i - 11));
  const bars = months.map((k) => { const n = numbers(m, k, who, per); return { k, v: n.revenue, c: all ? n.costs : 0 }; });
  const top = Math.max(5000, ...bars.flatMap((b) => [b.v, b.c]));
  return (
    <section id="money">
      <div className="mt">
        <div className="big"><span>Revenue</span><b>{dollars(now.revenue)}</b><Change now={now.revenue} was={was?.revenue ?? 0} prev={prev} /></div>
        {all && <div><span>Costs</span><b>{dollars(now.costs)}</b><Change now={now.costs} was={was?.costs ?? 0} prev={prev} bad /></div>}
        {all && <div><span>Profit</span><b>{dollars(profit)}</b><em className={profit < 0 ? "dn" : "up"}>{now.revenue && profit >= 0 ? `${Math.round((profit / now.revenue) * 100)}% of revenue` : ""}</em></div>}
      </div>
      <div className={`ch${months.length > 12 ? " many" : ""}`}>
        {bars.map((b, i) => (
          <button key={b.k} type="button" className={inside.includes(b.k) ? "cur" : ""} onClick={() => setPer(b.k)} aria-label={`${periodName(b.k)}: revenue ${dollars(b.v)}${all ? `, costs ${dollars(b.c)}` : ""}`}>
            <em className="tip">{dollars(b.v)}{all ? ` in, ${dollars(b.c)} out` : ""}</em>
            <div>
              <i style={{ height: `${Math.max((b.v / top) * 100, b.v ? 1 : 0)}%` }} />
              {all && <i className="c" style={{ height: `${(b.c / top) * 100}%` }} />}
              {b.v > 0 && <b style={{ bottom: `${(Math.max(b.v, b.c) / top) * 100}%` }}>{dollars(b.v)}</b>}
            </div>
            <span>{months.length > 12 && i % 3 ? "\u00a0" : MONTHS[+b.k.slice(5) - 1]}</span>
          </button>
        ))}
      </div>
      <p className="lg"><i />Revenue{all && <><i className="c" />Costs</>}</p>
    </section>
  );
}

export function Split({ m, per, who }: { m: Model; per: string; who: Who }) {
  const { sales, revenue } = numbers(m, per, who);
  return (
    <section id="split"><h2>What people buy</h2>
      {!sales.length ? <p className="ok">No sales.</p> : ([["trip", "One trip"], ["year", "Year pass"]] as const).map(([k, label]) => {
        const s = sales.filter((x) => x.plan === k), sum = s.reduce((a, x) => a + x.amount, 0);
        return <div key={k} className="sl"><span>{label} · {PLANS[k].label}</span><b>{dollars(sum)}</b><div className="bg"><i style={{ width: `${revenue ? (sum / revenue) * 100 : 0}%` }} /></div><small>{s.length} {s.length === 1 ? "sale" : "sales"}</small></div>;
      })}
    </section>
  );
}

export default function Money({ m, per, who, setPer, picks, openPerson, saveCost }: {
  m: Model; per: string; who: Who; setPer: (k: string) => void; picks: React.ReactNode; openPerson: (p: Person) => void; saveCost: (month: string, what: string, amount: number) => Promise<string | null>;
}) {
  const [all, setAll] = useState(false), [adding, setAdding] = useState(false), [err, setErr] = useState("");
  const { sales } = numbers(m, per, who), rows = sales.slice().sort((a, b) => b.on.localeCompare(a.on)), months = monthsIn(per);
  const bills = m.costs.filter((c) => months.includes(c.month.slice(0, 7))).sort((a, b) => b.month.localeCompare(a.month) || b.amount - a.amount);
  const paid = sales.reduce((a, s) => a + s.amount, 0), cut = sales.reduce((a, s) => a + stripeCut(s.amount), 0);
  const last = months.filter((x) => x <= m.today.slice(0, 7)).pop() ?? m.today.slice(0, 7);
  return (
    <div className="mon">
      <div className="mid">
        {picks}
        <MoneyBox m={m} per={per} who={who} setPer={setPer} />
        <h3>Payments</h3>
        {!rows.length ? <p className="none">No payments yet.</p> : (
          <div className="bx">{rows.slice(0, all ? 500 : 30).map((s, i) => {
            const p = m.byId.get(s.user)!;
            return <button key={i} type="button" className="rw" onClick={() => openPerson(p)}><span>{p.label}<em>{s.plan === "year" ? "Year pass" : "One trip"} · {dm(s.on)}</em></span><small className="amt">{exact(s.amount)}</small><i aria-hidden="true">›</i></button>;
          })}</div>
        )}
        {rows.length > 30 && !all && <button type="button" className="more" onClick={() => setAll(true)}>Show more</button>}
      </div>
      <aside>
        <div className="bx tot">
          <div><span>Customers paid</span><b>{exact(paid)}</b></div>
          <div><span>Stripe&apos;s cut, about</span><b>{exact(-cut)}</b></div>
          <div className="sum"><span>You keep, about</span><b>{exact(paid - cut)}</b></div>
        </div>
        <Split m={m} per={per} who={who} />
        <h3>Bills</h3>
        {bills.length > 0 && <div className="bx tot">{bills.map((c) => <div key={c.month + c.what}><span>{c.what}<em>{periodName(c.month.slice(0, 7))}</em></span><b>{exact(c.amount)}</b><button type="button" className="rm1" aria-label={`Remove ${c.what}, ${periodName(c.month.slice(0, 7))}`} onClick={() => void saveCost(c.month.slice(0, 7), c.what, 0).then((e) => setErr(e ?? ""))}>✕</button></div>)}</div>}
        {!adding ? <button type="button" className="sec" onClick={() => setAdding(true)}>Add a bill</button> : (
          <form className="bx bill" onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget), amount = Math.round(Number(String(f.get("amount")).replace(/[$,\s]/g, "")) * 100);
            if (!String(f.get("what")).trim() || !(amount > 0)) { setErr("Add what it was for and how much."); return; }
            void saveCost(String(f.get("month")), String(f.get("what")).trim(), amount).then((x) => { setErr(x ?? ""); if (!x) setAdding(false); });
          }}>
            <input name="what" placeholder="What for" aria-label="What for" maxLength={60} autoFocus />
            <input name="amount" placeholder="$0.00" aria-label="Amount" inputMode="decimal" />
            <input name="month" type="month" aria-label="Month" defaultValue={last} max={m.today.slice(0, 7)} required />
            <button type="submit" className="go">Add</button><button type="button" className="sec" onClick={() => { setAdding(false); setErr(""); }}>Cancel</button>
          </form>
        )}
        {err && <p className="dn" role="alert">{err}</p>}
      </aside>
    </div>
  );
}
