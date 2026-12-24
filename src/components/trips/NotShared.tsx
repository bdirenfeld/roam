"use client";

import { useEffect } from "react";
import { useToast } from "@/components/ui/Toast";

/** Someone followed a link to a trip that was never shared with them (24 Dec 2026): one person tried the
 *  same link ten times and landed here each time with nothing said. The address is cleaned after. */
export default function NotShared() {
  const { toast } = useToast();
  useEffect(() => {
    const here = new URL(window.location.href);
    if (here.searchParams.get("unshared") !== "1") return;
    here.searchParams.delete("unshared");
    window.history.replaceState(window.history.state, "", here.pathname + here.search);
    toast({ message: "That trip isn't shared with you. Ask its owner to share it.", duration: 10_000 });
  }, [toast]);
  return null;
}
