"use client";

/**
 * Keeps an open Roam on the latest deploy (20 Dec 2026). Brennan's phone ran
 * code from before a fix for an hour after it shipped. When the app comes back
 * to the front, or at most every few minutes, it asks /api/version; if a newer
 * build is live it reloads at the next calm moment: the next change of screen,
 * or at once when the app has just come back to the front. Never mid-tap.
 */
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { isOutdated, CHECK_EVERY_MS } from "@/lib/appVersion";

const MINE = process.env.NEXT_PUBLIC_BUILD ?? "";

export default function StayCurrent() {
  const pathname = usePathname();
  const stale = useRef(false);
  const lastCheck = useRef(0);
  const first = useRef(true);

  useEffect(() => {
    if (!MINE) return;
    const check = async (reloadNow: boolean) => {
      if (Date.now() - lastCheck.current < CHECK_EVERY_MS && !reloadNow) return;
      lastCheck.current = Date.now();
      const j = await fetch("/api/version", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null) as { build?: string } | null;
      if (isOutdated(MINE, j?.build)) {
        stale.current = true;
        if (reloadNow) window.location.reload();
      }
    };
    const onShow = () => { if (document.visibilityState === "visible") void check(true); };
    document.addEventListener("visibilitychange", onShow);
    const t = window.setInterval(() => void check(false), CHECK_EVERY_MS);
    return () => { document.removeEventListener("visibilitychange", onShow); window.clearInterval(t); };
  }, []);

  // A change of screen is a calm moment: load the new screen from the new build.
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (stale.current) window.location.reload();
  }, [pathname]);

  return null;
}
