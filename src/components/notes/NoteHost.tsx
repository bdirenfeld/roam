"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import type { Note } from "@/lib/admin/note";
import { openHelp } from "@/lib/help/unread";
import NoteCard from "./NoteCard";

/** After the journeys are on screen, never before them. */
export const NOTE_DELAY_MS = 2500;

/**
 * A message Brennan approved, on Journeys only (24 Dec 2026): the one screen where nothing else asks for anything
 * (the install card is on trip screens). It stays until they close it, answer it or use its button.
 */
export default function NoteHost() {
  const here = usePathname() === "/trips";
  const [note, setNote] = useState<(Note & { id: string }) | null>(null);
  useEffect(() => {
    if (!here) return;
    let off = false;
    const t = window.setTimeout(() => {
      fetch("/api/note").then((r) => (r.ok && !r.redirected ? r.json() : null)).then((j: { note?: (Note & { id: string }) | null } | null) => { if (!off) setNote(j?.note ?? null); }).catch(() => { /* the next open */ });
    }, NOTE_DELAY_MS);
    return () => { off = true; window.clearTimeout(t); };
  }, [here]);
  if (!here || !note) return null;
  const done = () => {
    setNote(null);
    // keepalive: the button leaves the page.
    void fetch("/api/note", { method: "POST", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify({ id: note.id }) }).catch(() => { /* shows once more */ });
  };
  return <NoteSpot><NoteCard note={note} onOpen={done} onReply={() => { done(); openHelp(); }} onClose={done} /></NoteSpot>;
}

/** Bottom of a phone, bottom right of a computer. */
export const NoteSpot = ({ children }: { children: React.ReactNode }) => (
  <div className="fixed left-3 right-3 md:left-auto md:right-6 md:w-[380px] z-30" style={{ bottom: "calc(16px + env(safe-area-inset-bottom))" }}>{children}</div>
);
