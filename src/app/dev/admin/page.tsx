import { notFound } from "next/navigation";
import { devPreviewAllowed } from "@/app/dev/phone/devOnly";
import { madeUp } from "@/components/admin/fixture";
import AdminApp from "@/components/admin/AdminApp";
import type { RawActivity } from "@/lib/admin/activity";
import NoteCard from "@/components/notes/NoteCard";
import { NoteSpot } from "@/components/notes/NoteHost";
import { forApp } from "@/lib/admin/note";
import { buildModel, firstName, nextStep, type Snapshot } from "@/lib/admin/model";
import { subjectOf } from "@/lib/admin/email";
import { isoOf, dayNo } from "@/lib/admin/period";

/** The same made-up people with what migrations 042 and 044 add: sources, what happened after a message, and two travel warnings. */
function withMore(s: Snapshot, today: string): Snapshot {
  const from = ["ig-dm", "tiktok-bio", "email", "invite", "reddit"];
  s.people.forEach((p, i) => { if (i % 3) p.source = from[i % from.length]; });
  const steps = ["Plan", "First trip", "Sign in", "Next trip"];
  s.messages = [...s.messages, ...s.people.slice(0, 120).map((p, i) => ({ id: `t${i}`, user: p.id, trip: null, step: steps[i % 4], channel: i % 5 === 0 ? "email" : "app", body: "Hi, Plan my trip can fill in the days: https://planwithroam.com/trips/new", status: "sent", on: "2026-12-02", read: i % 2 === 0 }))];
  s.messages.forEach((m, i) => { const at = `${m.on}T15:00:00Z`, later = (d: number) => new Date(Date.parse(at) + d * 86400000).toISOString(); Object.assign(m, { wording: i % 2 ? "B" : "A", from: at, back: i % 3 ? later(2) : null, did: i % 4 === 1 ? later(3) : null }); });
  const soon = s.trips.filter((t) => !t.archived && t.start && t.start > today && t.filled > 0).slice(0, 2);
  return { ...s, tracked: true, alerts: soon.map((t, i) => ({ id: `a${i}`, user: t.owner, trip: t.id, kind: "advisory" as const, source: "ca" as const, country: i ? "TH" : "MX", before: "Take normal security precautions", after: "Exercise a high degree of caution", link: i ? "https://travel.gc.ca/destinations/thailand" : "https://travel.gc.ca/destinations/mexico" })) };
}

/** For the Messages page (29 Dec 2026): made-up messages in Roam's real wordings, over the last two months. */
function withMessages(s: Snapshot, today: string): Snapshot {
  const m = buildModel(s, today, []), T0 = dayNo(today), out: Snapshot["messages"] = [];
  const own = ["Thanks for trying Roam. If anything was confusing while you planned, reply and tell me. I read every answer.", "I saw the map didn't load for you on Tuesday. That is fixed now.\n\nSorry about that."];
  m.people.forEach((p, i) => {
    const step = nextStep(p, today), ago = (i * 7) % 61, on = isoOf(T0 - ago), at = `${on}T15:00:00Z`, later = (d: number) => new Date(Date.parse(at) + d * 86400000).toISOString();
    const channel = !p.in || i % 4 === 1 ? "email" : p.ai && i % 2 ? "ai" : "app";
    if (step && i % 3) out.push({ id: `mk${i}`, user: p.id, trip: p.main?.id ?? null, step: p.why, channel, subject: channel === "email" ? subjectOf(p, p.why) : null, mail: channel === "email" ? (i % 16 === 1 ? "bounced" : "delivered") : null, body: step.message, status: "sent", on, read: channel !== "email" && i % 3 !== 0, wording: "A", from: at, back: ago > 3 && i % 3 && i % 16 !== 1 ? later(2) : null, did: ago > 3 && i % 4 === 1 && i % 16 !== 1 ? later(3) : null });
    if (p.in && i % 5 === 2) out.push({ id: `mo${i}`, user: p.id, trip: null, step: "Note", channel: i % 2 ? "email" : "app", subject: i % 2 ? "A note from Roam" : null, body: `Hi ${firstName(p)},\n\n${own[i % 2]}\n\nBrennan`, status: "sent", on: isoOf(T0 - ((i * 3) % 40)), read: i % 2 === 0, wording: "Own", from: null, back: null, did: null });
  });
  const soon = s.trips.filter((t) => !t.archived && t.start && t.start > today && t.filled > 0).slice(0, 3);
  soon.forEach((t, i) => out.push({ id: `mw${i}`, user: t.owner, trip: t.id, step: "Travel warning", channel: "app", subject: null, body: "Canada changed its travel advice for Mexico on 20 Dec, from \"Take normal security precautions\" to \"Exercise a high degree of caution\".\n\nhttps://travel.gc.ca/destinations/mexico", status: "sent", on: isoOf(T0 - 4 - i), read: i !== 1, wording: "Own", from: null, back: null, did: null }));
  // The moment each one went, so today's show a time.
  out.forEach((x, i) => { x.at = `${x.on}T${String(13 + (i % 9)).padStart(2, "0")}:${String((i * 7) % 60).padStart(2, "0")}:00Z`; });
  const inn = m.people.filter((p) => p.in), day = (n: number, h: number) => `${isoOf(T0 - n)}T${String(h).padStart(2, "0")}:12:00Z`;
  const wrote = ["The map won't load on my phone since this morning. Is it me?", "Can I share a trip with someone who doesn't have Roam?", "Thanks, that fixed it.", "I paid for one trip but it still says free. Can you check?", "How do I move a day's plans to another day?"];
  const replies = wrote.map((body, i) => ({ user: inn[(i * 11 + 3) % inn.length].id, trip: null, body, at: day([0, 0, 1, 3, 9][i], 14 + i) }));
  const people = s.people.map((p) => (replies.some((r, i) => r.user === p.id && i === 2) ? { ...p, repliesDone: day(0, 23) } : p));
  const withDates = s.trips.filter((t) => !t.archived && t.start && t.title !== "Paris and Normandy").slice(0, 6);
  const invites = withDates.map((t, i) => ({ id: `iv${i}`, trip: t.id, email: i % 2 ? `friend${i}@example.com` : inn[(i * 5 + 1) % inn.length].email!, by: t.owner, at: day(i * 2, 16), joined: i % 2 ? null : day(i * 2, 19), mail: i === 3 ? "bounced" : "delivered" }));
  // The Help chat, both sides: the third was answered that evening.
  const help = [...replies.map((r, i) => ({ id: `00000000-0000-4000-9000-${String(i).padStart(12, "0")}`, user: r.user, trip: r.trip, admin: false, body: r.body, at: r.at })), { id: "00000000-0000-4000-9000-000000000099", user: replies[2].user, trip: null, admin: true, body: "Glad to hear it.", at: day(1, 23), read: true }];
  const sender = m.people.find((p) => p.email && p.messages.length === 0) ?? m.people.find((p) => p.email);
  const mail = [
    ...(sender ? [{ id: "mail-a", from: sender.email!.toLowerCase(), name: sender.label, subject: "Re: Your trip is waiting", body: "Thanks for the nudge. Can I add a second hotel to the same trip?\n\nSent from my phone", at: `${today}T14:10:00Z`, read: true, answered: `${today}T15:02:00Z`, replies: [{ at: `${today}T15:02:00Z`, body: "Hi,\n\nYes. Open the trip, tap Bookings, then Upload a booking, and add the second hotel's confirmation. Roam puts it on the right nights.\n\nBest regards,\n\nBrennan Direnfeld\nFounder, Roam\nplanwithroam.com" }] }] : []),
    { id: "mail-b", from: "hello@example.com", name: "Jordan Example", subject: "A question about Roam", body: "Hi, do you have a version for travel agents?", at: `${isoOf(T0 - 1)}T18:30:00Z`, read: false },
  ];
  return { ...s, people, tracked: true, messages: out, replies, invites, help, mail };
}

/** The admin over 1,000 made-up people, in `next dev` only: a 404 on the live site. */
// What "a person did lately" in the made-up admin: the same for everyone, enough to show every kind of line.
const at = (d: number, h: number, m = 0) => new Date(Date.UTC(2026, 11, d, h + 5, m)).toISOString();
const add = (trip: string, d: number, h: number, m: number, o: object = {}) => ({ trip, action: "create", source: "app", at: at(d, h, m), status: "in_itinerary", d1: "x", ...o });
const DEMO_ACTIVITY: RawActivity = {
  trips: { it: { title: "Italy 2027", owner: null }, ny: { title: "New York", owner: null }, fa: { title: "Family trip", owner: null }, li: { title: "Lisbon", owner: "Noah Rossi" } },
  changes: [
    ...[12, 14, 17, 21, 26].map((m) => add("it", 24, 16, m)), add("it", 24, 16, 28, { action: "update", d0: "a", d1: "b" }), add("it", 24, 16, 30, { action: "remove" }),
    add("ny", 24, 15, 50), add("li", 24, 13, 15, { action: "update", d0: "a", d1: "b" }),
    ...Array.from({ length: 15 }, (_, i) => add("it", 24, 9, 40 + Math.floor(i / 8), { source: "mcp" })),
    add("ny", 24, 9, 10, { action: "remove" }), add("it", 24, 8, 50, { action: "update", d0: "a", d1: "b" }), add("fa", 24, 8, 30), add("fa", 24, 8, 33),
    ...[12, 15, 18, 21].map((m) => add("fa", 23, 21, m)), add("it", 22, 20, 5), add("it", 22, 20, 9),
    ...Array.from({ length: 9 }, (_, i) => add("it", 12, 19, 30 + i * 2)),
  ],
  made: [{ trip: "it", at: at(12, 19, 28) }],
  uploads: [{ trip: "it", kind: "hotel", at: at(24, 8, 55) }],
  shares: [{ trip: "fa", at: at(24, 8, 41) }, { trip: "fa", at: at(24, 8, 41) }],
  buys: [], opens: [{ at: at(24, 16, 32) }, { at: at(23, 22, 5) }, { at: at(22, 20, 20) }, { at: at(20, 11, 2) }, { at: at(12, 19, 55) }],
  joined: { at: at(12, 19, 26), source: "Instagram" },
};

export default function DevAdmin({ searchParams }: { searchParams: { n?: string; note?: string; more?: string; msgs?: string } }) {
  if (!devPreviewAllowed()) notFound();
  if (searchParams.note) return <NoteSpot><NoteCard note={forApp(searchParams.note)} /></NoteSpot>;
  const made = madeUp(Number(searchParams.n ?? 1000), "2026-12-24");
  // Two ignored people, to see how they are marked.
  made.people.slice(3, 5).forEach((p, i) => { p.ignored = "2026-12-20T00:00:00Z"; p.ignoreReason = i ? null : "test account"; });
  if (searchParams.msgs) return <AdminApp snapshot={withMessages(made, "2026-12-24")} today="2026-12-24" leaveOut={[]} waiting={2} demoActivity={DEMO_ACTIVITY} />;
  return <AdminApp snapshot={searchParams.more ? withMore(made, "2026-12-24") : made} today="2026-12-24" leaveOut={[]} waiting={2} demoActivity={DEMO_ACTIVITY} />;
}
