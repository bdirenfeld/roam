/** Made-up people for the admin's tests and the dev-only preview: never real ones. */
import type { SnapPerson, SnapTrip, Snapshot } from "@/lib/admin/model";
import { SAMPLE_TITLE } from "@/lib/sampleTrip/itinerary";
import { dayNo, isoOf, step } from "@/lib/admin/period";

export const person = (o: Partial<SnapPerson> = {}): SnapPerson => ({ id: "p1", name: "Olivia Chen", email: "olivia@example.com", joined: "2026-10-01", in: true, active: [], home: null, ai: false, errors: 0, flag: null, blocked: null, skipped: null, skippedAt: null, repliesDone: null, note: null, ...o });
export const trip = (o: Partial<SnapTrip> = {}): SnapTrip => ({ id: "t1", owner: "p1", title: "Italy", place: "Rome, Italy", start: "2027-06-01", end: "2027-06-08", made: "2026-10-01", cover: null, party: 2, archived: false, days: 8, filled: 4, planned: 9, saved: 2, worked: ["2026-12-01"], flight: false, stay: false, ...o });
export const snap = (people: SnapPerson[], trips: SnapTrip[] = [], o: Partial<Snapshot> = {}): Snapshot => ({ people, trips, guests: [], sales: [], costs: [], messages: [], replies: [], ...o });

/** A busy Roam: n people over two years, the same every time. */
export function madeUp(n: number, today: string): Snapshot {
  let z = 7;
  const R = () => (z = (z * 16807) % 2147483647) / 2147483647, pick = <T,>(a: T[]) => a[Math.floor(R() * a.length)];
  const T0 = dayNo(today), FIRST = "Olivia Liam Emma Noah Ava Ethan Maya Lucas Sofia Daniel Chloe Omar Priya Mateo Hannah Kenji".split(" "), LAST = "Chen Patel Brown Garcia Tremblay Singh Wilson Kim Rossi Martin Nguyen Khan".split(" ");
  const PLACES: [string, string][] = [["Italy 2027", "Rome, Italy"], ["Glasgow: art, design and architecture", "Glasgow, UK"], ["Iceland", "Reykjavik, Iceland"], ["New York", "New York, USA"], ["Family trip", "Toronto, Canada"], ["Silversea Caribbean Cruise — Silver Spirit", "Bridgetown, Barbados"], ["Anniversary", "Kyoto, Japan"]];
  const s = snap([]);
  for (let i = 0; i < n; i++) {
    const id = `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`, ago = Math.floor(R() * R() * 640), inn = R() > 0.03, active: string[] = [];
    if (inn) for (let d = ago; d >= 0; d -= 1 + Math.floor(R() * 60)) active.push(isoOf(T0 - d));
    s.people.push(person({ id, name: i % 97 === 5 ? "fuckai" : `${pick(FIRST)} ${pick(LAST)}`, email: `person${i}@example.com`, joined: isoOf(T0 - ago), in: inn, active, ai: R() < 0.08, errors: R() < 0.1 ? 3 : 0 }));
    if (!inn) continue;
    if (R() < 0.3) s.trips.push(trip({ id: `s${i}`, owner: id, title: SAMPLE_TITLE, worked: [] }));
    const many = R() < 0.28 ? 0 : R() < 0.8 ? 1 : 2;
    for (let q = 0; q < many; q++) {
      const len = 2 + Math.floor(R() * 14), st = T0 + Math.floor(R() * 420) - 100, filled = Math.floor(R() * (len + 1)), [title, place] = pick(PLACES);
      const worked = filled ? active.slice(0, 1 + Math.floor(R() * R() * active.length)) : [];
      s.trips.push(trip({ id: `t${i}-${q}`, owner: id, title, place, start: isoOf(st), end: isoOf(st + len - 1), made: active[0], days: len, filled, planned: filled * 2, saved: Math.floor(R() * 9), worked, flight: R() < 0.4, stay: R() < 0.5, ship: /cruise/i.test(title), archived: R() < 0.05 }));
    }
    if (R() < 0.12) s.sales.push({ user: id, plan: R() < 0.4 ? "year" : "trip", amount: 0, currency: "cad", on: isoOf(T0 - Math.floor(R() * (ago + 1))) });
  }
  const HOMES = [["Toronto", "Ontario", "Canada"], ["Vancouver", "British Columbia", "Canada"], ["London", "England", "United Kingdom"], ["London", "Ontario", "Canada"], ["Singapore", "", "Singapore"]];
  s.people.forEach((p, i) => { if (i % 3) { const [city, region, country] = HOMES[i % 5]; p.lives = { address: i % 5 === 1 ? `${i} Robson St, Vancouver, BC V6B 2A7, Canada` : "", city, region, country, passport: i % 2 ? country : "" }; } });
  const CAME = ["instagram-dm", "tiktok-bio", "email", "invite", "direct", "nytimes.com"];
  s.people.forEach((p, i) => { if (i % 4) p.source = CAME[i % 6]; });
  for (const x of s.sales) x.amount = x.plan === "year" ? 7000 : 2995;
  for (let i = 0; i < 24; i++) s.costs.push({ month: `${step(today.slice(0, 7), -i)}-01`, what: "Everything", amount: 20000 - i * 500, currency: "cad" });
  return s;
}
