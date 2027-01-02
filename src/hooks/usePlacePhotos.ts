"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { askFor, photoSlides, type PhotoAnswer } from "@/lib/places/photoSlides";

/**
 * A Google place's photos for a place someone has OPENED (1 Jan 2027, the Google bill):
 * the cover at once, the second and third only when `show(i)` says that slide is in view.
 * `given` are copies the caller already holds; they stand in until the answer is back.
 * `thumb` is the cover's small copy, for the list row behind.
 */
export function usePlacePhotos(gid: string | null, opts: { searchKey?: string | null; given?: string[] | null } = {}): { slides: (string | null)[] | null; thumb: string | null; show: (i: number) => void } {
  const { searchKey = null, given = null } = opts;
  const first = Math.max(1, given?.length ?? 0);
  const [got, setGot] = useState<(PhotoAnswer & { thumb: string | null }) | null>(null);
  const asked = useRef(0), live = useRef(true), latest = useRef<PhotoAnswer | null>(null);
  const load = useCallback((count: number) => {
    if (!gid || count <= asked.current) return;
    asked.current = count;
    const q = `/api/places/photos?count=${count}&google_place_id=${encodeURIComponent(gid)}${searchKey ? `&search=${encodeURIComponent(searchKey)}` : ""}`;
    fetch(q).then((r) => r.json()).then((j: { urls?: string[]; thumbs?: string[]; tried?: number; total?: number | null }) => {
      if (!live.current) return;
      const a = { urls: j.urls ?? [], tried: j.tried ?? (j.urls ?? []).length, total: j.total ?? null, thumb: j.thumbs?.[0] ?? null };
      latest.current = a; setGot(a);
    }).catch(() => { if (live.current && !latest.current) { const a = { urls: given ?? [], tried: given?.length ?? 0, total: given?.length ?? 0, thumb: null }; latest.current = a; setGot(a); } });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gid, searchKey]);
  useEffect(() => {
    live.current = true; asked.current = 0; latest.current = null; setGot(null);
    load(first);
    return () => { live.current = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gid, searchKey]);
  const show = useCallback((i: number) => { const a = latest.current; if (!a) return; const n = askFor(a, i); if (n) load(n); }, [load]);
  return { slides: got ? photoSlides(got) : given?.length ? given : null, thumb: got?.thumb ?? null, show };
}
