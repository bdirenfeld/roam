/**
 * The cruise cards (5 Dec 2026, Brennan approved mock v2): the boarding card shows
 * the whole voyage at a glance (board, ship sails, the route, a strip of the days);
 * the getting-off card shows the last morning step by step (bags out the night
 * before, ship docks, off the ship, what is on that day, the flight home).
 * Everything is read from cards already on the trip; nothing is typed twice.
 * Times the cruise line did not give are marked "usually", never stated as fact.
 */
import type { Card } from "@/types/database";
import { isPortCard, nightsInPort } from "@/lib/cards/port";
import { agendaOrder } from "@/lib/agendaOrder";

type C = Pick<Card, "id" | "day_id" | "start_time" | "end_time" | "details" | "place" | "position">;
type D = { id: string; date: string };

const det = (c: Pick<Card, "details">) => (c.details ?? {}) as Record<string, unknown>;
const s = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
const titleOf = (c: Pick<Card, "details" | "place">) => s(det(c).title) ?? c.place?.title ?? "";
const hm = (t: string | null | undefined) => (t ? t.slice(0, 5) : null);
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const shift = (iso: string, n: number) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

/** Is this the cruise's boarding or getting-off card? Never a port of call. */
export function cruiseRole(c: Pick<Card, "details" | "place">): "board" | "disembark" | null {
  if (!c.place || c.place.sub_type === "port") return null;
  const t = titleOf(c);
  if (/\bdisembark/i.test(t)) return "disembark";
  if (/^\s*(board|embark)\b/i.test(t)) return "board";
  return null;
}

/** "Board Silver Spirit" → "Silver Spirit". */
export function shipName(c: Pick<Card, "details" | "place">): string | null {
  const given = s(det(c).ship);
  if (given) return given;
  const m = /^\s*(?:board|embark|disembark)(?:ation)?\s+(?:the\s+)?(.+)$/i.exec(titleOf(c));
  return m ? m[1].trim() : null;
}

export type VoyageDay = { date: string; kind: "board" | "port" | "sea" | "off"; name: string | null };
export type VoyageStop = { name: string; lat: number; lng: number; ends?: boolean };

export type Voyage = {
  ship: string | null;
  line: string | null;
  confirmation: string | null;
  boardDate: string | null;
  boardTime: string | null;
  /** When the ship leaves port: given (details.sails_at) or null. */
  sails: string | null;
  /** All aboard: 30 minutes before it sails, the usual rule, so `allAboardUsual` is true. */
  allAboard: string | null;
  allAboardUsual: boolean;
  offDate: string | null;
  offTime: string | null;
  nights: number | null;
  ports: number;
  seaDays: number;
  days: VoyageDay[];
  /** The route in order: the boarding port, each port of call, back to where it ends. */
  stops: VoyageStop[];
  roundTrip: boolean;
  startName: string | null;
};

const town = (name: string) => name.replace(/\s+cruise\s+(terminal|port|pier)\b.*$/i, "").split(",")[0].trim();

/** The voyage from its boarding (or getting-off) card and the trip's cards. */
export function voyageOf(card: C, days: D[], cards: C[]): Voyage {
  const dateOf = new Map(days.map((d) => [d.id, d.date]));
  const live = cards.filter((c) => c.day_id && dateOf.has(c.day_id));
  const board = cruiseRole(card) === "board" ? card : live.find((c) => cruiseRole(c) === "board") ?? null;
  const off = cruiseRole(card) === "disembark" ? card : live.filter((c) => cruiseRole(c) === "disembark").sort((a, b) => dateOf.get(a.day_id!)!.localeCompare(dateOf.get(b.day_id!)!)).pop() ?? null;
  const boardDate = board?.day_id ? dateOf.get(board.day_id) ?? null : null;
  const offDate = off?.day_id ? dateOf.get(off.day_id) ?? null : null;
  const inside = (d: string) => (!boardDate || d >= boardDate) && (!offDate || d <= offDate);
  const ports = live.filter((c) => isPortCard(c) && inside(dateOf.get(c.day_id!)!))
    .sort((a, b) => dateOf.get(a.day_id!)!.localeCompare(dateOf.get(b.day_id!)!) || agendaOrder(a as never, b as never));
  // Days ashore: the docking day and each night the ship stays.
  const portOn = new Map<string, string>();
  for (const p of ports) {
    const d = dateOf.get(p.day_id!)!;
    for (let i = 0; i <= nightsInPort(p); i++) if (!portOn.has(shift(d, i))) portOn.set(shift(d, i), town(p.place?.title ?? titleOf(p)));
  }
  const vdays: VoyageDay[] = [];
  if (boardDate && offDate) {
    for (let d = boardDate; d <= offDate; d = shift(d, 1)) {
      vdays.push(d === boardDate ? { date: d, kind: "board", name: town(board?.place?.title ?? "") || null }
        : d === offDate ? { date: d, kind: "off", name: town(off?.place?.title ?? "") || null }
        : portOn.has(d) ? { date: d, kind: "port", name: portOn.get(d)! } : { date: d, kind: "sea", name: null });
      if (vdays.length > 120) break;
    }
  }
  const pin = (c: C | null): VoyageStop | null => (c?.place && typeof c.place.lat === "number" && typeof c.place.lng === "number" ? { name: town(c.place.title ?? ""), lat: c.place.lat, lng: c.place.lng } : null);
  const start = pin(board), end = pin(off);
  const near = (a: VoyageStop, b: VoyageStop) => Math.abs(a.lat - b.lat) < 0.05 && Math.abs(a.lng - b.lng) < 0.05;
  const roundTrip = !!(start && end && near(start, end));
  const stops: VoyageStop[] = [];
  if (start) stops.push({ ...start, ends: true });
  for (const p of ports) { const x = pin(p); if (x && !stops.some((y) => y.name === x.name && near(x, y))) stops.push(x); }
  if (end) stops.push(roundTrip ? { ...start!, ends: true } : { ...end, ends: true });
  const sails = hm(s(det(board ?? card).sails_at));
  const nights = boardDate && offDate ? Math.round((Date.parse(offDate) - Date.parse(boardDate)) / 86_400_000) : null;
  const allAboard = sails ? (() => { const m = Math.max(0, toMin(sails) - 30); return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; })() : null;
  return {
    ship: shipName(board ?? card), line: s(det(board ?? card).cruise_line), confirmation: s(det(board ?? card).confirmation) ?? s(det(card).confirmation),
    boardDate, boardTime: hm(board?.start_time), sails, allAboard, allAboardUsual: true,
    offDate, offTime: hm(off?.start_time), nights,
    ports: new Set(ports.map((p) => p.place?.title)).size, seaDays: vdays.filter((d) => d.kind === "sea").length,
    days: vdays, stops, roundTrip, startName: start?.name ?? null,
  };
}

export type MorningStep = { key: string; time: string | null; title: string; sub: string | null; kind: "night" | "ship" | "off" | "plan" | "flight"; card_id?: string; spare?: string | null };

const flightOf = (c: C) => { const d = det(c); return s(d.origin_airport) && s(d.arriving_at) ? d : null; };
const label = (min: number) => { const h = Math.floor(min / 60), m = min % 60; return h && m ? `${h} h ${m} min` : h ? `${h} h` : `${m} min`; };

/** The getting-off morning: the night before, docking, off the ship, then what is on that day. */
const clock12 = (t: string) => { const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; };

export function morningOf(off: C, days: D[], cards: C[]): MorningStep[] {
  const date = days.find((d) => d.id === off.day_id)?.date ?? null;
  const steps: MorningStep[] = [];
  if (date) steps.push({ key: "bags", time: null, title: "Bags outside your suite", sub: "The night before · the time is on the ship's daily sheet", kind: "night" });
  const docks = hm(off.start_time);
  steps.push({ key: "docks", time: docks, title: "Ship docks", sub: off.place?.title ?? null, kind: "ship" });
  const offBy = hm(s(det(off).off_by));
  const sameDay = cards.filter((c) => c.id !== off.id && c.day_id === off.day_id && c.start_time && (!docks || c.start_time.slice(0, 5) >= docks) && !isPortCard(c) && cruiseRole(c) === null)
    .sort(agendaOrder);
  // Something planned before the usual 9:30 (5 Dec 2026: Dad's 8:00 farewell tour sat under "usually by
  // 9:30" and read as a clash): you are off in time for it, so say that instead.
  const first = sameDay[0] && !flightOf(sameDay[0]) ? hm(sameDay[0].start_time) : null;
  const early = first && first < "09:30" ? first : null;
  // 5 Dec 2026, Brennan's review: "Off the ship by set time" read as a blank, so with a plan that early the
  // step just says you leave with it.
  if (!offBy && early) steps.push({ key: "off", time: null, title: "Off the ship", sub: `Leave with your ${clock12(early)} tour`, kind: "plan" });
  else steps.push({ key: "off", time: offBy, title: "Off the ship", sub: offBy ? null : "Usually by 9:30 AM", kind: "off" });
  let lastEnd: string | null = offBy ?? docks;
  for (const c of sameDay) {
    const f = flightOf(c);
    if (f) {
      const dep = s(f.departure_time) ?? hm(c.start_time)!;
      const spare = lastEnd ? toMin(dep) - toMin(lastEnd) : null;
      steps.push({ key: c.id, card_id: c.id, time: dep, title: `Flight${s(f.flight_number) ? " " + s(f.flight_number) : ""} to ${s(f.arriving_at)}`, sub: `From ${s(f.origin_airport)}`, kind: "flight", spare: spare != null && spare > 0 ? `${label(spare)} spare before it leaves` : null });
      lastEnd = s(f.arrival_time);
      continue;
    }
    const name = c.place?.title ?? s(det(c).title);
    if (!name) continue;
    steps.push({ key: c.id, card_id: c.id, time: hm(c.start_time), title: name, sub: c.end_time ? `Until ${clock12(hm(c.end_time)!)}` : null, kind: "plan" });
    lastEnd = hm(c.end_time) ?? hm(c.start_time);
  }
  return steps;
}


/**
 * The route on a real map (5 Dec 2026, Brennan: "the route doesn't look right"): a dotted line on a
 * blank panel had no islands or sea to read it by. Web Mercator, as a Mapbox static image draws it:
 * the centre and zoom that fit every stop with `pad` to spare, and each stop's pixel on that image.
 */
export function routeView(stops: VoyageStop[], w: number, h: number, pad = 26): { lng: number; lat: number; zoom: number; pts: { x: number; y: number; name: string; ends?: boolean }[] } | null {
  if (!stops.length) return null;
  const mx = (lng: number) => (lng + 180) / 360;
  const my = (lat: number) => { const s = Math.sin((lat * Math.PI) / 180); return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); };
  const xs = stops.map((p) => mx(p.lng)), ys = stops.map((p) => my(p.lat));
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  // 512 px world at zoom 0 (Mapbox GL tiles); capped at 11 so one port alone still shows its coast.
  const fit = Math.min((w - 2 * pad) / Math.max((x1 - x0) * 512, 1e-9), (h - 2 * pad) / Math.max((y1 - y0) * 512, 1e-9));
  const zoom = Math.max(0, Math.min(11, Math.floor(Math.log2(fit) * 100) / 100));
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, ws = 512 * 2 ** zoom;
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - 2 * cy))) * 180) / Math.PI;
  return {
    lng: Math.round((cx * 360 - 180) * 1e4) / 1e4, lat: Math.round(lat * 1e4) / 1e4, zoom,
    pts: stops.map((p, i) => ({ x: Math.round(w / 2 + (xs[i] - cx) * ws), y: Math.round(h / 2 + (ys[i] - cy) * ws), name: p.name, ends: p.ends })),
  };
}

/** Where each label goes: right, left, above or below its dot, never over another label or across the
 *  route's line (5 Dec 2026: Kralendijk and Canouan sat on the line); null when nothing fits. */
export function placeLabels(pts: { x: number; y: number; name: string }[], w: number, h: number, charW = 6, lineH = 12, line: { x: number; y: number }[] = [], avoid: [number, number, number, number][] = []): ({ x: number; y: number; anchor: "start" | "end" | "middle" } | null)[] {
  const boxes: [number, number, number, number][] = [...pts.map((p): [number, number, number, number] => [p.x - 3, p.y - 3, p.x + 3, p.y + 3]), ...avoid];
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 5));
    for (let j = 1; j < n; j++) { const x = a.x + ((b.x - a.x) * j) / n, y = a.y + ((b.y - a.y) * j) / n; boxes.push([x - 1.5, y - 1.5, x + 1.5, y + 1.5]); }
  }
  const hit = (b: [number, number, number, number]) => b[0] < 0 || b[2] > w || b[1] < 0 || b[3] > h || boxes.some((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]);
  return pts.map((p) => {
    const tw = p.name.length * charW;
    const tries: [number, number, "start" | "end" | "middle", [number, number, number, number]][] = [
      [p.x + 8, p.y + 4, "start", [p.x + 7, p.y - lineH / 2, p.x + 9 + tw, p.y + lineH / 2]],
      [p.x - 8, p.y + 4, "end", [p.x - 9 - tw, p.y - lineH / 2, p.x - 7, p.y + lineH / 2]],
      [p.x, p.y - 9, "middle", [p.x - tw / 2, p.y - 9 - lineH, p.x + tw / 2, p.y - 8]],
      [p.x, p.y + 17, "middle", [p.x - tw / 2, p.y + 7, p.x + tw / 2, p.y + 8 + lineH]],
      [p.x - 4, p.y + 17, "end", [p.x - 4 - tw, p.y + 7, p.x - 4, p.y + 8 + lineH]],
      [p.x - 4, p.y - 9, "end", [p.x - 4 - tw, p.y - 9 - lineH, p.x - 4, p.y - 8]],
      [p.x + 4, p.y + 17, "start", [p.x + 4, p.y + 7, p.x + 4 + tw, p.y + 8 + lineH]],
      [p.x + 4, p.y - 9, "start", [p.x + 4, p.y - 9 - lineH, p.x + 4 + tw, p.y - 8]],
    ];
    for (const [x, y, anchor, b] of tries) if (!hit(b)) { boxes.push(b); return { x, y, anchor }; }
    return null;
  });
}

/** One arrow per leg of the route, at its middle, pointing the way the ship sails (5 Dec 2026, Brennan:
 *  "hard to tell where and how that works"). Legs too short to hold an arrow get none. */
export function routeArrows(pts: { x: number; y: number }[], minLen = 22): { x: number; y: number; deg: number }[] {
  const out: { x: number; y: number; deg: number }[] = [];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const dx = b.x - a.x, dy = b.y - a.y;
    if (Math.hypot(dx, dy) < minLen) continue;
    out.push({ x: Math.round((a.x + b.x) / 2), y: Math.round((a.y + b.y) / 2), deg: Math.round((Math.atan2(dy, dx) * 180) / Math.PI) });
  }
  return out;
}
