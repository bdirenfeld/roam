/**
 * Connect your AI (30 Dec 2026, clickable mock approved:
 * https://claude.ai/artifact/TxmD6uhhcPkDNZkXtoJssz). The rules behind the sparkle in the
 * top bar, the "Connect your AI" nudge on Journeys and the box that walks someone through it.
 *
 * "Connected" is read from the connector's own sign-in records (mcp_tokens): a person's AI
 * holds a token that still works. Nothing new is stored for it.
 */
import { LIVE_SITE } from "@/lib/siteUrl";

/** Where this phone keeps the last answer (components/connect/aiStore); signing out removes it. */
export const AI_CACHE_KEY = "roam:ai";

/** The link as it is shown, and as it is copied. */
export const AI_LINK = `${LIVE_SITE.replace(/^https?:\/\//, "")}/api/mcp`;
export const AI_LINK_FULL = `${LIVE_SITE}/api/mcp`;

export interface TokenRow { kind: string; client_id: string; expires_at: string; created_at: string }
export interface AiStatus {
  /** An AI holds a token that still works. */
  connected: boolean;
  /** An AI has connected at some point, working now or not. The nudge is only for people who never have. */
  ever: boolean;
  /** "Claude", "ChatGPT", "Muse", "Gemini", or null when the AI did not say who it is. */
  name: string | null;
}

/** The AI's own name for itself, as it registered ("Claude", "Muse (typed Client ID)"), to one of the names people know. */
export function aiName(registered: string | null | undefined): string | null {
  const n = (registered ?? "").toLowerCase();
  if (!n) return null;
  if (n.includes("claude") || n.includes("anthropic")) return "Claude";
  if (n.includes("chatgpt") || n.includes("openai")) return "ChatGPT";
  if (n.includes("muse") || n.includes("meta")) return "Muse";
  if (n.includes("gemini")) return "Gemini";
  return null;
}

/**
 * Whether a person's AI is connected, from their token rows. An access token lasts a day and a
 * refresh token 90, so either one still running means the AI can reach Roam. The name is the
 * AI that connected most lately among those still working.
 */
export function statusFrom(rows: TokenRow[], names: Record<string, string | null>, now: number): AiStatus {
  const live = rows.filter((r) => Date.parse(r.expires_at) > now);
  if (!live.length) return { connected: false, ever: rows.length > 0, name: null };
  const newest = live.reduce((a, b) => (Date.parse(b.created_at) > Date.parse(a.created_at) ? b : a));
  return { connected: true, ever: true, name: aiName(names[newest.client_id]) };
}

/** How we speak of it: "Claude", or "your AI" when it never said. */
export const aiWord = (name: string | null | undefined): string => name || "your AI";

/**
 * The nudge (the photo card on an empty Journeys, the bar above the journeys) shows the first
 * three times someone opens Roam. After that we take it they don't want it (his ruling) and
 * only the grey sparkle is left. It is never shown to someone whose AI has ever connected:
 * a lost connection is just the grey sparkle too ("I'd rather just be grey").
 */
export const NUDGE_TIMES = 3;
export function showNudge(status: AiStatus | null, seen: number): boolean {
  return !!status && !status.ever && seen <= NUDGE_TIMES;
}

/** The count after this opening: one more, once per opening of the app. */
export function nextSeen(stored: number, countedThisOpening: boolean): number {
  const n = Number.isFinite(stored) && stored > 0 ? Math.floor(stored) : 0;
  return countedThisOpening ? Math.max(n, 1) : n + 1;
}

/** Where each AI keeps the place to add a link. Claude's and Gemini's are from their own help pages; ChatGPT's was walked through. */
export const WHERE_TO_ADD: [string, string][] = [
  ["Claude", "Connectors, Add, Add custom connector."],
  ["ChatGPT", "Plugins, Add, Add custom MCP server. On a computer."],
  // Muse shows a Client ID box before it ever reaches Roam (5 Dec 2026); the hand-made client is "roam".
  ["Muse", "Paste the link in a chat and ask it to add it. If it asks for a Client ID, type: roam"],
  ["Gemini", "Settings, Connected Apps, Custom apps. On a computer, US only."],
  ["Another AI", "Look for \u201cconnectors\u201d or \u201cMCP\u201d in its settings."],
];

/** The box's first question, "Which AI do you use?" (31 Dec 2026): plain lines, as Todoist lists them. Gemini stays on the help page. */
export const PICK_AI = ["Claude", "ChatGPT", "Muse", "Another AI"];

/** Step 2 for the AI that was picked: what to call it, and where its place to add a link is. */
export function stepFor(which: string | null): { who: string; where: string } {
  const row = WHERE_TO_ADD.find(([name]) => name === which);
  if (!row) return { who: "your AI", where: "Or paste it in a chat and ask it to add it." };
  return { who: row[0] === "Another AI" ? "your AI" : row[0], where: row[1] };
}

export const NOT_WORKING: [string, string][] = [
  ["Your AI never asked you to sign in", "Copy Roam\u2019s link again and paste the whole of it."],
  ["You tapped Allow and Roam is still waiting", "Ask your AI: \u201cWhat trips do I have in Roam?\u201d"],
];
