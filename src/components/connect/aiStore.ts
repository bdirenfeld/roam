"use client";

/**
 * What every "Connect your AI" piece on the screen reads: whether the person's AI is connected,
 * how many times they have seen the nudge, whether the box is open. One store for the whole app,
 * so the sparkle, the nudge, Profile's row and the box always agree.
 *
 * The last answer is kept on the phone so the next opening draws the right thing at once; the
 * server is asked again each time (ConnectAiHost), and it is the server's answer that stands.
 */
import { useSyncExternalStore } from "react";
import { AI_CACHE_KEY, nextSeen, type AiStatus } from "@/lib/connect/ai";
import { HERO_PHOTOS, pickHero } from "@/lib/landing/heroPhotos";
import { FUNNEL, funnelEvent } from "@/lib/funnel";

export interface AiState {
  /** null until we know. */
  status: AiStatus | null;
  /** How many openings of Roam have shown the nudge, this one included. */
  seen: number;
  /** It connected a moment ago: the sparkle is green and twinkling for a few seconds. */
  fresh: boolean;
  /** The Connect your AI box is open. */
  open: boolean;
  /** The small window that asks, once per opening of Roam, is up. */
  ask: boolean;
  /** Which of the hero photos the nudge wears this opening; -1 until picked. */
  photo: number;
}

const BLANK: AiState = { status: null, seen: 0, fresh: false, open: false, ask: false, photo: -1 };
const OPENED_KEY = "roam:ai-opened";
const ASKED_KEY = "roam:ai-asked";
const PHOTO_KEY = "roam:ai-photo";
const PHOTO_LAST_KEY = "roam:ai-photo-last";
export const FRESH_MS = 6000;

let state: AiState | null = null;
let started = false;
let freshTimer: ReturnType<typeof setTimeout> | null = null;
let lastAsked = 0;
const listeners = new Set<() => void>();

function read(): AiState {
  if (state) return state;
  let s = BLANK;
  try {
    const j = JSON.parse(window.localStorage.getItem(AI_CACHE_KEY) ?? "null") as { status?: AiStatus | null; seen?: number } | null;
    if (j && typeof j === "object") s = { ...BLANK, status: j.status ?? null, seen: Number(j.seen) || 0 };
  } catch { /* private mode, or nothing kept */ }
  return (state = s);
}

function set(part: Partial<AiState>): void {
  state = { ...read(), ...part };
  try { window.localStorage.setItem(AI_CACHE_KEY, JSON.stringify({ status: state.status, seen: state.seen })); } catch { /* not kept; asked again next time */ }
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

/** The store, for a component. The server and the first draw in the browser see "not known yet". */
export function useAi(): AiState {
  return useSyncExternalStore(subscribe, read, () => BLANK);
}

export function openConnect(): void {
  if (read().open) return;
  funnelEvent(FUNNEL.aiOpened);
  set({ open: true, ask: false });
}
export function closeConnect(): void { set({ open: false }); }

/** The small window at sign-in: once per opening of Roam, and never over the box itself. */
export function openAsk(): void {
  const s = read();
  if (s.ask || s.open) return;
  try { if (window.sessionStorage.getItem(ASKED_KEY) === "1") return; window.sessionStorage.setItem(ASKED_KEY, "1"); } catch { return; }
  set({ ask: true });
}
export function closeAsk(): void { set({ ask: false }); }

function pickPhoto(): number {
  try {
    const kept = Number(window.sessionStorage.getItem(PHOTO_KEY) ?? "");
    if (Number.isInteger(kept) && kept >= 0 && kept < HERO_PHOTOS.length && window.sessionStorage.getItem(PHOTO_KEY) !== null) return kept;
    const last = window.localStorage.getItem(PHOTO_LAST_KEY);
    const i = pickHero(HERO_PHOTOS.length, last === null ? null : Number(last), Math.random());
    window.sessionStorage.setItem(PHOTO_KEY, String(i));
    window.localStorage.setItem(PHOTO_LAST_KEY, String(i));
    return i;
  } catch { return 0; }
}

/** Ask the server whether an AI is connected. Quiet on any failure: the screen keeps what it had. */
export async function refreshAi(): Promise<void> {
  lastAsked = Date.now();
  let j: ({ known?: boolean } & AiStatus) | null = null;
  try {
    const res = await fetch("/api/connect/status", { cache: "no-store" });
    if (!res.ok) return;
    j = (await res.json()) as { known?: boolean } & AiStatus;
  } catch { return; }
  if (!j || !j.known) return;
  const before = read();
  const next: AiStatus = { connected: !!j.connected, ever: !!j.ever, name: j.name ?? null };
  // It was not connected when we last knew, and now it is: say so in green for a few seconds.
  const justNow = !!before.status && !before.status.connected && next.connected;
  let seen = before.seen;
  if (!next.ever) {
    // One count per opening of Roam, for someone who has never connected.
    let counted = false;
    try { counted = window.sessionStorage.getItem(OPENED_KEY) === "1"; window.sessionStorage.setItem(OPENED_KEY, "1"); } catch { counted = before.seen > 0; }
    seen = nextSeen(before.seen, counted);
  }
  set({ status: next, seen, ...(justNow ? { fresh: true } : {}) });
  if (justNow) {
    funnelEvent(FUNNEL.aiConnected);
    if (freshTimer) clearTimeout(freshTimer);
    freshTimer = setTimeout(() => set({ fresh: false }), FRESH_MS);
  }
}

/** Once per page load: pick this opening's photo and ask the server. */
export function startAi(): void {
  if (started) return;
  started = true;
  set({ photo: pickPhoto() });
  void refreshAi();
}

/** How long since the server was last asked, for the callers that ask again on coming back to Roam. */
export const sinceAsked = (): number => Date.now() - lastAsked;

/** Tests only: back to nothing known. */
export function __resetAi(): void {
  state = null; started = false; lastAsked = 0;
  if (freshTimer) clearTimeout(freshTimer);
  freshTimer = null;
  listeners.forEach((l) => l());
}
