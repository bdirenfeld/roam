// ── Reading a guide ─────────────────────────────────────────────────────────
// One Claude call turns a PDF, a photo or pasted text into GuideContent
// (./guide). Shared by the app's upload (/api/guides) and the connector's
// add_guide, so both read a guide the same way.
//
// Haiku: this is extraction, like reading a confirmation (a tenth of the cost).
// 16,000 output tokens: Dad's 68-page booklet is 116 tours, about 6,000.

import type Anthropic from "@anthropic-ai/sdk";
import { GUIDE_PROMPT, extractGuideJson, normalizeGuide, guideCount, type GuideContent } from "./guide";

export const GUIDE_MODEL = "claude-haiku-4-5-20251001";

export type GuideSource =
  | { kind: "pdf"; base64: string }
  | { kind: "image"; base64: string; mime: "image/jpeg" | "image/png" | "image/gif" | "image/webp" }
  | { kind: "text"; text: string };

export type TripHint = { title: string; destination: string | null; start_date: string; end_date: string };

type Client = Pick<Anthropic, "messages">;

/** The trip it belongs to, so a booklet's "January 10" becomes 2027-01-10. */
export function tripLine(t: TripHint): string {
  return `The trip: "${t.title}"${t.destination ? `, ${t.destination}` : ""}, ${t.start_date} to ${t.end_date}. Use these dates for any day the guide names without a year.`;
}

export class GuideReadError extends Error {}

export async function readGuide(client: Client, src: GuideSource, trip: TripHint): Promise<{ title: string | null; content: GuideContent; usage: unknown; model: string }> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const blocks: any[] = [];
  if (src.kind === "pdf") blocks.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: src.base64 } });
  else if (src.kind === "image") blocks.push({ type: "image", source: { type: "base64", media_type: src.mime, data: src.base64 } });
  else blocks.push({ type: "text", text: `The guide:\n"""\n${src.text.slice(0, 60000)}\n"""` });
  blocks.push({ type: "text", text: `${tripLine(trip)}\nReturn the JSON object.` });

  const res = await client.messages.create({ model: GUIDE_MODEL, max_tokens: 16000, system: GUIDE_PROMPT, messages: [{ role: "user", content: blocks }] });
  const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  const { title, content } = normalizeGuide(extractGuideJson(text));
  if (guideCount(content) === 0 && content.good.length === 0) throw new GuideReadError("Nothing to keep in that one: no places, tours or tips.");
  return { title, content, usage: res.usage, model: res.model };
}
