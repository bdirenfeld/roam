/**
 * Where he is in the admin (1 Jan 2027): each step he takes is kept in the browser's own history, so the phone's
 * Back returns to the last admin screen and only leaves from the Dashboard. A step is a tab, a list opened from
 * the Dashboard, or a person's or trip's window. Moving along a row of lists is not a step.
 */
export const TABS = ["Dashboard", "People", "Trips", "Messages", "Money"] as const;
export type Tab = (typeof TABS)[number];

export type Place = {
  tab: Tab; list: string; trips: string;
  /** A list opened from a Dashboard row. */
  some: { name: string; ids: string[]; step?: string } | null;
  /** The window over the page: a person or a trip. */
  over: { p?: string; t?: string } | null;
  /** The People list shows its own Back to Dashboard arrow. */
  back: boolean;
  /** The tab underneath, when this screen was reached by changing tab. */
  from: Tab | null;
  /** How many windows were opened one over another to get here. */
  depth: number;
};

const KEY = "roamAdmin";
const str = (v: unknown): v is string => typeof v === "string";

/** What to keep in the history entry: whatever is there already (Next keeps its own notes), plus the place. */
export const withPlace = (state: unknown, place: Place): Record<string, unknown> => ({ ...(state && typeof state === "object" ? (state as Record<string, unknown>) : {}), [KEY]: place });

/** The place a history entry holds, or null when it holds none or something that isn't one. */
export function readPlace(state: unknown): Place | null {
  const p = state && typeof state === "object" ? (state as Record<string, unknown>)[KEY] : null;
  if (!p || typeof p !== "object") return null;
  const o = p as Record<string, unknown>;
  if (!str(o.tab) || !(TABS as readonly string[]).includes(o.tab) || !str(o.list) || !str(o.trips)) return null;
  const s = o.some as Record<string, unknown> | null | undefined, v = o.over as Record<string, unknown> | null | undefined;
  const some = s && str(s.name) && Array.isArray(s.ids) ? { name: s.name, ids: s.ids.filter(str), ...(str(s.step) ? { step: s.step } : {}) } : null;
  const over = v && (str(v.p) || str(v.t)) ? { ...(str(v.p) ? { p: v.p } : {}), ...(str(v.t) ? { t: v.t } : {}) } : null;
  const from = str(o.from) && (TABS as readonly string[]).includes(o.from) ? (o.from as Tab) : null;
  const depth = typeof o.depth === "number" && o.depth > 0 && Number.isFinite(o.depth) ? Math.floor(o.depth) : 0;
  return { tab: o.tab as Tab, list: o.list, trips: o.trips, some, over, back: o.back === true, from, depth };
}

/**
 * A tap on a tab: "stay" on the one showing; "back" when it is the tab underneath (so Dashboard and People,
 * back and forth, never pile up); otherwise "push" a new step.
 */
export const tabMove = (tab: Tab, from: Tab | null, to: Tab): "stay" | "back" | "push" => (to === tab ? "stay" : from === to ? "back" : "push");
