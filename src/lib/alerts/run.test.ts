import { describe, it, expect, beforeEach } from "vitest";
import { checkAdvisories } from "./run";
import { canada, us } from "@/testing/advisoryFeeds";

type Row = Record<string, unknown>;
/** Just the calls run.ts makes, with a unique key that behaves like the database's. */
function db(tables: Record<string, Row[]>, missing: string[] = []) {
  const wrote: string[] = [];
  const from = (t: string) => {
    const f: ((r: Row) => boolean)[] = []; let act = () => (tables[t] ??= []).filter((r) => f.every((x) => x(r))), cut: [number, number] | null = null;
    const q: Record<string, unknown> = {
      select: () => q, order: () => q, limit: () => q, range: (a: number, b: number) => { cut = [a, b]; return q; },
      eq: (c: string, v: unknown) => { f.push((r) => r[c] === v); return q; }, not: (c: string, _: string, v: unknown) => { f.push((r) => r[c] !== v); return q; }, in: (c: string, v: unknown[]) => { f.push((r) => v.includes(r[c])); return q; },
      gte: (c: string, v: string) => { f.push((r) => String(r[c]) >= v); return q; }, lte: (c: string, v: string) => { f.push((r) => String(r[c]) <= v); return q; },
      update: (v: Row) => { const read = act; act = () => { const rows = read(); wrote.push(t); rows.forEach((r) => Object.assign(r, v)); return rows; }; return q; },
      upsert: (rows: Row[], o: { onConflict: string; ignoreDuplicates?: boolean }) => { act = () => { wrote.push(t); const on = o.onConflict.split(","), new_: Row[] = []; for (const r of rows) { const had = (tables[t] ??= []).find((x) => on.every((c) => x[c] === r[c])); if (had) { if (!o.ignoreDuplicates) Object.assign(had, r); } else { const n = { id: `a${tables[t].length}`, ...(t === "trip_alerts" ? { status: "open" } : {}), ...r }; tables[t].push(n); new_.push(n); } } return new_; }; return q; },
      then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => Promise.resolve().then(() => { if (missing.includes(t)) return { data: null, error: { message: `no table ${t}` } }; const r = act(); return { data: cut ? r.slice(cut[0], cut[1] + 1) : r, error: null }; }).then(ok, no),
    };
    return q;
  };
  return { client: { from } as never, wrote };
}
const trip = (id: string, user_id: string, destination: string, o: Row = {}): Row => ({ id, user_id, title: id, destination, start_date: "2027-01-10", end_date: "2027-01-20", created_at: "2026-11-01T12:00:00Z", archived: false, ...o });
let t: Record<string, Row[]>;
beforeEach(() => { t = {
  users: [{ id: "ca", passport_country: "Canada" }, { id: "us", passport_country: "United States" }],
  trips: [trip("rome", "ca", "Rome, Italy"), trip("rome-us", "us", "Rome, Italy"), trip("late", "ca", "Rome, Italy", { start_date: "2027-06-01", end_date: "2027-06-09" }), trip("old", "ca", "Rome, Italy", { archived: true }), trip("lyon", "ca", "Lyon, France")],
  cards: [{ id: "c1", trip_id: "lyon", status: "in_itinerary", archived: false, place: { address: "Via X, Milan, Italy" } }], advisory_state: [], trip_alerts: [],
}; });
const get = (ca: unknown, u: unknown) => (async (url: string) => new Response(JSON.stringify(String(url).includes("state.gov") ? u : ca))) as never;
const calm = () => get(canada(), us()), worse = () => get(canada({ IT: { level: 3 } }), us());
const alerts = () => t.trip_alerts.map((a) => `${a.trip_id} ${a.status}`);
const run = (day: string, g: never, d = db(t)) => checkAdvisories(d.client, day, g);

describe("the daily look", () => {
  it("the first run only writes down what is there", async () => {
    expect(await run("2026-12-20", worse())).toMatchObject({ read: ["ca", "us"], added: 0 });
    expect(t.advisory_state.length).toBeGreaterThan(400);
    expect(alerts()).toEqual([]);
  });
  it("a rise reaches the trips it is about, by the right government, and only once", async () => {
    await run("2026-12-20", calm());
    expect((await run("2026-12-21", worse())).added).toBe(2);
    expect(alerts()).toEqual(["rome open", "lyon open"]);
    expect(t.trip_alerts[0]).toMatchObject({ user_id: "ca", kind: "advisory", country: "IT", source: "ca", before: "Exercise normal security precautions", after: "Avoid non-essential travel", link: "https://travel.gc.ca/destinations/italy" });
    t.trip_alerts[0].status = "sent"; t.trip_alerts[1].status = "skipped";
    expect((await run("2026-12-22", worse())).added).toBe(0);
    expect(alerts()).toEqual(["rome sent", "lyon skipped"]);
    await run("2026-12-23", get(canada({ IT: { level: 3 } }), us({ IT: { level: 4 } })));
    expect(alerts()).toEqual(["rome sent", "lyon skipped", "rome-us open"]);
  });
  it("a trip that comes into range later still hears it; one made after doesn't", async () => {
    await run("2026-12-20", calm()); await run("2026-12-21", worse());
    t.trips.push(trip("new", "ca", "Rome, Italy", { created_at: "2026-12-30T12:00:00Z", start_date: "2027-03-20", end_date: "2027-03-28" }));
    await run("2027-03-10", worse());
    expect(alerts()).toEqual(["rome open", "lyon open", "late open"]);
  });
  it("a feed that is down, short or garbled adds nothing and takes nothing back", async () => {
    await run("2026-12-20", calm()); await run("2026-12-21", worse());
    const before = JSON.stringify(t), short = canada(); for (const k of Object.keys(short.data).slice(0, 60)) delete short.data[k];
    for (const bad of [null, {}, short, { data: {} }]) { const d = db(t); expect((await run("2026-12-22", get(bad, null), d)).missed).toEqual(["ca", "us"]); expect(d.wrote).toEqual([]); }
    expect(JSON.stringify(t)).toBe(before);
    // Canada down, the US fine: Canada's alerts stay as they are.
    await run("2026-12-23", get(null, us()));
    expect(alerts()).toEqual(["rome open", "lyon open"]);
  });
  it("a country missing for a day is neither good news nor bad", async () => {
    await run("2026-12-20", calm()); await run("2026-12-21", worse());
    const f = canada({ IT: { level: 3 } }); delete f.data.IT;
    await run("2026-12-22", get(f, us()));
    expect(alerts()).toEqual(["rome open", "lyon open"]);
  });
  it("is taken back when it comes down, or the trip no longer goes there", async () => {
    await run("2026-12-20", calm()); await run("2026-12-21", worse());
    t.cards = [];
    expect((await run("2026-12-22", worse())).over).toBe(1);
    expect(alerts()).toEqual(["rome open", "lyon over"]);
    await run("2026-12-23", calm());
    expect(alerts()).toEqual(["rome over", "lyon over"]);
  });
  it("without the tables it stops before writing anything", async () => {
    const d = db(t, ["advisory_state", "trip_alerts"]);
    await expect(run("2026-12-20", calm(), d)).rejects.toThrow(/no table/);
    expect(d.wrote).toEqual([]);
  });
});
