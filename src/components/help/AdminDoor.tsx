"use client";

// Brennan's own way into the admin (24 Nov 2026): the avatar menu on a computer,
// Profile on a phone. It opened the feedback inbox until 24 Dec 2026; now the
// dashboard, whose header has Feedback. Nobody else sees it, and /admin is a 404 for them anyway.
import { useEffect, useState, type CSSProperties } from "react";
import { createClient } from "@/lib/supabase/client";
import { isAdmin } from "@/lib/adminView";

export default function AdminDoor({ className, style }: { className?: string; style?: CSSProperties }) {
  const [waiting, setWaiting] = useState<number | null>(null);
  useEffect(() => {
    let off = false;
    createClient().auth.getSession().then(({ data }) => {
      if (off || !isAdmin(data.session?.user?.id)) return;
      setWaiting(0);
      fetch("/api/help?waiting=1").then((r) => (r.ok ? r.json() : null)).then((j: { waiting?: number } | null) => {
        if (!off && typeof j?.waiting === "number") setWaiting(j.waiting);
      }).catch(() => { /* the link still works */ });
    }).catch(() => { /* signed out */ });
    return () => { off = true; };
  }, []);
  if (waiting === null) return null;
  return <a href="/admin" data-testid="admin-door" className={className} style={style}>Admin{waiting ? ` · ${waiting} waiting` : ""}</a>;
}
