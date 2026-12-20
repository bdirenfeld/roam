"use client";

import { useCallback, useRef, useState, type CSSProperties } from "react";

/**
 * A month grid that slides (20 Dec 2026, Brennan: "going left and right
 * between month views should be like a smoother scroll instead of ... it
 * just shows the next month immediately"). The grid follows the finger; past
 * the threshold the month changes at once and the new one slides in from that
 * side. The arrows slide it the same way. Under 50px it springs back.
 */
const SLIDE = "transform 260ms cubic-bezier(0.22, 0.8, 0.3, 1)";

export function useMonthSlide({ onNext, onPrev, threshold = 50 }: { onNext: () => void; onPrev: () => void; threshold?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const horizontal = useRef<boolean | null>(null);
  const [x, setX] = useState(0);
  const [animate, setAnimate] = useState(false);

  const reduced = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  // dir 1 = next month (comes in from the right), -1 = previous.
  const go = useCallback((dir: 1 | -1, from = 0) => {
    (dir === 1 ? onNext : onPrev)();
    if (reduced()) { setAnimate(false); setX(0); return; }
    const w = box.current?.offsetWidth || 320;
    setAnimate(false);
    setX(dir * w + from);
    // A timer, not animation frames: frames can stall in a background tab and
    // would leave the month off to the side (seen in the preview pane, 20 Dec 2026).
    setTimeout(() => { setAnimate(true); setX(0); }, 30);
  }, [onNext, onPrev]);

  const onTouchStart = useCallback((e: React.TouchEvent) => {
    start.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    horizontal.current = null;
    setAnimate(false);
  }, []);

  const onTouchMove = useCallback((e: React.TouchEvent) => {
    if (!start.current) return;
    const dx = e.touches[0].clientX - start.current.x;
    const dy = e.touches[0].clientY - start.current.y;
    if (horizontal.current === null && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) horizontal.current = Math.abs(dx) > Math.abs(dy);
    if (horizontal.current) setX(dx);
  }, []);

  const onTouchEnd = useCallback((e: React.TouchEvent) => {
    if (!start.current) return;
    const dx = e.changedTouches[0].clientX - start.current.x;
    const dy = e.changedTouches[0].clientY - start.current.y;
    start.current = null;
    if (horizontal.current !== false && Math.abs(dx) >= threshold && Math.abs(dx) > Math.abs(dy)) {
      go(dx < 0 ? 1 : -1, dx);
      return;
    }
    setAnimate(true);
    setX(0);
  }, [go, threshold]);

  const style: CSSProperties = { transform: `translateX(${x}px)`, transition: animate ? SLIDE : "none", touchAction: "pan-y" };

  return {
    box,
    style,
    handlers: { onTouchStart, onTouchMove, onTouchEnd },
    next: () => go(1),
    prev: () => go(-1),
  };
}
