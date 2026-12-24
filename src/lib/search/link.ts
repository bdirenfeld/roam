/**
 * Where a result goes on the web (23 Dec 2026: "a bunch of events came back …
 * but they didn't link to anywhere"). An event always has somewhere: its
 * tickets, the page that named it, or a search for it on this trip's dates.
 */
import type { Hit } from "./hits";

export function linkFor(h: Pick<Hit, "title" | "name" | "source" | "website" | "placeId">, from: string | null): { label: string; url: string } | null {
  const src = h.source?.url && /^https?:\/\//.test(h.source.url) ? h.source : null;
  if (src) return { label: /ticketmaster/i.test(src.name) || h.placeId.startsWith("tm:") ? "Tickets" : src.name.replace(/^www\./, ""), url: src.url };
  if (h.title) return { label: "Look it up", url: `https://www.google.com/search?q=${encodeURIComponent([h.title, h.name, from?.slice(0, 4)].filter(Boolean).join(" "))}` };
  return h.website ? { label: "Website", url: h.website } : null;
}
