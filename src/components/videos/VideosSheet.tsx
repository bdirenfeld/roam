"use client";

// ── How-to videos, the way back to them (journey menu → Videos) ────────────
// The house white sheet with its handle on a phone, a centred card on a
// computer. One row per switched-on video: poster, title, length. A tap plays
// it full screen over the sheet; closing the player comes back here.
// Portalled to <body>: the menu that opens it sits inside a header that is its
// own stacking context.

import { useState } from "react";
import { createPortal } from "react-dom";
import { useSheetDrag } from "@/hooks/useSheetDrag";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { SUPABASE_BASE, useHowToVideos } from "@/hooks/useHowToVideos";
import { fileUrl, listed, deviceOf, posterUrl, type HowToVideo } from "@/lib/videos/howTo";
import { BOXED_ROWS } from "@/components/ui/boxedRows";
import VideoPlayer from "./VideoPlayer";

const INK = "#1A1A2E";
const CAPTION = "rgba(26,26,46,0.62)";

/** `onBack`: opened from Help, so the header carries a way back to it (X closes everything). */
export default function VideosSheet({ onClose, onBack }: { onClose: () => void; onBack?: () => void }) {
  const { available, markSeen } = useHowToVideos();
  const [playing, setPlaying] = useState<HowToVideo | null>(null);
  const drag = useSheetDrag(onClose, undefined, { mobileOnly: true });
  useEscapeKey(onBack ?? onClose, !playing);
  const rows = listed(available, typeof navigator === "undefined" ? "computer" : deviceOf(navigator.userAgent));

  if (typeof document === "undefined") return null;
  return createPortal(
    <>
      <div className="fixed inset-0 z-[80] flex items-end md:items-center md:justify-center" onClick={(e) => e.target === e.currentTarget && onClose()}>
        <div className="absolute inset-0 bg-black/30 pointer-events-none" />
        <div
          ref={drag.sheetRef}
          onTouchStart={drag.onTouchStart}
          onTouchMove={drag.onTouchMove}
          onTouchEnd={drag.onTouchEnd}
          onTouchCancel={drag.onTouchCancel}
          role="dialog"
          aria-label="How-to videos"
          className="relative w-full max-w-mobile mx-auto md:max-w-[420px] bg-white rounded-t-2xl md:rounded-2xl shadow-sheet max-h-[92dvh] flex flex-col animate-in slide-in-from-bottom duration-300"
          style={{ paddingBottom: "max(18px, env(safe-area-inset-bottom))" }}
        >
          <div className="flex justify-center pt-2.5 md:hidden">
            <div className="w-9 h-[3px] rounded-full" style={{ background: "rgba(26,26,46,0.20)" }} />
          </div>
          <div className="flex flex-shrink-0 items-center px-5 pt-3 pb-2.5" style={{ color: INK }}>
            {onBack && (
              <button type="button" onClick={onBack} aria-label="Back to Help" className="relative -ml-1 mr-2 grid h-7 w-5 flex-none place-items-center">
                <span aria-hidden="true" className="absolute -inset-y-2 -inset-x-3" />
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={INK} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M15 5l-7 7 7 7" /></svg>
              </button>
            )}
            <h2 className="min-w-0 flex-1 truncate text-[17px] font-semibold">How-to videos</h2>
            <button type="button" onClick={onClose} aria-label="Close" className="relative grid h-7 w-7 flex-none place-items-center rounded-full bg-gray-100 transition-colors hover:bg-gray-200">
              <span aria-hidden="true" className="absolute -inset-2" />
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#6B7280" strokeWidth="2.5" strokeLinecap="round" aria-hidden><path d="M18 6L6 18M6 6l12 12" /></svg>
            </button>
          </div>
          {/* One box of rows, the same as Bookings, Budget and Walkthroughs (23 Dec 2026). */}
          <div className="min-h-0 overflow-y-auto px-3">
            <div className={`${BOXED_ROWS} overflow-hidden`}>
              {rows.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => { markSeen(v.id); setPlaying(v); }}
                  className="flex min-h-[60px] w-full items-center gap-3 px-2.5 py-[9px] text-left transition-colors hover:bg-[rgba(26,26,46,0.03)]"
                >
                  <span className="relative h-[41px] w-[72px] flex-shrink-0 overflow-hidden rounded-lg" style={{ background: "#FAF9F6" }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={posterUrl(SUPABASE_BASE, v, available)} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
                    <PlayDisc size={20} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[15px] font-medium leading-tight" style={{ color: INK }}>{v.title}</span>
                    <span className="mt-px block text-[13px]" style={{ color: CAPTION }}>{v.length}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
      {playing && (
        <VideoPlayer
          title={playing.title}
          src={fileUrl(SUPABASE_BASE, playing, available)}
          poster={posterUrl(SUPABASE_BASE, playing, available)}
          onClose={() => setPlaying(null)}
        />
      )}
    </>,
    document.body,
  );
}

/** The ink play disc the mock draws on every poster. */
export function PlayDisc({ size }: { size: number }) {
  const g = Math.round(size * 0.42);
  return (
    <span aria-hidden className="absolute left-1/2 top-1/2 rounded-full flex items-center justify-center"
      style={{ width: size, height: size, marginLeft: -size / 2, marginTop: -size / 2, background: "rgba(26,26,46,0.85)" }}>
      <svg width={g} height={g} viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z" fill="#fff" /></svg>
    </span>
  );
}
