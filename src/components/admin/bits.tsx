"use client";

import { useEffect, useState, type ReactNode, useRef } from "react";
import { swiped } from "@/lib/admin/shown";

/** Wide enough for the list and the panel side by side. Null until the browser says. */
export function useWide(): boolean | null {
  const [wide, setWide] = useState<boolean | null>(null);
  useEffect(() => {
    const m = window.matchMedia("(min-width:1160px)"), on = () => setWide(m.matches);
    on(); m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return wide;
}

const FACES = ["#3A5F7D", "#5B7F3A", "#9A5577", "#8A6A3B", "#4F6D7A", "#7A4F3A", "#1A1A2E"];
export function Face({ name, big }: { name: string; big?: boolean }) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % 997;
  return <span aria-hidden="true" className={`av${big ? " big" : ""}`} style={{ background: FACES[h % FACES.length] }}>{(name[0] ?? "?").toUpperCase()}</span>;
}

const ICONS = {
  calendar: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  people: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.6-3.4 3.2-5.5 6.5-5.5s5.9 2.1 6.5 5.5M16 4.5a3.3 3.3 0 0 1 0 6.3M18 14.8c1.9.7 3.2 2.5 3.5 5.2",
  flight: "M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z",
  bag: "M4 7h16v12H4zM9 7V5h6v2M4 12h16",
  mail: "M4 6h16v12H4zM4 7l8 6 8-6",
  link: "M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7",
  home: "M4 11l8-7 8 7v9h-5v-6H9v6H4z",
  pin: "M12 21s6.5-5.8 6.5-11a6.5 6.5 0 1 0-13 0c0 5.2 6.5 11 6.5 11zM12 12.3a2.3 2.3 0 1 0 0-4.6 2.3 2.3 0 0 0 0 4.6z",
  badge: "M6 3h12v18H6zM12 11a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM9 16h6",
  alert: "M12 4 3 19h18zM12 10v4M12 16.5v.5",
} as const;
export function Icon({ name }: { name: keyof typeof ICONS }) {
  return <svg className="gl" viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[name]} /></svg>;
}

export function Row({ icon, label, value, onClick, rust, href }: { icon?: keyof typeof ICONS; label: ReactNode; value?: ReactNode; onClick?: () => void; rust?: boolean; href?: string }) {
  const inside = <>{icon && <Icon name={icon} />}<span>{label}</span>{value != null && value !== "" && <small>{value}</small>}{(onClick || href) && <i aria-hidden="true">›</i>}</>;
  const c = `rw${rust ? " rust" : ""}`;
  return href ? <a className={c} href={href}>{inside}</a> : onClick ? <button type="button" className={c} onClick={onClick}>{inside}</button> : <div className={c}>{inside}</div>;
}

export function Cover({ src }: { src: string | null }) {
  const [bad, setBad] = useState(false);
  // eslint-disable-next-line @next/next/no-img-element
  return src && !bad ? <img src={src} alt="" loading="lazy" onError={() => setBad(true)} /> : <span className="noimg" aria-hidden="true" />;
}

export function DayBar({ days, filled }: { days: number; filled: number }) {
  return <span className="days" aria-hidden="true"><i style={{ width: `${days ? (filled / days) * 100 : 0}%` }} /></span>;
}

/** A box over the page: tap outside, ✕ or Escape closes it. */
export function Over({ label, onClose, children, swipe }: { label: string; onClose: () => void; children: ReactNode; /** A swipe anywhere in the box: 1 on, -1 back (lib/admin/shown `swiped`). */ swipe?: (by: number) => void }) {
  const from = useRef<[number, number] | null>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopImmediatePropagation(); onClose(); } };
    document.addEventListener("keydown", k, true);
    return () => document.removeEventListener("keydown", k, true);
  }, [onClose]);
  // The page behind stays still while the box is open (24 Dec 2026: it slid under his finger on the phone).
  useEffect(() => {
    const el = document.documentElement, was = el.style.overflow;
    el.style.overflow = "hidden";
    return () => { el.style.overflow = was; };
  }, []);
  return (
    <div className="over" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={swipe ? "card sw" : "card"} role="dialog" aria-modal="true" aria-label={label}
        onTouchStart={swipe && ((e) => { from.current = [e.touches[0].clientX, e.touches[0].clientY]; })}
        onTouchEnd={swipe && ((e) => { const a = from.current, t = e.changedTouches[0]; from.current = null; const by = a ? swiped(t.clientX - a[0], t.clientY - a[1]) : 0; if (by) swipe(by); })}><Shut onClick={onClose} />{children}</div>
    </div>
  );
}
export const Shut = ({ onClick }: { onClick: () => void }) => <button type="button" className="xx" aria-label="Close" onClick={onClick}>✕</button>;

export { dollars, exact } from "@/lib/admin/shown";
