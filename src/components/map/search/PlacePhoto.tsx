"use client";
import { useEffect, useRef, useState } from "react";

const HAD = new Map<string, string | null>();
/** The small photo a row already has, to stand in while the place's big ones arrive. */
export const rowPhoto = (gid: string): string | null => HAD.get(gid) ?? null;

/** A result's photo, asked for only once the row is on screen (each is paid for once, ever). */
export function RowPhoto({ gid, searchKey, given, food }: { gid: string; searchKey: string | null; given?: string | null; food: boolean }) {
  const [src, setSrc] = useState<string | null>(given ?? HAD.get(gid) ?? null);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el || given || HAD.has(gid) || gid.startsWith("tm:")) return;
    let live = true;
    const get = async () => {
      const j = await fetch(`/api/places/photos?count=1&google_place_id=${encodeURIComponent(gid)}${searchKey ? `&search=${encodeURIComponent(searchKey)}` : ""}`).then((r) => r.json()).catch(() => null) as { thumbs?: string[]; urls?: string[] } | null;
      if (!j) return;
      const u = j.thumbs?.[0] ?? j.urls?.[0] ?? null;
      HAD.set(gid, u);
      if (live) setSrc(u);
    };
    if (typeof IntersectionObserver === "undefined") { void get(); return () => { live = false; }; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); void get(); } });
    io.observe(el);
    return () => { live = false; io.disconnect(); };
  }, [gid, searchKey, given]);
  return (
    <span ref={box} className="w-12 h-12 rounded-lg flex-shrink-0 overflow-hidden" style={{ background: food ? "rgba(124,58,237,0.12)" : "rgba(29,158,117,0.14)" }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src && <img src={src} alt="" className="w-full h-full object-cover" onError={() => setSrc(null)} />}
    </span>
  );
}
