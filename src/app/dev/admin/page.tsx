import { notFound } from "next/navigation";
import { devPreviewAllowed } from "@/app/dev/phone/devOnly";
import { madeUp } from "@/components/admin/fixture";
import AdminApp from "@/components/admin/AdminApp";
import NoteCard from "@/components/notes/NoteCard";
import { NoteSpot } from "@/components/notes/NoteHost";
import { forApp } from "@/lib/admin/note";
import type { Snapshot } from "@/lib/admin/model";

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

/** The admin over 1,000 made-up people, in `next dev` only: a 404 on the live site. */
export default function DevAdmin({ searchParams }: { searchParams: { n?: string; note?: string; more?: string } }) {
  if (!devPreviewAllowed()) notFound();
  if (searchParams.note) return <NoteSpot><NoteCard note={forApp(searchParams.note)} /></NoteSpot>;
  const made = madeUp(Number(searchParams.n ?? 1000), "2026-12-24");
  return <AdminApp snapshot={searchParams.more ? withMore(made, "2026-12-24") : made} today="2026-12-24" leaveOut={[]} waiting={2} />;
}
