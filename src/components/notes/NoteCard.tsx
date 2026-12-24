"use client";

import type { Note } from "@/lib/admin/note";

/** The message as the person sees it. The admin's Preview draws this same card. */
export default function NoteCard({ note, onOpen, onReply, onClose }: { note: Note; onOpen?: () => void; onReply?: () => void; onClose?: () => void }) {
  return (
    <div role="dialog" aria-label="Message from Roam" className="bg-white rounded-2xl shadow-sheet pl-4 pr-2 pt-2 pb-4" style={{ border: "1px solid rgba(26,26,46,0.10)", color: "#1A1A2E" }}>
      <div className="flex items-start gap-1">
        <p className="flex-1 min-w-0 pt-2.5 text-[15.5px] leading-snug whitespace-pre-wrap [overflow-wrap:anywhere]">{note.body}</p>
        <button type="button" aria-label="Close" onClick={onClose} className="w-11 h-11 shrink-0 text-[15px]" style={{ color: "rgba(26,26,46,0.6)" }}>✕</button>
      </div>
      <div className="flex gap-2 mt-3 pr-2">
        <button type="button" onClick={onReply} className="flex-1 h-11 rounded-full text-[14px] font-semibold active:opacity-80 text-center" style={{ background: "rgba(26,26,46,0.06)", textAlign: "center" }}>Reply</button>
        {note.link && <a href={note.link} onClick={(e) => { if (!onOpen) e.preventDefault(); else onOpen(); }} className="flex-1 h-11 rounded-full text-[14px] font-semibold active:opacity-80 flex items-center justify-center" style={{ background: "#1A1A2E", color: "#F5F4F1" }}>{note.button}</a>}
      </div>
    </div>
  );
}
