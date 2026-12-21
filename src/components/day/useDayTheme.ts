"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { getAuthUser } from "@/lib/supabase/authUser";
import { DAY_THEME_EVENT, DAY_THEME_KEY, dayTone, parseDayTheme, type DayTheme } from "@/lib/day/dayTheme";

function stored(): DayTheme {
  try { return parseDayTheme(localStorage.getItem(DAY_THEME_KEY)); } catch { return "navy"; }
}

/** Save the choice on this device and tell an open day view. Profile also writes users.day_theme. */
export function rememberDayTheme(theme: DayTheme) {
  try { localStorage.setItem(DAY_THEME_KEY, theme); } catch { /* private mode: the account still has it */ }
  window.dispatchEvent(new CustomEvent(DAY_THEME_EVENT, { detail: theme }));
}

/**
 * The day view's theme (lib/day/dayTheme): the device's copy first, so the first paint
 * is right, then the account's, so a choice made on another device arrives. While the
 * day view is open the phone's clock strip takes the top's colour.
 */
export function useDayTheme(): DayTheme {
  const [theme, setTheme] = useState<DayTheme>("navy");

  useEffect(() => {
    setTheme(stored());
    const onChange = (e: Event) => setTheme(parseDayTheme((e as CustomEvent).detail));
    window.addEventListener(DAY_THEME_EVENT, onChange);
    let live = true;
    void (async () => {
      try {
        const supabase = createClient();
        const user = await getAuthUser(supabase);
        if (!user || !live) return;
        const { data } = await supabase.from("users").select("day_theme").eq("id", user.id).maybeSingle();
        if (!live || !data) return;
        const t = parseDayTheme((data as { day_theme?: string }).day_theme);
        try { localStorage.setItem(DAY_THEME_KEY, t); } catch { /* */ }
        setTheme(t);
      } catch { /* signed out or offline: the device's copy stands */ }
    })();
    return () => { live = false; window.removeEventListener(DAY_THEME_EVENT, onChange); };
  }, []);

  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta) return;
    const before = meta.content;
    meta.content = dayTone(theme).bg;
    return () => { meta.content = before; };
  }, [theme]);

  return theme;
}
